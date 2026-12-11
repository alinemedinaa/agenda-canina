import { obtenerClienteSql } from '../../lib/conexion-bd.js';
import { limpiarEspacios, validarYNormalizarCorreo } from '../../lib/validaciones.js';

/**
 * GET: Consulta el detalle de una cita mediante su codigo identificador y correo electronico.
 */
export async function GET(peticion) {
  try {
    const url = new URL(peticion.url);
    const codigo = limpiarEspacios(url.searchParams.get('codigo')).toUpperCase();
    const { valido: correoValido, valorNormalizado: email } = validarYNormalizarCorreo(url.searchParams.get('email'));

    if (!codigo || !correoValido) {
      return Response.json({ error: 'Ingresa un codigo de reserva y un correo electronico validos.' }, { status: 400 });
    }

    const sql = obtenerClienteSql();
    const filas = await sql`
      SELECT
        c.id, c.codigo_reserva, c.estado, c.mascota_nombre, c.mascota_raza,
        c.fecha_hora_inicio, c.fecha_hora_fin, c.duracion_estimada_min, c.precio_referencial,
        s.nombre AS servicio_nombre,
        p.nombre_local, p.direccion, p.anticipacion_min_horas,
        co.nombre AS comuna_nombre
      FROM citas c
      INNER JOIN servicios s ON c.servicio_id = s.id
      INNER JOIN peluqueros p ON c.peluquero_id = p.id
      INNER JOIN comunas co ON p.comuna_id = co.id
      WHERE c.codigo_reserva = ${codigo} AND c.tutor_email = ${email}
      LIMIT 1
    `;

    if (filas.length === 0) {
      return Response.json({ error: 'No encontramos ninguna reserva con ese codigo y correo.' }, { status: 404 });
    }

    return Response.json({ cita: filas[0] });
  } catch (error) {
    console.error('Error al buscar cita por codigo:', error);
    return Response.json({ error: 'Error interno al consultar la cita.' }, { status: 500 });
  }
}

/**
 * POST: Cancela una cita confirmada usando codigo + correo, verificando que se cumpla
 * el plazo minimo de anticipacion establecido por el peluquero.
 */
export async function POST(peticion) {
  try {
    const cuerpo = await peticion.json();
    const codigo = limpiarEspacios(cuerpo.codigo).toUpperCase();
    const { valido: correoValido, valorNormalizado: email } = validarYNormalizarCorreo(cuerpo.email);

    if (!codigo || !correoValido) {
      return Response.json({ error: 'Datos incompletos para cancelar la cita.' }, { status: 400 });
    }

    const sql = obtenerClienteSql();
    const filas = await sql`
      SELECT c.id, c.estado, c.fecha_hora_inicio, p.anticipacion_min_horas
      FROM citas c
      INNER JOIN peluqueros p ON c.peluquero_id = p.id
      WHERE c.codigo_reserva = ${codigo} AND c.tutor_email = ${email}
      LIMIT 1
    `;

    if (filas.length === 0) {
      return Response.json({ error: 'Reserva no encontrada.' }, { status: 404 });
    }

    const cita = filas[0];
    if (cita.estado !== 'confirmada') {
      return Response.json({ error: 'Esta cita ya no se encuentra activa para ser cancelada.' }, { status: 400 });
    }

    const horasRestantes = (new Date(cita.fecha_hora_inicio).getTime() - Date.now()) / 3600000;
    if (horasRestantes < Number(cita.anticipacion_min_horas)) {
      return Response.json({
        error: `No es posible cancelar en linea con menos de ${cita.anticipacion_min_horas} horas de anticipacion. Comunicate directamente con el local.`
      }, { status: 400 });
    }

    await sql`
      UPDATE citas
      SET estado = 'cancelada_tutor'
      WHERE id = ${cita.id}
    `;

    return Response.json({ mensaje: 'Tu cita ha sido cancelada y el horario quedo liberado.' });
  } catch (error) {
    console.error('Error al cancelar cita por codigo:', error);
    return Response.json({ error: 'Error interno al cancelar la cita.' }, { status: 500 });
  }
}