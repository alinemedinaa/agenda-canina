/**
 * Limpia espacios al inicio/final y reemplaza multiples espacios internos por uno solo.
 *
 * @param {string} texto - Cadena de entrada a normalizar.
 * @returns {string} Texto limpio.
 */
export function limpiarEspacios(texto) {
  if (typeof texto !== 'string') return '';
  return texto.trim().replace(/\s+/g, ' ');
}

/**
 * Valida que un nombre o apellido contenga solo letras (incluyendo tildes, enie y dieresis),
 * espacios o guiones simples, con una longitud entre 2 y 50 caracteres.
 *
 * @param {string} valor - Nombre o apellido a validar.
 * @returns {boolean} True si cumple con el formato permitido.
 */
export function esNombreValido(valor) {
  const limpio = limpiarEspacios(valor);
  if (limpio.length < 2 || limpio.length > 50) return false;
  const expresionLetras = /^[A-Za-zÁÉÍÓÚáéíóúÑñÜü\s-]+$/;
  return expresionLetras.test(limpio);
}

/**
 * Normaliza y valida el formato estandar de un correo electronico.
 *
 * @param {string} correo - Direccion de correo electronico.
 * @returns {{ valido: boolean, valorNormalizado: string }} Resultado y correo en minusculas.
 */
export function validarYNormalizarCorreo(correo) {
  const normalizado = limpiarEspacios(correo).toLowerCase();
  if (normalizado.length === 0 || normalizado.length > 100) {
    return { valido: false, valorNormalizado: normalizado };
  }
  const expresionCorreo = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  return {
    valido: expresionCorreo.test(normalizado),
    valorNormalizado: normalizado
  };
}

/**
 * Valida y estandariza un telefono movil chileno al formato +569XXXXXXXX.
 * Acepta entradas como "987654321", "56987654321" o "+56 9 8765-4321".
 *
 * @param {string} telefono - Numero ingresado por el usuario.
 * @returns {{ valido: boolean, valorNormalizado: string }} Resultado y numero estandarizado.
 */
export function validarYNormalizarTelefonoChileno(telefono) {
  if (typeof telefono !== 'string') {
    return { valido: false, valorNormalizado: '' };
  }

  // Conserva unicamente los digitos numericos
  const soloDigitos = telefono.replace(/\D/g, '');

  // Caso 1: 9 digitos comenzando en 9 (ej. 987654321)
  if (/^9\d{8}$/.test(soloDigitos)) {
    return { valido: true, valorNormalizado: `+56${soloDigitos}` };
  }

  // Caso 2: 11 digitos comenzando en 569 (ej. 56987654321)
  if (/^569\d{8}$/.test(soloDigitos)) {
    return { valido: true, valorNormalizado: `+${soloDigitos}` };
  }

  return { valido: false, valorNormalizado: telefono.trim() };
}

/**
 * Verifica que una contrasena tenga entre 8 y 64 caracteres, e incluya al menos
 * una letra y un numero.
 *
 * @param {string} password - Contrasena en texto plano antes de encriptar.
 * @returns {boolean} True si es segura segun las reglas del sistema.
 */
export function esPasswordValida(password) {
  if (typeof password !== 'string') return false;
  if (password.length < 8 || password.length > 64) return false;
  const tieneLetra = /[A-Za-zÁÉÍÓÚáéíóúÑñ]/.test(password);
  const tieneNumero = /\d/.test(password);
  return tieneLetra && tieneNumero;
}

/**
 * Normaliza y valida el enlace personalizado (slug_url) de un peluquero,
 * evitando caracteres especiales y rutas reservadas del sistema.
 *
 * @param {string} slug - Texto propuesto para la URL del local.
 * @returns {{ valido: boolean, valorNormalizado: string }} Resultado y slug limpio.
 */
export function validarYNormalizarSlug(slug) {
  const reservadas = new Set([
    'api', 'acceso', 'agendar', 'cita', 'panel-peluquero',
    'panel-tutor', 'css', 'js', 'index', 'admin', 'login'
  ]);

  const normalizado = limpiarEspacios(slug)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // Elimina tildes
    .replace(/[^a-z0-9-]+/g, '-')    // Reemplaza espacios o simbolos por guion
    .replace(/^-+|-+$/g, '');        // Quita guiones al inicio o al final

  const esValido =
    normalizado.length >= 3 &&
    normalizado.length <= 50 &&
    !reservadas.has(normalizado);

  return { valido: esValido, valorNormalizado: normalizado };
}

/**
 * Sanitiza notas opcionales del tutor eliminando etiquetas HTML basicas
 * y recortando a un maximo de 300 caracteres.
 *
 * @param {string} notas - Texto opcional ingresado al reservar.
 * @returns {string|null} Texto sanitizado o null si esta vacio.
 */
export function sanitizarNotas(notas) {
  const limpio = limpiarEspacios(notas).replace(/[<>]/g, '');
  if (!limpio) return null;
  return limpio.slice(0, 300);
}