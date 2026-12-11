import bcrypt from 'bcryptjs';
import { obtenerClienteSql } from '../../lib/conexion-bd.js';
import { validarYNormalizarCorreo } from '../../lib/validaciones.js';
import { firmarTokenSesion, crearCabeceraCookieSesion } from '../../lib/autenticacion.js';

/**
 * Autentica a un peluquero o a un tutor verificando su correo y contrasena,
 * emitiendo una cookie de sesion HttpOnly si las credenciales son correctas.
 */
export async function POST(peticion) {
  try {
    const cuerpo = await peticion.json();
    const rol = cuerpo.rol === 'tutor' ? 'tutor' : 'peluquero';
    const { valido: correoValido, valorNormalizado: email } = validarYNormalizarCorreo(cuerpo.email);
    const password = String(cuerpo.password || '');

    if (!correoValido || !password) {
      return Response.json({ error: 'Ingresa tu correo y contrasena.' }, { status: 400 });
    }

    const sql = obtenerClienteSql();
    let usuario = null;

    if (rol === 'peluquero') {
      const filas = await sql`
        SELECT id, nombre, email, password_hash
        FROM peluqueros
        WHERE email = ${email}
        LIMIT 1
      `;
      usuario = filas[0] || null;
    } else {
      const filas = await sql`
        SELECT id, nombre, email, password_hash
        FROM tutores
        WHERE email = ${email}
        LIMIT 1
      `;
      usuario = filas[0] || null;
    }

    if (!usuario) {
      return Response.json({ error: 'Correo o contrasena incorrectos.' }, { status: 401 });
    }

    const passwordCoincide = await bcrypt.compare(password, usuario.password_hash);
    if (!passwordCoincide) {
      return Response.json({ error: 'Correo o contrasena incorrectos.' }, { status: 401 });
    }

    const token = await firmarTokenSesion({
      id: usuario.id,
      rol,
      nombre: usuario.nombre,
      email: usuario.email
    });

    const destino = rol === 'peluquero' ? '/panel-peluquero.html' : '/panel-tutor.html';

    return new Response(
      JSON.stringify({
        mensaje: 'Inicio de sesion exitoso.',
        redirigirA: destino
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Set-Cookie': crearCabeceraCookieSesion(token)
        }
      }
    );
  } catch (error) {
    console.error('Error en login:', error);
    return Response.json({ error: 'Error interno al iniciar sesion.' }, { status: 500 });
  }
}