import { obtenerClienteSql } from '../../lib/conexion-bd.js';
import {
  calcularDuracionEstimada,
  generarBloquesDisponibles
} from '../../lib/calculadora-tiempos.js';

const OFFSET_CHILE = '-03:00';

/**
 * Calcula la duracion estimada de atencion segun el servicio y las caracteristicas
 * de la mascota, y devuelve los bloques horarios libres para la fecha consultada.
 */
export async function GET(peticion) {
  try {
    const url = new URL(peticion.url);
    const slug = (url.searchParams.get('slug') || '').trim().toLowerCase();
    const servicioId = url.searchParams.get('servicio_id') || '';
    const tamano = url.searchParams.get('tamano') || 'mediano';
    const tipoManto = url.searchParams.get('tipo_manto') || 'corto';
    const estadoManto = url.searchParams.get('estado_manto') || 'sin_motas';
    const comportamiento = url.searchParams.get('comportamiento') || 'tranquilo';
    const fecha = url.searchParams.get('fecha') || ''; // Formato YYYY-MM-DD

    if (!slug || !servicioId) {
      return Response.json({ error: 'Faltan parametros de peluqueria o servicio.' }, { status: 400 });
    }

    const sql = obtenerClienteSql();

    // 1. Obtener peluquero y servicio
    const locales = await sql`
      SELECT id, experiencia_mantos, factor_velocidad, anticipacion_min_horas
      FROM peluqueros
      WHERE slug_url = ${slug}
      LIMIT 1
    `;
    if (locales.length === 0) {
      return Response.json({ error: 'Local no encontrado.' }, { status: 404 });
    }
    const peluquero = locales[0];

    const servicios = await sql`
      SELECT id, usa_matriz_completa, duracion_fija_min, aplica_extra_comportamiento, precio_referencial_base
      FROM servicios
      WHERE id = ${servicioId} AND peluquero_id = ${peluquero.id} AND activo = TRUE
      LIMIT 1
    `;
    if (servicios.length === 0) {
      return Response.json({ error: 'Servicio no disponible.' }, { status: 404 });
    }
    const servicio = servicios[0];

    // 2. Obtener minutos base de la matriz [Tamano x Manto]
    let minutosBaseMatriz = 60;
    if (servicio.usa_matriz_completa) {
      const filasMatriz = await sql`
        SELECT minutos_base
        FROM matriz_tiempos
        WHERE peluquero_id = ${peluquero.id}
          AND tamano = ${tamano}
          AND tipo_manto = ${tipoManto}
        LIMIT 1
      `;
      if (filasMatriz.length > 0) {
        minutosBaseMatriz = filasMatriz[0].minutos_base;
      }
    }

    // 3. Ejecutar calculadora de duracion estimada
    const duracionEstimadaMin = calcularDuracionEstimada({
      servicio,
      minutosBaseMatriz,
      tipoManto,
      estadoManto,
      comportamiento,
      factorVelocidad: peluquero.factor_velocidad,
      experienciaMantos: peluquero.experiencia_mantos
    });

    // Si aun no eligieron fecha, retornamos solo el calculo en vivo de duracion y precio
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
      return Response.json({
        duracionEstimadaMin,
        precioReferencial: servicio.precio_referencial_base,
        bloquesDisponibles: []
      });
    }

    // 4. Consultar jornada laboral del dia de la semana (0=Dom ... 6=Sab)
    const fechaReferencia = new Date(`${fecha}T12:00:00${OFFSET_CHILE}`);
    const diaSemana = fechaReferencia.getUTCDay();

    const horariosDia = await sql`
      SELECT activo, hora_apertura, hora_cierre, colacion_inicio, colacion_fin
      FROM horarios_disponibilidad
      WHERE peluquero_id = ${peluquero.id} AND dia_semana = ${diaSemana}
      LIMIT 1
    `;

    if (horariosDia.length === 0 || !horariosDia[0].activo) {
      return Response.json({
        duracionEstimadaMin,
        precioReferencial: servicio.precio_referencial_base,
        bloquesDisponibles: [],
        mensajeDia: 'El local no atiende este dia de la semana.'
      });
    }

    // 5. Consultar citas confirmadas y bloqueos en esa fecha
    const inicioDiaIso = `${fecha}T00:00:00${OFFSET_CHILE}`;
    const finDiaIso = `${fecha}T23:59:59${OFFSET_CHILE}`;

    const [citasOcupadas, bloqueos] = await Promise.all([
      sql`
        SELECT fecha_hora_inicio, fecha_hora_fin
        FROM citas
        WHERE peluquero_id = ${peluquero.id}
          AND estado IN ('confirmada', 'completada')
          AND fecha_hora_inicio < ${finDiaIso}
          AND fecha_hora_fin > ${inicioDiaIso}
      `,
      sql`
        SELECT fecha_inicio, fecha_fin
        FROM bloqueos_agenda
        WHERE peluquero_id = ${peluquero.id}
          AND fecha_inicio < ${finDiaIso}
          AND fecha_fin > ${inicioDiaIso}
      `
    ]);

    const inicioDiaMs = new Date(`${fecha}T00:00:00${OFFSET_CHILE}`).getTime();
    const rangosOcupados = [];

    for (const cita of citasOcupadas) {
      const inicioMin = Math.max(0, Math.floor((new Date(cita.fecha_hora_inicio).getTime() - inicioDiaMs) / 60000));
      const finMin = Math.min(1440, Math.ceil((new Date(cita.fecha_hora_fin).getTime() - inicioDiaMs) / 60000));
      rangosOcupados.push({ inicioMin, finMin });
    }

    for (const bloqueo of bloqueos) {
      const inicioMin = Math.max(0, Math.floor((new Date(bloqueo.fecha_inicio).getTime() - inicioDiaMs) / 60000));
      const finMin = Math.min(1440, Math.ceil((new Date(bloqueo.fecha_fin).getTime() - inicioDiaMs) / 60000));
      rangosOcupados.push({ inicioMin, finMin });
    }

    // 6. Calcular margen de anticipacion minima si la fecha elegida es hoy o pasada
    const ahoraMs = Date.now();
    const limiteAnticipacionMs = ahoraMs + Number(peluquero.anticipacion_min_horas) * 3600000;
    let minutoMinimoHoy = null;

    if (limiteAnticipacionMs > inicioDiaMs) {
      minutoMinimoHoy = Math.ceil((limiteAnticipacionMs - inicioDiaMs) / 60000);
    }

    const bloquesDisponibles = generarBloquesDisponibles({
      horarioDia: horariosDia[0],
      duracionEstimadaMin,
      rangosOcupados,
      minutoMinimoHoy
    });

    return Response.json({
      duracionEstimadaMin,
      precioReferencial: servicio.precio_referencial_base,
      bloquesDisponibles
    });
  } catch (error) {
    console.error('Error al consultar disponibilidad:', error);
    return Response.json({ error: 'Error interno al calcular horarios disponibles.' }, { status: 500 });
  }
}