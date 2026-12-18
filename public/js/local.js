import { peticionApi, formatearPesos } from './utilidades.js';

const NOMBRES_DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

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

  const elUbicacion = document.getElementById('ubicacion-local');
  const elNombreLocal = document.getElementById('nombre-local-titulo');
  const elDireccion = document.getElementById('direccion-local');
  const elTelefono = document.getElementById('telefono-local');
  const elHorarioResumen = document.getElementById('horario-resumen-local');
  const btnAgendarInvitado = document.getElementById('btn-agendar-invitado');
  const elContenedorServicios = document.getElementById('contenedor-servicios');

  try {
    const datos = await peticionApi(`/api/publico?accion=local&slug=${encodeURIComponent(slug)}`);
    const { local, servicios, horarios } = datos;

    document.title = `${local.nombre_local} | Agenda Canina`;
    if (elUbicacion) elUbicacion.textContent = `${local.comuna_nombre}, ${local.region_nombre}`;
    if (elNombreLocal) elNombreLocal.textContent = local.nombre_local;
    if (elDireccion) elDireccion.textContent = `Dirección: ${local.direccion} (Atendido por ${local.nombre} ${local.apellido})`;
    if (elTelefono) elTelefono.textContent = `Contacto: ${local.telefono}`;

    if (btnAgendarInvitado) {
      btnAgendarInvitado.href = `/agendar.html?slug=${encodeURIComponent(local.slug_url)}`;
    }

    // Construir resumen compacto de horarios activos
    if (elHorarioResumen) {
      const diasActivos = (horarios || []).filter((h) => h.activo);
      if (diasActivos.length > 0) {
        // Orden lunes a domingo (dia_semana 0 = domingo)
        const ordenados = [...diasActivos].sort((a, b) => ((a.dia_semana + 6) % 7) - ((b.dia_semana + 6) % 7));
        const listaDias = ordenados.map((h) => NOMBRES_DIAS[h.dia_semana]).join(', ');
        const apertura = ordenados[0].hora_apertura.slice(0, 5);
        const cierre = ordenados[0].hora_cierre.slice(0, 5);
        elHorarioResumen.textContent = `Horario habitual: ${listaDias}, ${apertura} a ${cierre} hrs (Anticipación mín: ${local.anticipacion_min_horas}h)`;
      } else {
        elHorarioResumen.textContent = 'Horario habitual: Consultar disponibilidad en el calendario';
      }
    }

    // Renderizar catálogo de servicios activos
    if (elContenedorServicios) {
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
    }
  } catch (error) {
    if (elUbicacion) elUbicacion.textContent = 'Aviso';
    if (elNombreLocal) elNombreLocal.textContent = 'Local no disponible';
    if (elDireccion) elDireccion.textContent = error.message;
    if (elContenedorServicios) elContenedorServicios.innerHTML = '';
  }
});