/**
 * Realiza una peticion JSON hacia los endpoints del servidor (/api/*)
 * manejando automaticamente cabeceras, credenciales de sesion y errores HTTP.
 *
 * @param {string} url - Ruta relativa del endpoint (ej. '/api/auth/login').
 * @param {object} [opciones] - Configuracion opcional (metodo, cuerpo JSON).
 * @returns {Promise<object>} Respuesta parseada en JSON.
 */
export async function peticionApi(url, opciones = {}) {
  const configuracion = {
    method: opciones.metodo || 'GET',
    headers: {
      'Content-Type': 'application/json'
    },
    credentials: 'same-origin'
  };

  if (opciones.cuerpo !== undefined) {
    configuracion.body = JSON.stringify(opciones.cuerpo);
  }

  const respuesta = await fetch(url, configuracion);
  const datos = await respuesta.json().catch(() => ({}));

  if (!respuesta.ok) {
    throw new Error(datos.error || 'Ocurrio un error al procesar la solicitud.');
  }

  return datos;
}

/**
 * Muestra un mensaje visual de error o exito dentro de un contenedor de alerta.
 *
 * @param {HTMLElement|null} contenedor - Elemento DOM del mensaje.
 * @param {string} texto - Mensaje a mostrar al usuario.
 * @param {'error'|'exito'} [tipo='error'] - Estilo visual de la alerta.
 */
export function mostrarMensaje(contenedor, texto, tipo = 'error') {
  if (!contenedor) return;
  contenedor.textContent = texto;
  contenedor.className = `mensaje-estado ${tipo === 'exito' ? 'mensaje-exito' : 'mensaje-error'}`;
  contenedor.style.display = 'block';
  contenedor.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

/**
 * Oculta un contenedor de mensaje previamente mostrado.
 *
 * @param {HTMLElement|null} contenedor - Elemento DOM del mensaje.
 */
export function ocultarMensaje(contenedor) {
  if (!contenedor) return;
  contenedor.style.display = 'none';
  contenedor.textContent = '';
}

/**
 * Formatea un numero entero como moneda chilena ($22.000).
 *
 * @param {number|string} monto - Valor numerico en pesos.
 * @returns {string} Monto formateado.
 */
export function formatearPesos(monto) {
  const valor = Number(monto) || 0;
  return `$${valor.toLocaleString('es-CL')}`;
}

/**
 * Formatea una marca de tiempo ISO a fecha y hora legible en Chile.
 *
 * @param {string} fechaIso - Cadena TIMESTAMPTZ proveniente de PostgreSQL.
 * @returns {{ fechaTexto: string, horaTexto: string }} Fecha larga y hora HH:MM.
 */
export function formatearFechaHoraChile(fechaIso) {
  const fecha = new Date(fechaIso);
  const fechaTexto = fecha.toLocaleDateString('es-CL', {
    timeZone: 'America/Santiago',
    weekday: 'long',
    day: 'numeric',
    month: 'long'
  });
  const horaTexto = fecha.toLocaleTimeString('es-CL', {
    timeZone: 'America/Santiago',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
  return { fechaTexto, horaTexto };
}

/**
 * Devuelve la fecha actual en formato YYYY-MM-DD ajustada a la zona local del navegador.
 *
 * @returns {string} Fecha en formato ISO corto (YYYY-MM-DD).
 */
export function obtenerFechaHoyLocal() {
  const hoy = new Date();
  const anio = hoy.getFullYear();
  const mes = String(hoy.getMonth() + 1).padStart(2, '0');
  const dia = String(hoy.getDate()).padStart(2, '0');
  return `${anio}-${mes}-${dia}`;
}

/**
 * Traduce los codigos internos de tamano, manto, nudos y comportamiento
 * a etiquetas claras para mostrar en pantalla.
 */
export const ETIQUETAS_MASCOTA = {
  tamano: {
    mini: 'Mini (hasta 5 kg)',
    pequeno: 'Pequeño (5-10 kg)',
    mediano: 'Mediano (10-22 kg)',
    grande: 'Grande (22-38 kg)',
    gigante: 'Gigante (+38 kg)'
  },
  tipo_manto: {
    corto: 'Pelo corto',
    largo_liso: 'Pelo largo liso',
    rizado: 'Pelo rizado / lanoso',
    doble_manto: 'Doble manto'
  },
  estado_manto: {
    sin_motas: 'Sin nudos',
    motas_leves: 'Nudos leves',
    muy_anudado: 'Muy anudado'
  },
  comportamiento: {
    tranquilo: 'Tranquilo',
    nervioso: 'Nervioso',
    reactivo: 'Reactivo / difícil manejo'
  }
};
