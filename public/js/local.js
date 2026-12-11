import { peticionApi, formatearPesos } from './utilidades.js';

const NOMBRES_DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

/**
 * Obtiene el identificador unico (slug) del local desde el parametro ?slug=
 * o directamente desde la ruta amigable (ej. /demo-peluqueria).
 *
 * @returns {string} Slug limpio o 'demo-peluqueria' por defecto.
 */
function obtenerSlugDesdeUrl() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('slug')) {
    return params.get('slug').trim().toLowerCase();
  }

  const rutaLimpia = window.location.pathname.replace(/^\/+|\/+$/g, '');
  if (rutaLimpia && rutaLimpia !== 'local.html' && rutaLimpia !== 'local') {
    return rutaLimpia.toLowerCase();
  }

  return 'demo-peluqueria';
}

document.addEventListener('DOMContentLoaded', async () => {
  const slug = obtenerSlugDesdeUrl();

  const elNombreLocal = document.getElementById('nombre-local');
  const elUbicacion = document.getElementById('ubicacion-local');
  const elProfesional = document.getElementById('profesional-local');
  const elTelefono = document.getElementById('telefono-local');
  const elAnticipacion = document.getElementById('anticipacion-local');
  const elListaHorarios = document.getElementById('lista-horarios-local');
  const elContenedorServicios = document.getElementById('contenedor-servicios');
  const elAlertaError = document.getElementById('alerta-error-local');

  try {
    const datos = await peticionApi(`/api/publico/local?slug=${encodeURIComponent(slug)}`);
    const { local, servicios, horarios } = datos;

    document.title = `${local.nombre_local} | Agenda Canina`;
    elNombreLocal.textContent = local.nombre_local;
    elUbicacion.textContent = `${local.direccion}, ${local.comuna_nombre} (${local.region_nombre})`;
    elProfesional.textContent = `Atendido por: ${local.nombre} ${local.apellido}`;
    elTelefono.textContent = `Teléfono de contacto: ${local.telefono}`;
    elAnticipacion.textContent = `Anticipación mínima para agendar o cancelar: ${local.anticipacion_min_horas} hora(s).`;

    // Renderizar horarios semanales
    elListaHorarios.innerHTML = '';
    horarios.forEach((dia) => {
      const li = document.createElement('li');
      li.className = 'fila-horario';

      const spanDia = document.createElement('span');
      spanDia.textContent = NOMBRES_DIAS[dia.dia_semana];

      const spanHoras = document.createElement('span');
      if (dia.activo) {
        const apertura = dia.hora_apertura.slice(0, 5);
        const cierre = dia.hora_cierre.slice(0, 5);
        spanHoras.textContent = `${apertura} - ${cierre}`;
      } else {
        spanHoras.textContent = 'Cerrado';
        spanHoras.style.color = 'var(--color-texto-suave)';
      }

      li.append(spanDia, spanHoras);
      elListaHorarios.appendChild(li);
    });

    // Renderizar catalogo de servicios activos
    elContenedorServicios.innerHTML = '';

    if (servicios.length === 0) {
      elContenedorServicios.innerHTML = '<article class="tarjeta"><p>Este local aún no tiene servicios publicados.</p></article>';
      return;
    }

    servicios.forEach((servicio) => {
      const tarjeta = document.createElement('article');
      tarjeta.className = 'tarjeta tarjeta-servicio';

      const bloqueInfo = document.createElement('div');
      bloqueInfo.className = 'servicio-info';

      const titulo = document.createElement('h3');
      titulo.textContent = servicio.nombre;

      const descripcion = document.createElement('p');
      descripcion.textContent = servicio.descripcion;

      const meta = document.createElement('p');
      meta.className = 'servicio-meta';
      const textoTiempo = servicio.usa_matriz_completa
        ? 'Duración estimada según tamaño y manto de tu perro'
        : `Duración aproximada: ${servicio.duracion_fija_min} min`;
      meta.textContent = `${textoTiempo} · Valor referencial: ${formatearPesos(servicio.precio_referencial_base)}`;

      bloqueInfo.append(titulo, descripcion, meta);

      const enlaceAgendar = document.createElement('a');
      enlaceAgendar.className = 'boton boton-primario';
      enlaceAgendar.href = `/agendar.html?slug=${encodeURIComponent(local.slug_url)}&servicio=${encodeURIComponent(servicio.id)}`;
      enlaceAgendar.textContent = 'Agendar este servicio';

      tarjeta.append(bloqueInfo, enlaceAgendar);
      elContenedorServicios.appendChild(tarjeta);
    });
  } catch (error) {
    elNombreLocal.textContent = 'Local no disponible';
    elUbicacion.textContent = '';
    elContenedorServicios.innerHTML = '';
    elAlertaError.textContent = error.message;
    elAlertaError.style.display = 'block';
  }
});