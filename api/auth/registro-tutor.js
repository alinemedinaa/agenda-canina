import bcrypt from 'bcryptjs';
import { obtenerClienteSql } from '../../lib/conexion-bd.js';
import {
  limpiarEspacios,
  esNombreValido,
  validarYNormalizarCorreo,
  validarYNormalizarTelefonoChileno,
  esPasswordValida
} from '../../lib/validaciones.js';
import { firmarTokenSesion, crearCabeceraCookieSesion } from '../../lib/autenticacion.js';

/**
 * Registra una nueva cuenta de tutor de mascota e inicia su sesion automaticamente.
 */
export async function POST(peticion) {
  try {
    const cuerpo = await peticion.json();

    const nombre = limpiarEspacios(cuerpo.nombre);
    const apellido = limpiarEspacios(cuerpo.apellido);
    const { valido: correoValido, valorNormalizado: email } = validarYNormalizarCorreo(cuerpo.email);
    const { valido: telefonoValido, valorNormalizado: telefono } = validarYNormalizarTelefonoChileno(cuerpo.telefono);
    const password = String(cuerpo.password || '');

    if (!esNombreValido(nombre) || !esNombreValido(apellido)) {
      return Response.json({ error: 'Nombre y apellido deben contener entre 2 y 50 letras validas.' }, { status: 400 });
    }
    if (!telefonoValido) {
      return Response.json({ error: 'Ingresa un telefono movil chileno valido (+569XXXXXXXX).' }, { status: 400 });
    }
    if (!correoValido) {
      return Response.json({ error: 'El correo electronico ingresado no es valido.' }, { status: 400 });
    }
    if (!esPasswordValida(password)) {
      return Response.json({ error: 'La contrasena debe tener entre 8 y 64 caracteres, incluyendo letras y numeros.' }, { status: 400 });
    }

    const sql = obtenerClienteSql();

    const existente = await sql`SELECT id FROM tutores WHERE email = ${email} LIMIT 1`;
    if (existente.length > 0) {
      return Response.json({ error: 'Ya existe una cuenta de tutor registrada con este correo.' }, { status: 409 });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const [nuevoTutor] = await sql`
      INSERT INTO tutores (nombre, apellido, email, password_hash, telefono)
      VALUES (${nombre}, ${apellido}, ${email}, ${passwordHash}, ${telefono})
      RETURNING id, nombre, email
    `;

    const token = await firmarTokenSesion({
      id: nuevoTutor.id,
      rol: 'tutor',
      nombre: nuevoTutor.nombre,
      email: nuevoTutor.email
    });

    return new Response(
      JSON.stringify({
        mensaje: 'Cuenta de tutor registrada exitosamente.',
        redirigirA: '/panel-tutor.html'
      }),
      {
        status: 201,
        headers: {
          'Content-Type': 'application/json',
          'Set-Cookie': crearCabeceraCookieSesion(token)
        }
      }
    );
  } catch (error) {
    console.error('Error en registro-tutor:', error);
    return Response.json({ error: 'Error interno al registrar el tutor.' }, { status: 500 });
  }
}