import { obtenerClienteSql } from '../../lib/conexion-bd.js';
import { obtenerUsuarioDesdePeticion } from '../../lib/autenticacion.js';

/**
 * Permite a un tutor autenticado cancelar una de sus propias reservas activas
 * respetando el margen de anticipacion configurado por el peluquero.
 */
export async function POST(peticion) {
  try {
    const usuario = await obtenerUsuarioDesdePeticion(peticion);
    if (!usuario || usuario.rol !== 'tutor') {
      return Response.json({ error: 'Acceso no autorizado.' }, { status: 401 });
    }

    const cuerpo = await peticion.json();
    const citaId = String(cuerpo.cita_id || '');
    if (!citaId) {
      return Response.json({ error: 'Identificador de cita no valido.' }, { status: 400 });
    }

    const sql = obtenerClienteSql();
    const filas = await sql`
      SELECT c.id, c.estado, c.fecha_hora_inicio, p.anticipacion_min_horas
      FROM citas c
      INNER JOIN peluqueros p ON c.peluquero_id = p.id
      WHERE c.id = ${citaId} AND c.tutor_id = ${usuario.id}
      LIMIT 1
    `;

    if (filas.length === 0) {
      return Response.json({ error: 'Cita no encontrada en tu cuenta.' }, { status: 404 });
    }

    const cita = filas[0];
    if (cita.estado !== 'confirmada') {
      return Response.json({ error: 'Solo se pueden cancelar citas confirmadas.' }, { status: 400 });
    }

    const horasRestantes = (new Date(cita.fecha_hora_inicio).getTime() - Date.now()) / 3600000;
    if (horasRestantes < Number(cita.anticipacion_min_horas)) {
      return Response.json({
        error: `Este local exige cancelar con al menos ${cita.anticipacion_min_horas} horas de anticipacion.`
      }, { status: 400 });
    }

    await sql`
      UPDATE citas
      SET estado = 'cancelada_tutor'
      WHERE id = ${cita.id}
    `;

    return Response.json({ mensaje: 'Cita cancelada correctamente.' });
  } catch (error) {
    console.error('Error al cancelar cita del tutor:', error);
    return Response.json({ error: 'Error interno al cancelar la cita.' }, { status: 500 });
  }
}