import { crearCabeceraCerrarSesion } from '../../lib/autenticacion.js';

/**
 * Cierra la sesion activa eliminando la cookie JWT del navegador.
 */
export async function POST() {
  return new Response(
    JSON.stringify({ mensaje: 'Sesion cerrada correctamente.' }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Set-Cookie': crearCabeceraCerrarSesion()
      }
    }
  );
}