import { obtenerUsuarioDesdePeticion } from '../../lib/autenticacion.js';

/**
 * Devuelve la informacion basica del usuario autenticado actual o null si no hay sesion.
 */
export async function GET(peticion) {
  const usuario = await obtenerUsuarioDesdePeticion(peticion);
  return Response.json({ autenticado: Boolean(usuario), usuario });
}
