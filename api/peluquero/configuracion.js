import { obtenerClienteSql } from '../../lib/conexion-bd.js';
import { obtenerUsuarioDesdePeticion } from '../../lib/autenticacion.js';

/**
 * GET: Entrega el perfil completo del peluquero autenticado y su horario semanal.
 */
export async function GET(peticion) {
  try {
    const usuario = await obtenerUsuarioDesdePeticion(peticion);
    if (!usuario || usuario.rol !== 'peluquero') {
      return Response.json({ error: 'Acceso no autorizado.' }, { status: 401 });
    }

    const sql = obtenerClienteSql();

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

    if (perfilFilas.length === 0) {
      return Response.json({ error: 'Perfil no encontrado.' }, { status: 404 });
    }

    return Response.json({
      perfil: perfilFilas[0],
      horarios
    });
  } catch (error) {
    console.error('Error al obtener configuracion del peluquero:', error);
    return Response.json({ error: 'Error interno al cargar configuracion.' }, { status: 500 });
  }
}

/**
 * PATCH: Actualiza la jornada laboral estandar o la calibracion de tiempos del peluquero.
 */
export async function PATCH(peticion) {
  try {
    const usuario = await obtenerUsuarioDesdePeticion(peticion);
    if (!usuario || usuario.rol !== 'peluquero') {
      return Response.json({ error: 'Acceso no autorizado.' }, { status: 401 });
    }

    const cuerpo = await peticion.json();
    const tipoActualizacion = cuerpo.tipo;
    const sql = obtenerClienteSql();

    if (tipoActualizacion === 'jornada') {
      const horaApertura = String(cuerpo.hora_apertura || '');
      const horaCierre = String(cuerpo.hora_cierre || '');
      const colacionInicio = cuerpo.colacion_inicio ? String(cuerpo.colacion_inicio) : null;
      const colacionFin = cuerpo.colacion_fin ? String(cuerpo.colacion_fin) : null;
      const anticipacion = Number(cuerpo.anticipacion_min_horas);

      if (!/^\d{2}:\d{2}$/.test(horaApertura) || !/^\d{2}:\d{2}$/.test(horaCierre) || horaCierre <= horaApertura) {
        return Response.json({ error: 'La hora de cierre debe ser posterior a la hora de apertura.' }, { status: 400 });
      }
      if (colacionInicio && colacionFin && colacionFin <= colacionInicio) {
        return Response.json({ error: 'El fin de colacion debe ser posterior al inicio.' }, { status: 400 });
      }
      if (!Number.isInteger(anticipacion) || anticipacion < 1 || anticipacion > 72) {
        return Response.json({ error: 'Las horas de anticipacion deben estar entre 1 y 72.' }, { status: 400 });
      }

      await sql`
        UPDATE peluqueros
        SET anticipacion_min_horas = ${anticipacion}
        WHERE id = ${usuario.id}
      `;

      // Actualiza los dias activos (Lunes a Sabado por defecto) con el nuevo bloque horario
      await sql`
        UPDATE horarios_disponibilidad
        SET hora_apertura = ${horaApertura},
            hora_cierre = ${horaCierre},
            colacion_inicio = ${colacionInicio},
            colacion_fin = ${colacionFin}
        WHERE peluquero_id = ${usuario.id} AND activo = TRUE
      `;

      return Response.json({ mensaje: 'Jornada laboral y anticipacion actualizadas.' });
    }

    if (tipoActualizacion === 'calibracion') {
      const factorVelocidad = Number(cuerpo.factor_velocidad);
      const experienciaMantos = cuerpo.experiencia_mantos === 'en_desarrollo' ? 'en_desarrollo' : 'consolidada';

      if (![0.75, 1.0, 1.15].includes(factorVelocidad)) {
        return Response.json({ error: 'Factor de velocidad no valido.' }, { status: 400 });
      }

      await sql`
        UPDATE peluqueros
        SET factor_velocidad = ${factorVelocidad},
            experiencia_mantos = ${experienciaMantos}
        WHERE id = ${usuario.id}
      `;

      return Response.json({ mensaje: 'Calibracion de tiempos actualizada correctamente.' });
    }

    return Response.json({ error: 'Tipo de actualizacion no reconocido.' }, { status: 400 });
  } catch (error) {
    console.error('Error al guardar configuracion del peluquero:', error);
    return Response.json({ error: 'Error interno al guardar la configuracion.' }, { status: 500 });
  }
}