import { obtenerClienteSql } from '../../lib/conexion-bd.js';
import { obtenerUsuarioDesdePeticion } from '../../lib/autenticacion.js';
import { limpiarEspacios } from '../../lib/validaciones.js';

/**
 * GET: Lista todos los servicios (activos e inactivos) del peluquero autenticado.
 */
export async function GET(peticion) {
  try {
    const usuario = await obtenerUsuarioDesdePeticion(peticion);
    if (!usuario || usuario.rol !== 'peluquero') {
      return Response.json({ error: 'Acceso no autorizado.' }, { status: 401 });
    }

    const sql = obtenerClienteSql();
    const servicios = await sql`
      SELECT id, nombre, descripcion, usa_matriz_completa, duracion_fija_min,
             aplica_extra_comportamiento, precio_referencial_base, activo
      FROM servicios
      WHERE peluquero_id = ${usuario.id}
      ORDER BY activo DESC, usa_matriz_completa DESC, precio_referencial_base DESC
    `;

    return Response.json({ servicios });
  } catch (error) {
    console.error('Error al listar servicios del peluquero:', error);
    return Response.json({ error: 'Error interno al cargar servicios.' }, { status: 500 });
  }
}

/**
 * POST: Agrega un nuevo servicio al catalogo del local.
 */
export async function POST(peticion) {
  try {
    const usuario = await obtenerUsuarioDesdePeticion(peticion);
    if (!usuario || usuario.rol !== 'peluquero') {
      return Response.json({ error: 'Acceso no autorizado.' }, { status: 401 });
    }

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
  } catch (error) {
    console.error('Error al crear servicio:', error);
    return Response.json({ error: 'Error interno al agregar el servicio.' }, { status: 500 });
  }
}

/**
 * PATCH: Activa o desactiva un servicio existente del catalogo del peluquero.
 */
export async function PATCH(peticion) {
  try {
    const usuario = await obtenerUsuarioDesdePeticion(peticion);
    if (!usuario || usuario.rol !== 'peluquero') {
      return Response.json({ error: 'Acceso no autorizado.' }, { status: 401 });
    }

    const cuerpo = await peticion.json();
    const servicioId = String(cuerpo.servicio_id || '');
    const activo = Boolean(cuerpo.activo);

    if (!servicioId) {
      return Response.json({ error: 'Identificador de servicio no valido.' }, { status: 400 });
    }

    const sql = obtenerClienteSql();
    await sql`
      UPDATE servicios
      SET activo = ${activo}
      WHERE id = ${servicioId} AND peluquero_id = ${usuario.id}
    `;

    return Response.json({ mensaje: activo ? 'Servicio activado.' : 'Servicio desactivado.' });
  } catch (error) {
    console.error('Error al cambiar estado del servicio:', error);
    return Response.json({ error: 'Error interno al actualizar el servicio.' }, { status: 500 });
  }
}
