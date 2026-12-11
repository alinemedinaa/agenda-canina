import { obtenerClienteSql } from '../../lib/conexion-bd.js';

/**
 * Entrega los catalogos precargados de regiones, comunas y razas caninas
 * para poblar los selectores desplegables en formularios publicos y privados.
 */
export async function GET() {
  try {
    const sql = obtenerClienteSql();

    const [regiones, comunas, razas] = await Promise.all([
      sql`SELECT id, nombre FROM regiones ORDER BY orden ASC`,
      sql`SELECT id, region_id, nombre FROM comunas ORDER BY nombre ASC`,
      sql`SELECT id, nombre, tamano_sugerido, manto_sugerido FROM razas ORDER BY nombre ASC`
    ]);

    return Response.json({ regiones, comunas, razas });
  } catch (error) {
    console.error('Error al obtener catalogos:', error);
    return Response.json({ error: 'No se pudieron cargar los catalogos.' }, { status: 500 });
  }
}
