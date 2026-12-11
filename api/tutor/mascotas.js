import { obtenerClienteSql } from '../../lib/conexion-bd.js';
import { obtenerUsuarioDesdePeticion } from '../../lib/autenticacion.js';
import { limpiarEspacios, esNombreValido } from '../../lib/validaciones.js';

/**
 * GET: Lista las mascotas guardadas por el tutor autenticado.
 */
export async function GET(peticion) {
  try {
    const usuario = await obtenerUsuarioDesdePeticion(peticion);
    if (!usuario || usuario.rol !== 'tutor') {
      return Response.json({ error: 'Acceso no autorizado.' }, { status: 401 });
    }

    const sql = obtenerClienteSql();
    const mascotas = await sql`
      SELECT id, raza_id, raza, nombre, tamano, tipo_manto, comportamiento_habitual, notas_peluquero
      FROM mascotas
      WHERE tutor_id = ${usuario.id}
      ORDER BY nombre ASC
    `;

    return Response.json({ mascotas });
  } catch (error) {
    console.error('Error al listar mascotas del tutor:', error);
    return Response.json({ error: 'Error interno al cargar tus mascotas.' }, { status: 500 });
  }
}

/**
 * POST: Guarda una nueva mascota en el perfil del tutor autenticado.
 */
export async function POST(peticion) {
  try {
    const usuario = await obtenerUsuarioDesdePeticion(peticion);
    if (!usuario || usuario.rol !== 'tutor') {
      return Response.json({ error: 'Acceso no autorizado.' }, { status: 401 });
    }

    const cuerpo = await peticion.json();
    const nombre = limpiarEspacios(cuerpo.nombre);
    const razaId = cuerpo.raza_id && cuerpo.raza_id !== 'otra' ? Number(cuerpo.raza_id) : null;
    const razaTexto = limpiarEspacios(cuerpo.raza);
    const tamano = String(cuerpo.tamano || '');
    const tipoManto = String(cuerpo.tipo_manto || '');
    const comportamiento = String(cuerpo.comportamiento_habitual || 'tranquilo');

    if (!esNombreValido(nombre)) {
      return Response.json({ error: 'Ingresa un nombre valido para tu mascota (2 a 40 letras).' }, { status: 400 });
    }
    if (!['mini', 'pequeno', 'mediano', 'grande', 'gigante'].includes(tamano)) {
      return Response.json({ error: 'Tamano no valido.' }, { status: 400 });
    }
    if (!['corto', 'largo_liso', 'rizado', 'doble_manto'].includes(tipoManto)) {
      return Response.json({ error: 'Tipo de manto no valido.' }, { status: 400 });
    }
    if (!['tranquilo', 'nervioso', 'reactivo'].includes(comportamiento)) {
      return Response.json({ error: 'Comportamiento habitual no valido.' }, { status: 400 });
    }

    const sql = obtenerClienteSql();

    let nombreRazaFinal = razaTexto || 'Mestizo';
    if (razaId && Number.isInteger(razaId)) {
      const filasRaza = await sql`SELECT nombre FROM razas WHERE id = ${razaId} LIMIT 1`;
      if (filasRaza.length > 0) {
        nombreRazaFinal = filasRaza[0].nombre;
      }
    }

    const [mascotaCreada] = await sql`
      INSERT INTO mascotas (
        tutor_id, raza_id, raza, nombre, tamano, tipo_manto, comportamiento_habitual
      )
      VALUES (
        ${usuario.id}, ${razaId}, ${nombreRazaFinal}, ${nombre},
        ${tamano}, ${tipoManto}, ${comportamiento}
      )
      RETURNING id, nombre, raza
    `;

    return Response.json(
      { mensaje: 'Mascota registrada en tu perfil.', mascota: mascotaCreada },
      { status: 201 }
    );
  } catch (error) {
    console.error('Error al guardar mascota del tutor:', error);
    return Response.json({ error: 'Error interno al registrar la mascota.' }, { status: 500 });
  }
}