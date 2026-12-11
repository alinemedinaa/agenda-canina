import { neon } from '@neondatabase/serverless';

/**
 * Crea y retorna una instancia ejecutable para consultar la base de datos PostgreSQL en Neon.
 * Utiliza la variable de entorno DATABASE_URL configurada en Vercel o en .env.local.
 *
 * @returns {Function} Funcion etiquetada sql`...` lista para ejecutar consultas parametrizadas.
 */
export function obtenerClienteSql() {
  const urlConexion = process.env.DATABASE_URL;

  if (!urlConexion) {
    throw new Error('La variable de entorno DATABASE_URL no esta configurada.');
  }

  return neon(urlConexion);
}