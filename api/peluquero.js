import { obtenerClienteSql } from '../lib/conexion-bd.js';
import { obtenerUsuarioDesdePeticion } from '../lib/autenticacion.js';
import { limpiarEspacios, sanitizarNotas } from '../lib/validaciones.js';

const OFFSET_CHILE = '-03:00';

export async function GET(peticion) {
  try {
    const usuario = await obtenerUsuarioDesdePeticion(peticion);
    if (!usuario || usuario.rol !== 'peluquero') {
      return Response.json({ error: 'Acceso no autorizado.' }, { status: 401 });
    }

    const url = new URL(peticion.url);
    const accion = url.searchParams.get('accion');
    const sql = obtenerClienteSql();

    // --- AGENDA DEL DIA ---
    if (accion === 'agenda') {
      const fecha = url.searchParams.get('fecha') || '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
        return Response.json({ error: 'Fecha no valida. Usa el formato YYYY-MM-DD.' }, { status: 400 });
      }

      const inicioDia = `${fecha}T00:00:00${OFFSET_CHILE}`;
      const finDia = `${fecha}T23:59:59${OFFSET_CHILE}`;

      const citas = await sql`
        SELECT
          c.id, c.codigo_reserva, c.estado,
          c.tutor_nombre, c.tutor_apellido, c.tutor_email, c.tutor_telefono,
          c.mascota_id, c.mascota_nombre, c.mascota_raza,
          c.tamano, c.tipo_manto, c.estado_manto, c.comportamiento,
          c.fecha_hora_inicio, c.fecha_hora_fin, c.duracion_estimada_min, c.precio_referencial,
          c.notas_tutor, c.observacion_post_servicio,
          s.nombre AS servicio_nombre
        FROM citas c
        INNER JOIN servicios s ON c.servicio_id = s.id
        WHERE c.peluquero_id = ${usuario.id}
          AND c.fecha_hora_inicio >= ${inicioDia}
          AND c.fecha_hora_inicio <= ${finDia}
        ORDER BY c.fecha_hora_inicio ASC
      `;
      return Response.json({ citas });
    }

    // --- CONFIGURACION Y PERFIL ---
    if (accion === 'configuracion') {
      const [perfilFilas, horarios] = await Promise.all([
        sql`
          SELECT
            p.id, p.nombre, p.apellido, p.email, p.nombre_local, p.slug_url,
            p.direccion, p.telefono, p.experiencia_mantos, p.factor_velocidad,
            p.anticipacion_min_horas,
            c.nombre AS comuna_nombre,
            r.nombre AS region_nombre
          FROM peluqueros p
          INNER JOIN comunas c ON p.comuna_id = c.id
          INNER JOIN regiones r ON c.region_id = r.id
          WHERE p.id = ${usuario.id}
          LIMIT 1
        `,
        sql`
          SELECT dia_semana, activo, hora_apertura, hora_cierre, colacion_inicio, colacion_fin
          FROM horarios_disponibilidad
          WHERE peluquero_id = ${usuario.id}
          ORDER BY dia_semana ASC
        `
      ]);

      if (perfilFilas.length === 0) return Response.json({ error: 'Perfil no encontrado.' }, { status: 404 });
      return Response.json({ perfil: perfilFilas[0], horarios });
    }

    // --- LISTAR SERVICIOS ---
    if (accion === 'servicios') {
      const servicios = await sql`
        SELECT id, nombre, descripcion, usa_matriz_completa, duracion_fija_min,
               aplica_extra_comportamiento, precio_referencial_base, activo
        FROM servicios
        WHERE peluquero_id = ${usuario.id}
        ORDER BY activo DESC, usa_matriz_completa DESC, precio_referencial_base DESC
      `;
      return Response.json({ servicios });
    }

    return Response.json({ error: 'Accion GET no reconocida en peluquero.' }, { status: 400 });
  } catch (error) {
    console.error('Error GET en api/peluquero:', error);
    return Response.json({ error: 'Error interno en el panel de peluquero.' }, { status: 500 });
  }
}

export async function POST(peticion) {
  try {
    const usuario = await obtenerUsuarioDesdePeticion(peticion);
    if (!usuario || usuario.rol !== 'peluquero') {
      return Response.json({ error: 'Acceso no autorizado.' }, { status: 401 });
    }

    const url = new URL(peticion.url);
    const accion = url.searchParams.get('accion');

    // --- CREAR NUEVO SERVICIO ---
    if (accion === 'servicios') {
      const cuerpo = await peticion.json();
      const nombre = limpiarEspacios(cuerpo.nombre);
      const descripcion = limpiarEspacios(cuerpo.descripcion);
      const precio = Number(cuerpo.precio_referencial_base);
      const usaMatriz = cuerpo.usa_matriz_completa !== false && cuerpo.usa_matriz_completa !== 'false';
      const duracionFija = usaMatriz ? null : Number(cuerpo.duracion_fija_min);

      if (nombre.length < 3 || nombre.length > 70) {
        return Response.json({ error: 'El nombre del servicio debe tener entre 3 y 70 caracteres.' }, { status: 400 });
      }
      if (descripcion.length < 5 || descripcion.length > 200) {
        return Response.json({ error: 'La descripcion debe tener entre 5 y 200 caracteres.' }, { status: 400 });
      }
      if (!Number.isInteger(precio) || precio < 0) {
        return Response.json({ error: 'Ingresa un precio referencial valido en pesos.' }, { status: 400 });
      }
      if (!usaMatriz && (!Number.isInteger(duracionFija) || duracionFija < 5 || duracionFija > 240)) {
        return Response.json({ error: 'La duracion fija debe estar entre 5 y 240 minutos.' }, { status: 400 });
      }

      const sql = obtenerClienteSql();
      const [creado] = await sql`
        INSERT INTO servicios (
          peluquero_id, nombre, descripcion, usa_matriz_completa,
          duracion_fija_min, aplica_extra_comportamiento, precio_referencial_base
        )
        VALUES (
          ${usuario.id}, ${nombre}, ${descripcion}, ${usaMatriz},
          ${duracionFija}, TRUE, ${precio}
        )
        RETURNING id, nombre
      `;
      return Response.json({ mensaje: 'Servicio agregado al catalogo.', servicio: creado }, { status: 201 });
    }

    return Response.json({ error: 'Accion POST no reconocida en peluquero.' }, { status: 400 });
  } catch (error) {
    console.error('Error POST en api/peluquero:', error);
    return Response.json({ error: 'Error interno al procesar la solicitud.' }, { status: 500 });
  }
}

export async function PATCH(peticion) {
  try {
    const usuario = await obtenerUsuarioDesdePeticion(peticion);
    if (!usuario || usuario.rol !== 'peluquero') {
      return Response.json({ error: 'Acceso no autorizado.' }, { status: 401 });
    }

    const url = new URL(peticion.url);
    const accion = url.searchParams.get('accion');
    const cuerpo = await peticion.json();
    const sql = obtenerClienteSql();

    // --- ACTUALIZAR ESTADO DE CITA ---
    if (accion === 'agenda') {
      const citaId = String(cuerpo.cita_id || '');
      const nuevoEstado = String(cuerpo.estado || '');
      const observacion = sanitizarNotas(cuerpo.observacion_post_servicio);

      if (!citaId || !['completada', 'no_asistio', 'cancelada_peluquero'].includes(nuevoEstado)) {
        return Response.json({ error: 'Datos de actualizacion de cita no validos.' }, { status: 400 });
      }

      const filas = await sql`
        SELECT id, mascota_id FROM citas WHERE id = ${citaId} AND peluquero_id = ${usuario.id} LIMIT 1
      `;
      if (filas.length === 0) return Response.json({ error: 'Cita no encontrada.' }, { status: 404 });

      await sql`
        UPDATE citas
        SET estado = ${nuevoEstado},
            observacion_post_servicio = COALESCE(${observacion}, observacion_post_servicio)
        WHERE id = ${citaId}
      `;

      if (filas[0].mascota_id && observacion) {
        await sql`UPDATE mascotas SET notas_peluquero = ${observacion} WHERE id = ${filas[0].mascota_id}`;
      }

      return Response.json({ mensaje: 'Estado de la cita actualizado correctamente.' });
    }

    // --- ACTUALIZAR JORNADA O CALIBRACION ---
    if (accion === 'configuracion') {
      if (cuerpo.tipo === 'jornada') {
        const horaApertura = String(cuerpo.hora_apertura || '');
        const horaCierre = String(cuerpo.hora_cierre || '');
        const colacionInicio = cuerpo.colacion_inicio ? String(cuerpo.colacion_inicio) : null;
        const colacionFin = cuerpo.colacion_fin ? String(cuerpo.colacion_fin) : null;
        const anticipacion = Number(cuerpo.anticipacion_min_horas);
        const diasAtencion = Array.isArray(cuerpo.dias_atencion)
          ? [...new Set(cuerpo.dias_atencion.map(Number))]
          : [];

        if (diasAtencion.length === 0 || !diasAtencion.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) {
          return Response.json({ error: 'Selecciona al menos un dia de atencion.' }, { status: 400 });
        }

        if (!/^\d{2}:\d{2}$/.test(horaApertura) || !/^\d{2}:\d{2}$/.test(horaCierre) || horaCierre <= horaApertura) {
          return Response.json({ error: 'La hora de cierre debe ser posterior a la apertura.' }, { status: 400 });
        }
        if (colacionInicio && colacionFin && colacionFin <= colacionInicio) {
          return Response.json({ error: 'El fin de colacion debe ser posterior al inicio.' }, { status: 400 });
        }
        if (!Number.isInteger(anticipacion) || anticipacion < 1 || anticipacion > 72) {
          return Response.json({ error: 'Las horas de anticipacion deben estar entre 1 y 72.' }, { status: 400 });
        }

        await sql`UPDATE peluqueros SET anticipacion_min_horas = ${anticipacion} WHERE id = ${usuario.id}`;
        await sql`
          UPDATE horarios_disponibilidad
          SET activo = (dia_semana = ANY(${diasAtencion}::int[])),
              hora_apertura = ${horaApertura}, hora_cierre = ${horaCierre},
              colacion_inicio = ${colacionInicio}, colacion_fin = ${colacionFin}
          WHERE peluquero_id = ${usuario.id}
        `;
        return Response.json({ mensaje: 'Dias de atencion, jornada y anticipacion actualizados.' });
      }

      if (cuerpo.tipo === 'calibracion') {
        const factorVelocidad = Number(cuerpo.factor_velocidad);
        const experienciaMantos = cuerpo.experiencia_mantos === 'en_desarrollo' ? 'en_desarrollo' : 'consolidada';
        if (![0.75, 1.0, 1.15].includes(factorVelocidad)) {
          return Response.json({ error: 'Factor de velocidad no valido.' }, { status: 400 });
        }

        await sql`
          UPDATE peluqueros SET factor_velocidad = ${factorVelocidad}, experiencia_mantos = ${experienciaMantos}
          WHERE id = ${usuario.id}
        `;
        return Response.json({ mensaje: 'Calibracion de tiempos actualizada correctamente.' });
      }
    }

    // --- ACTIVAR / DESACTIVAR SERVICIO ---
    if (accion === 'servicios') {
      const servicioId = String(cuerpo.servicio_id || '');
      const activo = Boolean(cuerpo.activo);
      if (!servicioId) return Response.json({ error: 'Identificador de servicio no valido.' }, { status: 400 });

      await sql`UPDATE servicios SET activo = ${activo} WHERE id = ${servicioId} AND peluquero_id = ${usuario.id}`;
      return Response.json({ mensaje: activo ? 'Servicio activado.' : 'Servicio desactivado.' });
    }

    return Response.json({ error: 'Accion PATCH no reconocida en peluquero.' }, { status: 400 });
  } catch (error) {
    console.error('Error PATCH en api/peluquero:', error);
    return Response.json({ error: 'Error interno al actualizar configuracion.' }, { status: 500 });
  }
}