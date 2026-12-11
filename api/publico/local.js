import { obtenerClienteSql } from '../../lib/conexion-bd.js';
import { validarYNormalizarSlug } from '../../lib/validaciones.js';

/**
 * Obtiene la informacion publica de una peluqueria a partir de su enlace unico (slug),
 * incluyendo su ubicacion, horarios semanales y catalogo de servicios activos.
 */
export async function GET(peticion) {
  try {
    const url = new URL(peticion.url);
    const slugParam = url.searchParams.get('slug') || '';
    const { valido, valorNormalizado: slug } = validarYNormalizarSlug(slugParam);

    if (!valido) {
      return Response.json({ error: 'Enlace de peluqueria no valido.' }, { status: 400 });
    }

    const sql = obtenerClienteSql();

    const locales = await sql`
      SELECT
        p.id, p.nombre, p.apellido, p.nombre_local, p.slug_url,
        p.direccion, p.telefono, p.anticipacion_min_horas,
        c.nombre AS comuna_nombre,
        r.nombre AS region_nombre
      FROM peluqueros p
      INNER JOIN comunas c ON p.comuna_id = c.id
      INNER JOIN regiones r ON c.region_id = r.id
      WHERE p.slug_url = ${slug}
      LIMIT 1
    `;

    if (locales.length === 0) {
      return Response.json({ error: 'No encontramos ninguna peluqueria con este enlace.' }, { status: 404 });
    }

    const local = locales[0];

    const [servicios, horarios] = await Promise.all([
      sql`
        SELECT id, nombre, descripcion, usa_matriz_completa, duracion_fija_min,
               aplica_extra_comportamiento, precio_referencial_base
        FROM servicios
        WHERE peluquero_id = ${local.id} AND activo = TRUE
        ORDER BY usa_matriz_completa DESC, precio_referencial_base DESC
      `,
      sql`
        SELECT dia_semana, activo, hora_apertura, hora_cierre, colacion_inicio, colacion_fin
        FROM horarios_disponibilidad
        WHERE peluquero_id = ${local.id}
        ORDER BY dia_semana ASC
      `
    ]);

    return Response.json({ local, servicios, horarios });
  } catch (error) {
    console.error('Error al cargar perfil publico del local:', error);
    return Response.json({ error: 'Error interno al consultar el local.' }, { status: 500 });
  }
}
