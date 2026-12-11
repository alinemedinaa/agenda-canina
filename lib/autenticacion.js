import { SignJWT, jwtVerify } from 'jose';

const NOMBRE_COOKIE = 'agenda_canina_sesion';
const DURACION_SEGUNDOS = 60 * 60 * 24 * 7; // 7 dias

/**
 * Obtiene la clave secreta codificada para firmar y verificar tokens JWT.
 *
 * @returns {Uint8Array} Clave secreta en bytes.
 */
function obtenerClaveSecreta() {
  const secreto = process.env.JWT_SECRET;
  if (!secreto) {
    throw new Error('La variable de entorno JWT_SECRET no esta configurada.');
  }
  return new TextEncoder().encode(secreto);
}

/**
 * Genera un token JWT firmado con los datos basicos del usuario autenticado.
 *
 * @param {{ id: string, rol: 'peluquero'|'tutor', nombre: string, email: string }} datosUsuario
 * @returns {Promise<string>} Token JWT firmado.
 */
export async function firmarTokenSesion(datosUsuario) {
  return await new SignJWT({
    id: datosUsuario.id,
    rol: datosUsuario.rol,
    nombre: datosUsuario.nombre,
    email: datosUsuario.email
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${DURACION_SEGUNDOS}s`)
    .sign(obtenerClaveSecreta());
}

/**
 * Construye el encabezado Set-Cookie seguro (HttpOnly) para guardar la sesion en el navegador.
 *
 * @param {string} token - Token JWT generado.
 * @returns {string} Cadena lista para asignar en la cabecera Set-Cookie.
 */
export function crearCabeceraCookieSesion(token) {
  const esProduccion = process.env.NODE_ENV === 'production';
  const partes = [
    `${NOMBRE_COOKIE}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${DURACION_SEGUNDOS}`
  ];

  if (esProduccion) {
    partes.push('Secure');
  }

  return partes.join('; ');
}

/**
 * Construye una cabecera Set-Cookie expirada para cerrar la sesion del usuario.
 *
 * @returns {string} Cabecera que elimina la cookie del navegador.
 */
export function crearCabeceraCerrarSesion() {
  return `${NOMBRE_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

/**
 * Lee y verifica el token JWT desde la cabecera Cookie de una peticion HTTP.
 *
 * @param {Request} peticion - Objeto Request entrante en Vercel Functions.
 * @returns {Promise<{ id: string, rol: string, nombre: string, email: string } | null>} Datos del usuario o null si no hay sesion valida.
 */
export async function obtenerUsuarioDesdePeticion(peticion) {
  const cabeceraCookie = peticion.headers.get('cookie') || '';
  const coincidencias = cabeceraCookie
    .split(';')
    .map((fragmento) => fragmento.trim())
    .find((fragmento) => fragmento.startsWith(`${NOMBRE_COOKIE}=`));

  if (!coincidencias) return null;

  const token = coincidencias.slice(NOMBRE_COOKIE.length + 1);
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, obtenerClaveSecreta());
    return {
      id: String(payload.id),
      rol: String(payload.rol),
      nombre: String(payload.nombre),
      email: String(payload.email)
    };
  } catch {
    return null;
  }
}