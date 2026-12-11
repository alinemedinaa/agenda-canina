import { obtenerClienteSql } from '../../lib/conexion-bd.js';
import { obtenerUsuarioDesdePeticion } from '../../lib/autenticacion.js';
import { sanitizarNotas } from '../../lib/validaciones.js';

const OFFSET_CHILE = '-03:00';

/**
 * GET: Obtiene la lista de citas de un dia especifico para el peluquero autenticado.
 */
export async function GET(peticion) {
  try {
    const usuario = await obtenerUsuarioDesdePeticion(peticion);
    if (!usuario || usuario.rol !== 'peluquero') {
      return Response.json({ error: 'Acceso no autorizado.' }, { status: 401 });
    }

    const url = new URL(peticion.url);
    const fecha = url.searchParams.get('fecha') || '';

    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
      return Response.json({ error: 'Fecha no valida. Usa el formato YYYY-MM-DD.' }, { status: 400 });
    }

    const inicioDia = `${fecha}T00:00:00${OFFSET_CHILE}`;
    const finDia = `${fecha}T23:59:59${OFFSET_CHILE}`;

    const sql = obtenerClienteSql();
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
  } catch (error) {
    console.error('Error al cargar agenda del peluquero:', error);
    return Response.json({ error: 'Error interno al consultar la agenda.' }, { status: 500 });
  }
}

/**
 * PATCH: Actualiza el estado de una cita (completada, no_asistio o cancelada_peluquero)
 * y guarda observaciones post-atencion si corresponde.
 */
export async function PATCH(peticion) {
  try {
    const usuario = await obtenerUsuarioDesdePeticion(peticion);
    if (!usuario || usuario.rol !== 'peluquero') {
      return Response.json({ error: 'Acceso no autorizado.' }, { status: 401 });
    }

    const cuerpo = await peticion.json();
    const citaId = String(cuerpo.cita_id || '');
    const nuevoEstado = String(cuerpo.estado || '');
    const observacion = sanitizarNotas(cuerpo.observacion_post_servicio);

    const estadosPermitidos = ['completada', 'no_asistio', 'cancelada_peluquero'];
    if (!citaId || !estadosPermitidos.includes(nuevoEstado)) {
      return Response.json({ error: 'Datos de actualizacion de cita no validos.' }, { status: 400 });
    }

    const sql = obtenerClienteSql();

    const filas = await sql`
      SELECT id, mascota_id
      FROM citas
      WHERE id = ${citaId} AND peluquero_id = ${usuario.id}
      LIMIT 1
    `;

    if (filas.length === 0) {
      return Response.json({ error: 'Cita no encontrada en tu local.' }, { status: 404 });
    }

    const cita = filas[0];

    await sql`
      UPDATE citas
      SET estado = ${nuevoEstado},
          observacion_post_servicio = COALESCE(${observacion}, observacion_post_servicio)
      WHERE id = ${cita.id}
    `;

    // Si la cita tiene una mascota guardada de un tutor con cuenta y hay observacion nueva,
    // actualizamos tambien su ficha tecnica para futuras atenciones.
    if (cita.mascota_id && observacion) {
      await sql`
        UPDATE mascotas
        SET notas_peluquero = ${observacion}
        WHERE id = ${cita.mascota_id}
      `;
    }

    return Response.json({ mensaje: 'Estado de la cita actualizado correctamente.' });
  } catch (error) {
    console.error('Error al actualizar estado de cita:', error);
    return Response.json({ error: 'Error interno al actualizar la cita.' }, { status: 500 });
  }
}
