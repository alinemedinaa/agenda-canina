import { obtenerClienteSql } from '../lib/conexion-bd.js';
import { limpiarEspacios, validarYNormalizarCorreo, validarYNormalizarSlug } from '../lib/validaciones.js';
import { calcularDuracionEstimada, generarBloquesDisponibles } from '../lib/calculadora-tiempos.js';

const OFFSET_CHILE = '-03:00';

export async function GET(peticion) {
  try {
    const url = new URL(peticion.url);
    const accion = url.searchParams.get('accion');
    const sql = obtenerClienteSql();

    // --- CATALOGOS ---
    if (accion === 'catalogos') {
      const [regiones, comunas, razas] = await Promise.all([
        sql`SELECT id, nombre FROM regiones ORDER BY orden ASC`,
        sql`SELECT id, region_id, nombre FROM comunas ORDER BY nombre ASC`,
        sql`SELECT id, nombre, tamano_sugerido, manto_sugerido FROM razas ORDER BY nombre ASC`
      ]);
      return Response.json({ regiones, comunas, razas });
    }

    // --- PERFIL PUBLICO DEL LOCAL ---
    if (accion === 'local') {
      const { valido, valorNormalizado: slug } = validarYNormalizarSlug(url.searchParams.get('slug') || '');
      if (!valido) return Response.json({ error: 'Enlace de peluqueria no valido.' }, { status: 400 });

      const locales = await sql`
        SELECT p.id, p.nombre, p.apellido, p.nombre_local, p.slug_url,
               p.direccion, p.telefono, p.anticipacion_min_horas,
               c.nombre AS comuna_nombre, r.nombre AS region_nombre
        FROM peluqueros p
        INNER JOIN comunas c ON p.comuna_id = c.id
        INNER JOIN regiones r ON c.region_id = r.id
        WHERE p.slug_url = ${slug}
        LIMIT 1
      `;
      if (locales.length === 0) return Response.json({ error: 'No encontramos ninguna peluqueria con este enlace.' }, { status: 404 });

      const local = locales[0];
      const [servicios, horarios] = await Promise.all([
        sql`
          SELECT id, nombre, descripcion, usa_matriz_completa, duracion_fija_min,
                 aplica_extra_comportamiento, precio_referencial_base
          FROM servicios
          WHERE peluquero_id = ${local.id} AND activo = TRUE
          ORDER BY usa_matriz_completa DESC, precio_referencial_base DESC
        `,
        sql`
          SELECT dia_semana, activo, hora_apertura, hora_cierre, colacion_inicio, colacion_fin
          FROM horarios_disponibilidad
          WHERE peluquero_id = ${local.id}
          ORDER BY dia_semana ASC
        `
      ]);
      return Response.json({ local, servicios, horarios });
    }

    // --- DISPONIBILIDAD Y CALCULO DE DURACION ---
    if (accion === 'disponibilidad') {
      const slug = (url.searchParams.get('slug') || '').trim().toLowerCase();
      const servicioId = url.searchParams.get('servicio_id') || '';
      const tamano = url.searchParams.get('tamano') || 'mediano';
      const tipoManto = url.searchParams.get('tipo_manto') || 'corto';
      const estadoManto = url.searchParams.get('estado_manto') || 'sin_motas';
      const comportamiento = url.searchParams.get('comportamiento') || 'tranquilo';
      const fecha = url.searchParams.get('fecha') || '';

      if (!slug || !servicioId) return Response.json({ error: 'Faltan parametros de peluqueria o servicio.' }, { status: 400 });

      const locales = await sql`SELECT id, experiencia_mantos, factor_velocidad, anticipacion_min_horas FROM peluqueros WHERE slug_url = ${slug} LIMIT 1`;
      if (locales.length === 0) return Response.json({ error: 'Local no encontrado.' }, { status: 404 });
      const peluquero = locales[0];

      const servicios = await sql`
        SELECT id, usa_matriz_completa, duracion_fija_min, aplica_extra_comportamiento, precio_referencial_base
        FROM servicios WHERE id = ${servicioId} AND peluquero_id = ${peluquero.id} AND activo = TRUE LIMIT 1
      `;
      if (servicios.length === 0) return Response.json({ error: 'Servicio no disponible.' }, { status: 404 });
      const servicio = servicios[0];

      let minutosBaseMatriz = 60;
      if (servicio.usa_matriz_completa) {
        const filasMatriz = await sql`
          SELECT minutos_base FROM matriz_tiempos
          WHERE peluquero_id = ${peluquero.id} AND tamano = ${tamano} AND tipo_manto = ${tipoManto} LIMIT 1
        `;
        if (filasMatriz.length > 0) minutosBaseMatriz = filasMatriz[0].minutos_base;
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

      if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
        return Response.json({ duracionEstimadaMin, precioReferencial: servicio.precio_referencial_base, bloquesDisponibles: [] });
      }

      const diaSemana = new Date(`${fecha}T12:00:00${OFFSET_CHILE}`).getUTCDay();
      const horariosDia = await sql`
        SELECT activo, hora_apertura, hora_cierre, colacion_inicio, colacion_fin
        FROM horarios_disponibilidad WHERE peluquero_id = ${peluquero.id} AND dia_semana = ${diaSemana} LIMIT 1
      `;

      if (horariosDia.length === 0 || !horariosDia[0].activo) {
        return Response.json({
          duracionEstimadaMin,
          precioReferencial: servicio.precio_referencial_base,
          bloquesDisponibles: [],
          mensajeDia: 'El local no atiende este dia de la semana.'
        });
      }

      const inicioDiaIso = `${fecha}T00:00:00${OFFSET_CHILE}`;
      const finDiaIso = `${fecha}T23:59:59${OFFSET_CHILE}`;
      const [citasOcupadas, bloqueos] = await Promise.all([
        sql`
          SELECT fecha_hora_inicio, fecha_hora_fin FROM citas
          WHERE peluquero_id = ${peluquero.id} AND estado IN ('confirmada', 'completada')
            AND fecha_hora_inicio < ${finDiaIso} AND fecha_hora_fin > ${inicioDiaIso}
        `,
        sql`
          SELECT fecha_inicio, fecha_fin FROM bloqueos_agenda
          WHERE peluquero_id = ${peluquero.id} AND fecha_inicio < ${finDiaIso} AND fecha_fin > ${inicioDiaIso}
        `
      ]);

      const inicioDiaMs = new Date(inicioDiaIso).getTime();
      const rangosOcupados = [
        ...citasOcupadas.map((c) => ({
          inicioMin: Math.max(0, Math.floor((new Date(c.fecha_hora_inicio).getTime() - inicioDiaMs) / 60000)),
          finMin: Math.min(1440, Math.ceil((new Date(c.fecha_hora_fin).getTime() - inicioDiaMs) / 60000))
        })),
        ...bloqueos.map((b) => ({
          inicioMin: Math.max(0, Math.floor((new Date(b.fecha_inicio).getTime() - inicioDiaMs) / 60000)),
          finMin: Math.min(1440, Math.ceil((new Date(b.fecha_fin).getTime() - inicioDiaMs) / 60000))
        }))
      ];

      const limiteAnticipacionMs = Date.now() + Number(peluquero.anticipacion_min_horas) * 3600000;
      const minutoMinimoHoy = limiteAnticipacionMs > inicioDiaMs ? Math.ceil((limiteAnticipacionMs - inicioDiaMs) / 60000) : null;

      const bloquesDisponibles = generarBloquesDisponibles({
        horarioDia: horariosDia[0],
        duracionEstimadaMin,
        rangosOcupados,
        minutoMinimoHoy
      });

      return Response.json({ duracionEstimadaMin, precioReferencial: servicio.precio_referencial_base, bloquesDisponibles });
    }

    // --- CONSULTAR CITA POR CODIGO ---
    if (accion === 'gestionar-cita') {
      const codigo = limpiarEspacios(url.searchParams.get('codigo')).toUpperCase();
      const { valido: correoValido, valorNormalizado: email } = validarYNormalizarCorreo(url.searchParams.get('email'));
      if (!codigo || !correoValido) return Response.json({ error: 'Ingresa un codigo y correo validos.' }, { status: 400 });

      const filas = await sql`
        SELECT c.id, c.codigo_reserva, c.estado, c.mascota_nombre, c.mascota_raza,
               c.fecha_hora_inicio, c.fecha_hora_fin, c.duracion_estimada_min, c.precio_referencial,
               s.nombre AS servicio_nombre, p.nombre_local, p.direccion, p.anticipacion_min_horas, co.nombre AS comuna_nombre
        FROM citas c
        INNER JOIN servicios s ON c.servicio_id = s.id
        INNER JOIN peluqueros p ON c.peluquero_id = p.id
        INNER JOIN comunas co ON p.comuna_id = co.id
        WHERE c.codigo_reserva = ${codigo} AND c.tutor_email = ${email}
        LIMIT 1
      `;
      if (filas.length === 0) return Response.json({ error: 'No encontramos ninguna reserva con ese codigo y correo.' }, { status: 404 });
      return Response.json({ cita: filas[0] });
    }

    return Response.json({ error: 'Accion GET no reconocida en publico.' }, { status: 400 });
  } catch (error) {
    console.error('Error en api/publico:', error);
    return Response.json({ error: 'Error interno del servidor.' }, { status: 500 });
  }
}

export async function POST(peticion) {
  try {
    const cuerpo = await peticion.json();
    const codigo = limpiarEspacios(cuerpo.codigo).toUpperCase();
    const { valido: correoValido, valorNormalizado: email } = validarYNormalizarCorreo(cuerpo.email);
    if (!codigo || !correoValido) return Response.json({ error: 'Datos incompletos para cancelar.' }, { status: 400 });

    const sql = obtenerClienteSql();
    const filas = await sql`
      SELECT c.id, c.estado, c.fecha_hora_inicio, p.anticipacion_min_horas
      FROM citas c INNER JOIN peluqueros p ON c.peluquero_id = p.id
      WHERE c.codigo_reserva = ${codigo} AND c.tutor_email = ${email} LIMIT 1
    `;
    if (filas.length === 0) return Response.json({ error: 'Reserva no encontrada.' }, { status: 404 });

    const cita = filas[0];
    if (cita.estado !== 'confirmada') return Response.json({ error: 'Esta cita ya no se encuentra activa.' }, { status: 400 });

    const horasRestantes = (new Date(cita.fecha_hora_inicio).getTime() - Date.now()) / 3600000;
    if (horasRestantes < Number(cita.anticipacion_min_horas)) {
      return Response.json({
        error: `No es posible cancelar en linea con menos de ${cita.anticipacion_min_horas} horas de anticipacion.`
      }, { status: 400 });
    }

    await sql`UPDATE citas SET estado = 'cancelada_tutor' WHERE id = ${cita.id}`;
    return Response.json({ mensaje: 'Tu cita ha sido cancelada y el horario quedo liberado.' });
  } catch (error) {
    console.error('Error al cancelar cita publica:', error);
    return Response.json({ error: 'Error interno al cancelar la cita.' }, { status: 500 });
  }
}
