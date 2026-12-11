import crypto from 'node:crypto';
import { obtenerClienteSql } from '../../lib/conexion-bd.js';
import {
  limpiarEspacios,
  esNombreValido,
  validarYNormalizarCorreo,
  validarYNormalizarTelefonoChileno,
  sanitizarNotas
} from '../../lib/validaciones.js';
import { calcularDuracionEstimada } from '../../lib/calculadora-tiempos.js';
import { obtenerUsuarioDesdePeticion } from '../../lib/autenticacion.js';

const OFFSET_CHILE = '-03:00';

/**
 * Genera un codigo identificador legible para la reserva (ej. AC-7492).
 *
 * @returns {string} Codigo de reserva unico.
 */
function generarCodigoReserva() {
  const numero = crypto.randomInt(1000, 9999);
  const letra = String.fromCharCode(65 + crypto.randomInt(0, 26));
  return `AC-${numero}${letra}`;
}

/**
 * Crea y confirma una nueva reserva en la base de datos, recalculando la duracion
 * en el servidor y protegiendo la concurrencia mediante la restriccion EXCLUDE de PostgreSQL.
 */
export async function POST(peticion) {
  try {
    const cuerpo = await peticion.json();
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

    // Validaciones de integridad
    if (!slug || !servicioId) {
      return Response.json({ error: 'Local o servicio no especificado.' }, { status: 400 });
    }
    if (!esNombreValido(mascotaNombre)) {
      return Response.json({ error: 'Ingresa un nombre valido para tu mascota.' }, { status: 400 });
    }
    if (!['mini', 'pequeno', 'mediano', 'grande', 'gigante'].includes(tamano)) {
      return Response.json({ error: 'Tamano de mascota no valido.' }, { status: 400 });
    }
    if (!['corto', 'largo_liso', 'rizado', 'doble_manto'].includes(tipoManto)) {
      return Response.json({ error: 'Tipo de pelaje no valido.' }, { status: 400 });
    }
    if (!['sin_motas', 'motas_leves', 'muy_anudado'].includes(estadoManto)) {
      return Response.json({ error: 'Estado del manto no valido.' }, { status: 400 });
    }
    if (!['tranquilo', 'nervioso', 'reactivo'].includes(comportamiento)) {
      return Response.json({ error: 'Comportamiento no valido.' }, { status: 400 });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !/^\d{2}:\d{2}$/.test(horaInicio)) {
      return Response.json({ error: 'Selecciona una fecha y un horario valido.' }, { status: 400 });
    }
    if (!esNombreValido(tutorNombre) || !esNombreValido(tutorApellido)) {
      return Response.json({ error: 'Nombre y apellido del tutor deben contener entre 2 y 50 letras.' }, { status: 400 });
    }
    if (!correoValido) {
      return Response.json({ error: 'Ingresa un correo electronico valido.' }, { status: 400 });
    }
    if (!telValido) {
      return Response.json({ error: 'Ingresa un telefono movil chileno valido (+569XXXXXXXX).' }, { status: 400 });
    }

    const sql = obtenerClienteSql();

    // Resolver nombre de raza (desde catalogo o texto libre)
    let nombreRazaFinal = mascotaRazaTexto || 'Mestizo';
    if (razaId && Number.isInteger(razaId)) {
      const filasRaza = await sql`SELECT nombre FROM razas WHERE id = ${razaId} LIMIT 1`;
      if (filasRaza.length > 0) {
        nombreRazaFinal = filasRaza[0].nombre;
      }
    }

    // Obtener configuracion del peluquero y del servicio
    const peluqueros = await sql`
      SELECT id, experiencia_mantos, factor_velocidad, anticipacion_min_horas
      FROM peluqueros
      WHERE slug_url = ${slug}
      LIMIT 1
    `;
    if (peluqueros.length === 0) {
      return Response.json({ error: 'La peluqueria seleccionada no existe.' }, { status: 404 });
    }
    const peluquero = peluqueros[0];

    const servicios = await sql`
      SELECT id, usa_matriz_completa, duracion_fija_min, aplica_extra_comportamiento, precio_referencial_base
      FROM servicios
      WHERE id = ${servicioId} AND peluquero_id = ${peluquero.id} AND activo = TRUE
      LIMIT 1
    `;
    if (servicios.length === 0) {
      return Response.json({ error: 'El servicio seleccionado no esta disponible.' }, { status: 404 });
    }
    const servicio = servicios[0];

    // Recalcular duracion real en servidor
    let minutosBaseMatriz = 60;
    if (servicio.usa_matriz_completa) {
      const matriz = await sql`
        SELECT minutos_base FROM matriz_tiempos
        WHERE peluquero_id = ${peluquero.id} AND tamano = ${tamano} AND tipo_manto = ${tipoManto}
        LIMIT 1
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

    // Construir marcas de tiempo de inicio y termino
    const fechaInicioObj = new Date(`${fecha}T${horaInicio}:00${OFFSET_CHILE}`);
    if (Number.isNaN(fechaInicioObj.getTime())) {
      return Response.json({ error: 'La fecha u hora seleccionada no es valida.' }, { status: 400 });
    }

    const minimoPermitidoMs = Date.now() + Number(peluquero.anticipacion_min_horas) * 3600000;
    if (fechaInicioObj.getTime() < minimoPermitidoMs) {
      return Response.json({
        error: `Este local requiere al menos ${peluquero.anticipacion_min_horas} horas de anticipacion para agendar.`
      }, { status: 400 });
    }

    const fechaFinObj = new Date(fechaInicioObj.getTime() + duracionEstimadaMin * 60000);
    const codigoReserva = generarCodigoReserva();
    const tutorId = usuarioSesion && usuarioSesion.rol === 'tutor' ? usuarioSesion.id : null;
    const mascotaId = tutorId && cuerpo.mascota_id ? String(cuerpo.mascota_id) : null;

    // Insercion protegida por restriccion EXCLUDE USING gist (sin_solapamiento_citas)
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

      return Response.json(
        {
          mensaje: 'Reserva confirmada exitosamente.',
          codigoReserva: citaCreada.codigo_reserva,
          email: tutorEmail
        },
        { status: 201 }
      );
    } catch (errorSql) {
      // Codigo PostgreSQL 23P01 = exclusion_violation (doble reserva simultanea)
      if (errorSql.code === '23P01') {
        return Response.json(
          { error: 'Lo sentimos, ese bloque horario acaba de ser reservado por otra persona. Elige otro horario disponible.' },
          { status: 409 }
        );
      }
      throw errorSql;
    }
  } catch (error) {
    console.error('Error al crear cita:', error);
    return Response.json({ error: 'Error interno al procesar la reserva.' }, { status: 500 });
  }
}