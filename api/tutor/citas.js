import { obtenerClienteSql } from '../../lib/conexion-bd.js';
import { obtenerUsuarioDesdePeticion } from '../../lib/autenticacion.js';

/**
 * GET: Obtiene todas las citas asociadas a la cuenta del tutor autenticado,
 * ordenadas desde las mas proximas hacia las anteriores.
 */
export async function GET(peticion) {
  try {
    const usuario = await obtenerUsuarioDesdePeticion(peticion);
    if (!usuario || usuario.rol !== 'tutor') {
      return Response.json({ error: 'Acceso no autorizado.' }, { status: 401 });
    }

    const sql = obtenerClienteSql();
    const citas = await sql`
      SELECT
        c.id, c.codigo_reserva, c.estado,
        c.mascota_nombre, c.mascota_raza,
        c.fecha_hora_inicio, c.fecha_hora_fin, c.duracion_estimada_min, c.precio_referencial,
        c.notas_tutor, c.observacion_post_servicio,
        s.nombre AS servicio_nombre,
        p.nombre_local, p.direccion, p.telefono AS telefono_local, p.anticipacion_min_horas,
        co.nombre AS comuna_nombre
      FROM citas c
      INNER JOIN servicios s ON c.servicio_id = s.id
      INNER JOIN peluqueros p ON c.peluquero_id = p.id
      INNER JOIN comunas co ON p.comuna_id = co.id
      WHERE c.tutor_id = ${usuario.id}
      ORDER BY c.fecha_hora_inicio DESC
    `;

    return Response.json({ citas });
  } catch (error) {
    console.error('Error al consultar citas del tutor:', error);
    return Response.json({ error: 'Error interno al cargar tus citas.' }, { status: 500 });
  }
}