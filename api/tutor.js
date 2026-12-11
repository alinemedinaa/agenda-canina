import { obtenerClienteSql } from '../lib/conexion-bd.js';
import { obtenerUsuarioDesdePeticion } from '../lib/autenticacion.js';
import { limpiarEspacios, esNombreValido } from '../lib/validaciones.js';

export async function GET(peticion) {
  try {
    const usuario = await obtenerUsuarioDesdePeticion(peticion);
    if (!usuario || usuario.rol !== 'tutor') {
      return Response.json({ error: 'Acceso no autorizado.' }, { status: 401 });
    }

    const url = new URL(peticion.url);
    const accion = url.searchParams.get('accion');
    const sql = obtenerClienteSql();

    // --- CITAS DEL TUTOR ---
    if (accion === 'citas') {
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
    }

    // --- MASCOTAS GUARDADAS DEL TUTOR ---
    if (accion === 'mascotas') {
      const mascotas = await sql`
        SELECT id, raza_id, raza, nombre, tamano, tipo_manto, comportamiento_habitual, notas_peluquero
        FROM mascotas
        WHERE tutor_id = ${usuario.id}
        ORDER BY nombre ASC
      `;
      return Response.json({ mascotas });
    }

    return Response.json({ error: 'Accion GET no reconocida en tutor.' }, { status: 400 });
  } catch (error) {
    console.error('Error GET en api/tutor:', error);
    return Response.json({ error: 'Error interno al consultar datos del tutor.' }, { status: 500 });
  }
}

export async function POST(peticion) {
  try {
    const usuario = await obtenerUsuarioDesdePeticion(peticion);
    if (!usuario || usuario.rol !== 'tutor') {
      return Response.json({ error: 'Acceso no autorizado.' }, { status: 401 });
    }

    const url = new URL(peticion.url);
    const accion = url.searchParams.get('accion');

    // --- GUARDAR NUEVA MASCOTA ---
    if (accion === 'mascotas') {
      const cuerpo = await peticion.json();
      const nombre = limpiarEspacios(cuerpo.nombre);
      const razaId = cuerpo.raza_id && cuerpo.raza_id !== 'otra' ? Number(cuerpo.raza_id) : null;
      const razaTexto = limpiarEspacios(cuerpo.raza);
      const tamano = String(cuerpo.tamano || '');
      const tipoManto = String(cuerpo.tipo_manto || '');
      const comportamiento = String(cuerpo.comportamiento_habitual || 'tranquilo');

      if (!esNombreValido(nombre)) return Response.json({ error: 'Ingresa un nombre valido para tu mascota.' }, { status: 400 });
      if (!['mini', 'pequeno', 'mediano', 'grande', 'gigante'].includes(tamano)) return Response.json({ error: 'Tamano no valido.' }, { status: 400 });
      if (!['corto', 'largo_liso', 'rizado', 'doble_manto'].includes(tipoManto)) return Response.json({ error: 'Tipo de manto no valido.' }, { status: 400 });
      if (!['tranquilo', 'nervioso', 'reactivo'].includes(comportamiento)) return Response.json({ error: 'Comportamiento no valido.' }, { status: 400 });

      const sql = obtenerClienteSql();
      let nombreRazaFinal = razaTexto || 'Mestizo';
      if (razaId && Number.isInteger(razaId)) {
        const filasRaza = await sql`SELECT nombre FROM razas WHERE id = ${razaId} LIMIT 1`;
        if (filasRaza.length > 0) nombreRazaFinal = filasRaza[0].nombre;
      }

      const [mascotaCreada] = await sql`
        INSERT INTO mascotas (tutor_id, raza_id, raza, nombre, tamano, tipo_manto, comportamiento_habitual)
        VALUES (${usuario.id}, ${razaId}, ${nombreRazaFinal}, ${nombre}, ${tamano}, ${tipoManto}, ${comportamiento})
        RETURNING id, nombre, raza
      `;
      return Response.json({ mensaje: 'Mascota registrada en tu perfil.', mascota: mascotaCreada }, { status: 201 });
    }

    return Response.json({ error: 'Accion POST no reconocida en tutor.' }, { status: 400 });
  } catch (error) {
    console.error('Error POST en api/tutor:', error);
    return Response.json({ error: 'Error interno al guardar mascota.' }, { status: 500 });
  }
}