import crypto from 'node:crypto';
import { obtenerClienteSql } from '../lib/conexion-bd.js';
import {
  limpiarEspacios,
  esNombreValido,
  validarYNormalizarCorreo,
  validarYNormalizarTelefonoChileno,
  sanitizarNotas
} from '../lib/validaciones.js';
import { calcularDuracionEstimada } from '../lib/calculadora-tiempos.js';
import { obtenerUsuarioDesdePeticion } from '../lib/autenticacion.js';

const OFFSET_CHILE = '-03:00';

function generarCodigoReserva() {
  const numero = crypto.randomInt(1000, 9999);
  const letra = String.fromCharCode(65 + crypto.randomInt(0, 26));
  return `AC-${numero}${letra}`;
}

export async function POST(peticion) {
  try {
    const url = new URL(peticion.url);
    const accion = url.searchParams.get('accion') || 'crear';
    const cuerpo = await peticion.json();
    const sql = obtenerClienteSql();

    // --- CANCELAR CITA DESDE CUENTA TUTOR ---
    if (accion === 'cancelar-tutor') {
      const usuario = await obtenerUsuarioDesdePeticion(peticion);
      if (!usuario || usuario.rol !== 'tutor') return Response.json({ error: 'Acceso no autorizado.' }, { status: 401 });

      const citaId = String(cuerpo.cita_id || '');
      const filas = await sql`
        SELECT c.id, c.estado, c.fecha_hora_inicio, p.anticipacion_min_horas
        FROM citas c INNER JOIN peluqueros p ON c.peluquero_id = p.id
        WHERE c.id = ${citaId} AND c.tutor_id = ${usuario.id} LIMIT 1
      `;
      if (filas.length === 0) return Response.json({ error: 'Cita no encontrada.' }, { status: 404 });

      const cita = filas[0];
      if (cita.estado !== 'confirmada') return Response.json({ error: 'Solo se pueden cancelar citas confirmadas.' }, { status: 400 });

      const horasRestantes = (new Date(cita.fecha_hora_inicio).getTime() - Date.now()) / 3600000;
      if (horasRestantes < Number(cita.anticipacion_min_horas)) {
        return Response.json({
          error: `Este local exige cancelar con al menos ${cita.anticipacion_min_horas} horas de anticipacion.`
        }, { status: 400 });
      }

      await sql`UPDATE citas SET estado = 'cancelada_tutor' WHERE id = ${cita.id}`;
      return Response.json({ mensaje: 'Cita cancelada correctamente.' });
    }

    // --- CREAR NUEVA CITA ---
    const usuarioSesion = await obtenerUsuarioDesdePeticion(peticion);
    const slug = limpiarEspacios(cuerpo.slug).toLowerCase();
    const servicioId = String(cuerpo.servicio_id || '');
    const mascotaNombre = limpiarEspacios(cuerpo.mascota_nombre);
    const razaId = cuerpo.raza_id && cuerpo.raza_id !== 'otra' ? Number(cuerpo.raza_id) : null;
    const mascotaRazaTexto = limpiarEspacios(cuerpo.mascota_raza);
    const tamano = String(cuerpo.tamano || '');
    const tipoManto = String(cuerpo.tipo_manto || '');
    const estadoManto = String(cuerpo.estado_manto || '');
    const comportamiento = String(cuerpo.comportamiento || '');
    const fecha = String(cuerpo.fecha || '');
    const horaInicio = String(cuerpo.hora_inicio || '');

    const tutorNombre = limpiarEspacios(cuerpo.tutor_nombre);
    const tutorApellido = limpiarEspacios(cuerpo.tutor_apellido);
    const { valido: correoValido, valorNormalizado: tutorEmail } = validarYNormalizarCorreo(cuerpo.tutor_email);
    const { valido: telValido, valorNormalizado: tutorTelefono } = validarYNormalizarTelefonoChileno(cuerpo.tutor_telefono);
    const notasTutor = sanitizarNotas(cuerpo.notas_tutor);

    if (!slug || !servicioId) return Response.json({ error: 'Local o servicio no especificado.' }, { status: 400 });
    if (!esNombreValido(mascotaNombre)) return Response.json({ error: 'Ingresa un nombre valido para tu mascota.' }, { status: 400 });
    if (!['mini', 'pequeno', 'mediano', 'grande', 'gigante'].includes(tamano)) return Response.json({ error: 'Tamano no valido.' }, { status: 400 });
    if (!['corto', 'largo_liso', 'rizado', 'doble_manto'].includes(tipoManto)) return Response.json({ error: 'Tipo de pelaje no valido.' }, { status: 400 });
    if (!['sin_motas', 'motas_leves', 'muy_anudado'].includes(estadoManto)) return Response.json({ error: 'Estado del manto no valido.' }, { status: 400 });
    if (!['tranquilo', 'nervioso', 'reactivo'].includes(comportamiento)) return Response.json({ error: 'Comportamiento no valido.' }, { status: 400 });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !/^\d{2}:\d{2}$/.test(horaInicio)) {
      return Response.json({ error: 'Selecciona una fecha y un horario valido.' }, { status: 400 });
    }
    if (!esNombreValido(tutorNombre) || !esNombreValido(tutorApellido)) {
      return Response.json({ error: 'Nombre y apellido del tutor deben contener entre 2 y 50 letras.' }, { status: 400 });
    }
    if (!correoValido) return Response.json({ error: 'Ingresa un correo electronico valido.' }, { status: 400 });
    if (!telValido) return Response.json({ error: 'Ingresa un telefono movil chileno valido (+569XXXXXXXX).' }, { status: 400 });

    let nombreRazaFinal = mascotaRazaTexto || 'Mestizo';
    if (razaId && Number.isInteger(razaId)) {
      const filasRaza = await sql`SELECT nombre FROM razas WHERE id = ${razaId} LIMIT 1`;
      if (filasRaza.length > 0) nombreRazaFinal = filasRaza[0].nombre;
    }

    const peluqueros = await sql`
      SELECT id, experiencia_mantos, factor_velocidad, anticipacion_min_horas
      FROM peluqueros WHERE slug_url = ${slug} LIMIT 1
    `;
    if (peluqueros.length === 0) return Response.json({ error: 'La peluqueria seleccionada no existe.' }, { status: 404 });
    const peluquero = peluqueros[0];

    const servicios = await sql`
      SELECT id, usa_matriz_completa, duracion_fija_min, aplica_extra_comportamiento, precio_referencial_base
      FROM servicios WHERE id = ${servicioId} AND peluquero_id = ${peluquero.id} AND activo = TRUE LIMIT 1
    `;
    if (servicios.length === 0) return Response.json({ error: 'El servicio no esta disponible.' }, { status: 404 });
    const servicio = servicios[0];

    let minutosBaseMatriz = 60;
    if (servicio.usa_matriz_completa) {
      const matriz = await sql`
        SELECT minutos_base FROM matriz_tiempos
        WHERE peluquero_id = ${peluquero.id} AND tamano = ${tamano} AND tipo_manto = ${tipoManto} LIMIT 1
      `;
      if (matriz.length > 0) minutosBaseMatriz = matriz[0].minutos_base;
    }

    const duracionEstimadaMin = calcularDuracionEstimada({
      servicio,
      minutosBaseMatriz,
      tipoManto,
      estadoManto,
      comportamiento,
      factorVelocidad: peluquero.factor_velocidad,
      experienciaMantos: peluquero.experiencia_mantos
    });

    const fechaInicioObj = new Date(`${fecha}T${horaInicio}:00${OFFSET_CHILE}`);
    if (Number.isNaN(fechaInicioObj.getTime())) return Response.json({ error: 'Fecha u hora no valida.' }, { status: 400 });

    const minimoPermitidoMs = Date.now() + Number(peluquero.anticipacion_min_horas) * 3600000;
    if (fechaInicioObj.getTime() < minimoPermitidoMs) {
      return Response.json({
        error: `Este local requiere al menos ${peluquero.anticipacion_min_horas} horas de anticipacion.`
      }, { status: 400 });
    }

    const fechaFinObj = new Date(fechaInicioObj.getTime() + duracionEstimadaMin * 60000);
    const codigoReserva = generarCodigoReserva();
    const tutorId = usuarioSesion && usuarioSesion.rol === 'tutor' ? usuarioSesion.id : null;
    const mascotaId = tutorId && cuerpo.mascota_id ? String(cuerpo.mascota_id) : null;

    try {
      const [citaCreada] = await sql`
        INSERT INTO citas (
          codigo_reserva, peluquero_id, servicio_id, tutor_id, mascota_id,
          tutor_nombre, tutor_apellido, tutor_email, tutor_telefono,
          mascota_nombre, raza_id, mascota_raza, tamano, tipo_manto, estado_manto, comportamiento,
          fecha_hora_inicio, fecha_hora_fin, duracion_estimada_min, precio_referencial, notas_tutor
        )
        VALUES (
          ${codigoReserva}, ${peluquero.id}, ${servicio.id}, ${tutorId}, ${mascotaId},
          ${tutorNombre}, ${tutorApellido}, ${tutorEmail}, ${tutorTelefono},
          ${mascotaNombre}, ${razaId}, ${nombreRazaFinal}, ${tamano}, ${tipoManto}, ${estadoManto}, ${comportamiento},
          ${fechaInicioObj.toISOString()}, ${fechaFinObj.toISOString()}, ${duracionEstimadaMin},
          ${servicio.precio_referencial_base}, ${notasTutor}
        )
        RETURNING id, codigo_reserva
      `;
      return Response.json({ mensaje: 'Reserva confirmada.', codigoReserva: citaCreada.codigo_reserva, email: tutorEmail }, { status: 201 });
    } catch (errorSql) {
      if (errorSql.code === '23P01') {
        return Response.json({ error: 'Ese bloque horario acaba de ser reservado por otra persona. Elige otro horario.' }, { status: 409 });
      }
      throw errorSql;
    }
  } catch (error) {
    console.error('Error en api/citas:', error);
    return Response.json({ error: 'Error interno al procesar la cita.' }, { status: 500 });
  }
}
