import {
  peticionApi,
  mostrarMensaje,
  ocultarMensaje,
  formatearPesos,
  formatearFechaHoraChile,
  obtenerFechaHoyLocal,
  ETIQUETAS_MASCOTA
} from './utilidades.js';

const ESTADOS_CITA_PELUQUERO = {
  confirmada: { texto: 'Confirmada', clase: 'estado-confirmada' },
  completada: { texto: 'Completada', clase: 'estado-completada' },
  no_asistio: { texto: 'No asistió', clase: 'estado-cancelada' },
  cancelada_tutor: { texto: 'Cancelada por tutor', clase: 'estado-cancelada' },
  cancelada_peluquero: { texto: 'Cancelada por local', clase: 'estado-cancelada' }
};

document.addEventListener('DOMContentLoaded', async () => {
  const contenedorAlerta = document.getElementById('mensaje-panel-peluquero');
  const tituloBienvenida = document.getElementById('titulo-bienvenida-peluquero');
  const subtituloLocal = document.getElementById('subtitulo-local-peluquero');
  const enlacePerfilPublico = document.getElementById('enlace-ver-perfil-publico');
  const textoUrlPublica = document.getElementById('url-publica-texto');
  const btnCopiarEnlace = document.getElementById('btn-copiar-enlace-local');
  const btnCerrarSesion = document.getElementById('btn-cerrar-sesion');

  const inputFiltroFecha = document.getElementById('filtro-fecha-agenda');
  const contenedorCitas = document.getElementById('contenedor-lista-citas');
  const contenedorServicios = document.getElementById('contenedor-servicios-peluquero');

  // Navegacion por pestanas
  const botonesTab = document.querySelectorAll('.tab-panel');
  const secciones = ['sec-agenda', 'sec-horarios-calibracion', 'sec-local-servicios'];

  botonesTab.forEach((boton) => {
    boton.addEventListener('click', () => {
      ocultarMensaje(contenedorAlerta);
      const destino = boton.dataset.seccion;

      botonesTab.forEach((b) => {
        const activo = b.dataset.seccion === destino;
        b.classList.toggle('activo', activo);
        b.setAttribute('aria-selected', String(activo));
      });

      secciones.forEach((idSec) => {
        const el = document.getElementById(idSec);
        if (el) el.style.display = idSec === destino ? 'block' : 'none';
      });
    });
  });

  // 1. Verificar sesion de peluquero y cargar configuracion inicial
  try {
    const sesion = await peticionApi('/api/auth/sesion');
    if (!sesion.autenticado || sesion.usuario?.rol !== 'peluquero') {
      window.location.href = '/acceso.html';
      return;
    }

    await cargarConfiguracionYPerfil();
  } catch {
    window.location.href = '/acceso.html';
    return;
  }

  async function cargarConfiguracionYPerfil() {
    const datos = await peticionApi('/api/peluquero/configuracion');
    const { perfil, horarios } = datos;

    tituloBienvenida.textContent = `Hola, ${perfil.nombre} ${perfil.apellido}`;
    subtituloLocal.textContent = `${perfil.nombre_local} · ${perfil.direccion}, ${perfil.comuna_nombre}`;

    const rutaPublica = `/${perfil.slug_url}`;
    const urlCompleta = `${window.location.origin}${rutaPublica}`;

    if (enlacePerfilPublico) enlacePerfilPublico.href = rutaPublica;
    if (textoUrlPublica) textoUrlPublica.textContent = urlCompleta;

    if (btnCopiarEnlace) {
      btnCopiarEnlace.onclick = async () => {
        try {
          await navigator.clipboard.writeText(urlCompleta);
          mostrarMensaje(contenedorAlerta, 'Enlace copiado al portapapeles.', 'exito');
        } catch {
          mostrarMensaje(contenedorAlerta, `Copia tu enlace: ${urlCompleta}`, 'exito');
        }
      };
    }

    // Poblar formulario de jornada laboral
    const diaActivo = horarios.find((h) => h.activo) || horarios[1];
    if (diaActivo) {
      document.getElementById('hora-apertura').value = diaActivo.hora_apertura.slice(0, 5);
      document.getElementById('hora-cierre').value = diaActivo.hora_cierre.slice(0, 5);
      if (diaActivo.colacion_inicio) {
        document.getElementById('colacion-inicio').value = diaActivo.colacion_inicio.slice(0, 5);
      }
      if (diaActivo.colacion_fin) {
        document.getElementById('colacion-fin').value = diaActivo.colacion_fin.slice(0, 5);
      }
    }
    document.getElementById('anticipacion-horas').value = perfil.anticipacion_min_horas;

    // Poblar formulario de calibracion
    document.getElementById('config-velocidad').value = Number(perfil.factor_velocidad).toFixed(2);
    document.getElementById('config-experiencia').value = perfil.experiencia_mantos;
  }

  // 2. Agenda diaria de citas
  if (inputFiltroFecha) {
    inputFiltroFecha.value = obtenerFechaHoyLocal();
    inputFiltroFecha.addEventListener('change', () => cargarAgendaDelDia(inputFiltroFecha.value));
    await cargarAgendaDelDia(inputFiltroFecha.value);
  }

  async function cargarAgendaDelDia(fecha) {
    if (!fecha) return;
    contenedorCitas.innerHTML = '<article class="tarjeta"><p>Consultando agenda...</p></article>';

    try {
      const datos = await peticionApi(`/api/peluquero/agenda?fecha=${encodeURIComponent(fecha)}`);
      const citas = datos.citas || [];

      if (citas.length === 0) {
        contenedorCitas.innerHTML = '<article class="tarjeta"><p>No hay citas registradas para esta fecha.</p></article>';
        return;
      }

      contenedorCitas.innerHTML = '';

      citas.forEach((cita) => {
        const { horaTexto: horaIni } = formatearFechaHoraChile(cita.fecha_hora_inicio);
        const { horaTexto: horaFin } = formatearFechaHoraChile(cita.fecha_hora_fin);
        const infoEstado = ESTADOS_CITA_PELUQUERO[cita.estado] || { texto: cita.estado, clase: 'estado-confirmada' };

        const tarjeta = document.createElement('article');
        tarjeta.className = 'tarjeta tarjeta-cita';

        // Encabezado con bloque horario y estado
        const encabezado = document.createElement('div');
        encabezado.className = 'cita-encabezado';

        const bloqueHora = document.createElement('div');
        bloqueHora.innerHTML = `<span class="horario-bloque">${horaIni} - ${horaFin}</span> <span class="subtexto-panel">(${cita.duracion_estimada_min} min · ${cita.codigo_reserva})</span>`;

        const insignia = document.createElement('span');
        insignia.className = `insignia-estado ${infoEstado.clase}`;
        insignia.textContent = infoEstado.texto;

        encabezado.append(bloqueHora, insignia);

        // Datos principales de mascota, servicio y tutor
        const detalle = document.createElement('div');
        detalle.innerHTML = `
          <p><strong>${cita.mascota_nombre}</strong> (${cita.mascota_raza}) — <strong>${cita.servicio_nombre}</strong> (${formatearPesos(cita.precio_referencial)})</p>
          <p class="subtexto-panel">Tutor: ${cita.tutor_nombre} ${cita.tutor_apellido} · Tel: ${cita.tutor_telefono}</p>
        `;

        // Etiquetas tecnicas del perro (alertando nudos o reactividad)
        const filaEtiquetas = document.createElement('div');
        filaEtiquetas.className = 'fila-etiquetas-mascota';

        const etiquetas = [
          { texto: ETIQUETAS_MASCOTA.tamano[cita.tamano] || cita.tamano, alerta: false },
          { texto: ETIQUETAS_MASCOTA.tipo_manto[cita.tipo_manto] || cita.tipo_manto, alerta: ['rizado', 'doble_manto'].includes(cita.tipo_manto) },
          { texto: ETIQUETAS_MASCOTA.estado_manto[cita.estado_manto] || cita.estado_manto, alerta: cita.estado_manto !== 'sin_motas' },
          { texto: ETIQUETAS_MASCOTA.comportamiento[cita.comportamiento] || cita.comportamiento, alerta: cita.comportamiento !== 'tranquilo' }
        ];

        etiquetas.forEach((item) => {
          const span = document.createElement('span');
          span.className = `etiqueta-caracteristica ${item.alerta ? 'etiqueta-alerta' : ''}`;
          span.textContent = item.texto;
          filaEtiquetas.appendChild(span);
        });

        tarjeta.append(encabezado, detalle, filaEtiquetas);

        if (cita.notas_tutor) {
          const cajaNota = document.createElement('div');
          cajaNota.className = 'caja-nota-cita';
          cajaNota.textContent = `Nota del tutor: "${cita.notas_tutor}"`;
          tarjeta.appendChild(cajaNota);
        }

        if (cita.observacion_post_servicio) {
          const cajaObs = document.createElement('div');
          cajaObs.className = 'caja-nota-cita';
          cajaObs.style.borderLeftColor = 'var(--color-exito)';
          cajaObs.textContent = `Observación registrada: ${cita.observacion_post_servicio}`;
          tarjeta.appendChild(cajaObs);
        }

        // Botones de accion si la cita sigue confirmada
        if (cita.estado === 'confirmada') {
          const barraAcciones = document.createElement('div');
          barraAcciones.className = 'acciones-tarjeta-cita';

          const btnCompletar = document.createElement('button');
          btnCompletar.type = 'button';
          btnCompletar.className = 'boton boton-primario';
          btnCompletar.style.padding = '0.45rem 0.85rem';
          btnCompletar.textContent = 'Marcar completada';
          btnCompletar.addEventListener('click', () => actualizarEstadoCita(cita.id, 'completada', true));

          const btnNoAsistio = document.createElement('button');
          btnNoAsistio.type = 'button';
          btnNoAsistio.className = 'boton boton-sutil';
          btnNoAsistio.style.padding = '0.45rem 0.85rem';
          btnNoAsistio.textContent = 'No asistió';
          btnNoAsistio.addEventListener('click', () => actualizarEstadoCita(cita.id, 'no_asistio', false));

          const btnCancelar = document.createElement('button');
          btnCancelar.type = 'button';
          btnCancelar.className = 'boton boton-peligro';
          btnCancelar.style.padding = '0.45rem 0.85rem';
          btnCancelar.textContent = 'Cancelar cita';
          btnCancelar.addEventListener('click', () => actualizarEstadoCita(cita.id, 'cancelada_peluquero', false));

          barraAcciones.append(btnCompletar, btnNoAsistio, btnCancelar);
          tarjeta.appendChild(barraAcciones);
        }

        contenedorCitas.appendChild(tarjeta);
      });
    } catch (error) {
      mostrarMensaje(contenedorAlerta, error.message);
    }
  }

  async function actualizarEstadoCita(citaId, nuevoEstado, pedirObservacion) {
    ocultarMensaje(contenedorAlerta);
    let observacion = '';

    if (pedirObservacion) {
      const entrada = window.prompt(
        'Opcional: ingresa una nota técnica sobre la atención (ej. cuchilla usada, comportamiento o recomendación):',
        ''
      );
      if (entrada === null) return; // Usuario cancelo el cuadro de dialogo
      observacion = entrada;
    } else {
      const confirma = window.confirm('¿Confirmas el cambio de estado de esta cita?');
      if (!confirma) return;
    }

    try {
      const respuesta = await peticionApi('/api/peluquero/agenda', {
        metodo: 'PATCH',
        cuerpo: {
          cita_id: citaId,
          estado: nuevoEstado,
          observacion_post_servicio: observacion
        }
      });

      mostrarMensaje(contenedorAlerta, respuesta.mensaje, 'exito');
      await cargarAgendaDelDia(inputFiltroFecha.value);
    } catch (error) {
      mostrarMensaje(contenedorAlerta, error.message);
    }
  }

  // 3. Guardar jornada laboral y calibracion
  const formHorarios = document.getElementById('form-horarios-peluquero');
  if (formHorarios) {
    formHorarios.addEventListener('submit', async (evento) => {
      evento.preventDefault();
      ocultarMensaje(contenedorAlerta);

      try {
        const datos = new FormData(formHorarios);
        const respuesta = await peticionApi('/api/peluquero/configuracion', {
          metodo: 'PATCH',
          cuerpo: {
            tipo: 'jornada',
            hora_apertura: datos.get('hora_apertura'),
            hora_cierre: datos.get('hora_cierre'),
            colacion_inicio: datos.get('colacion_inicio') || null,
            colacion_fin: datos.get('colacion_fin') || null,
            anticipacion_min_horas: Number(datos.get('anticipacion_min_horas'))
          }
        });
        mostrarMensaje(contenedorAlerta, respuesta.mensaje, 'exito');
      } catch (error) {
        mostrarMensaje(contenedorAlerta, error.message);
      }
    });
  }

  const formCalibracion = document.getElementById('form-calibracion-peluquero');
  if (formCalibracion) {
    formCalibracion.addEventListener('submit', async (evento) => {
      evento.preventDefault();
      ocultarMensaje(contenedorAlerta);

      try {
        const datos = new FormData(formCalibracion);
        const respuesta = await peticionApi('/api/peluquero/configuracion', {
          metodo: 'PATCH',
          cuerpo: {
            tipo: 'calibracion',
            factor_velocidad: Number(datos.get('factor_velocidad')),
            experiencia_mantos: datos.get('experiencia_mantos')
          }
        });
        mostrarMensaje(contenedorAlerta, respuesta.mensaje, 'exito');
      } catch (error) {
        mostrarMensaje(contenedorAlerta, error.message);
      }
    });
  }

  // 4. Gestion del catalogo de servicios
  const selectTipoCalculo = document.getElementById('serv-tipo-calculo');
  const grupoDuracionFija = document.getElementById('grupo-duracion-fija');
  if (selectTipoCalculo && grupoDuracionFija) {
    selectTipoCalculo.addEventListener('change', () => {
      grupoDuracionFija.style.display = selectTipoCalculo.value === 'false' ? 'block' : 'none';
    });
  }

  async function cargarServiciosPeluquero() {
    if (!contenedorServicios) return;
    try {
      const datos = await peticionApi('/api/peluquero/servicios');
      const servicios = datos.servicios || [];

      contenedorServicios.innerHTML = '';
      if (servicios.length === 0) {
        contenedorServicios.innerHTML = '<article class="tarjeta"><p>Aún no has creado servicios.</p></article>';
        return;
      }

      servicios.forEach((srv) => {
        const tarjeta = document.createElement('article');
        tarjeta.className = 'tarjeta';
        tarjeta.style.display = 'flex';
        tarjeta.style.justifyContent = 'space-between';
        tarjeta.style.alignItems = 'center';
        tarjeta.style.flexWrap = 'wrap';
        tarjeta.style.gap = '1rem';

        const info = document.createElement('div');
        const modoTexto = srv.usa_matriz_completa
          ? 'Calculadora completa (Tamaño × Manto)'
          : `Duración fija: ${srv.duracion_fija_min} min`;
        info.innerHTML = `
          <h4 style="font-size: 1.05rem;">${srv.nombre} ${srv.activo ? '' : '(Inactivo)'}</h4>
          <p class="subtexto-panel">${srv.descripcion}</p>
          <p class="subtexto-panel" style="margin-top: 0.25rem;"><strong>${formatearPesos(srv.precio_referencial_base)}</strong> · ${modoTexto}</p>
        `;

        const btnEstado = document.createElement('button');
        btnEstado.type = 'button';
        btnEstado.className = srv.activo ? 'boton boton-peligro' : 'boton boton-primario';
        btnEstado.style.padding = '0.45rem 0.85rem';
        btnEstado.textContent = srv.activo ? 'Desactivar' : 'Activar';
        btnEstado.addEventListener('click', async () => {
          try {
            const res = await peticionApi('/api/peluquero/servicios', {
              metodo: 'PATCH',
              cuerpo: { servicio_id: srv.id, activo: !srv.activo }
            });
            mostrarMensaje(contenedorAlerta, res.mensaje, 'exito');
            await cargarServiciosPeluquero();
          } catch (error) {
            mostrarMensaje(contenedorAlerta, error.message);
          }
        });

        tarjeta.append(info, btnEstado);
        contenedorServicios.appendChild(tarjeta);
      });
    } catch (error) {
      mostrarMensaje(contenedorAlerta, error.message);
    }
  }

  const formNuevoServicio = document.getElementById('form-nuevo-servicio');
  if (formNuevoServicio) {
    formNuevoServicio.addEventListener('submit', async (evento) => {
      evento.preventDefault();
      ocultarMensaje(contenedorAlerta);

      try {
        const datos = new FormData(formNuevoServicio);
        const usaMatriz = datos.get('usa_matriz_completa') === 'true';

        const respuesta = await peticionApi('/api/peluquero/servicios', {
          metodo: 'POST',
          cuerpo: {
            nombre: datos.get('nombre'),
            descripcion: datos.get('descripcion'),
            precio_referencial_base: Number(datos.get('precio_referencial_base')),
            usa_matriz_completa: usaMatriz,
            duracion_fija_min: usaMatriz ? null : Number(datos.get('duracion_fija_min'))
          }
        });

        formNuevoServicio.reset();
        if (grupoDuracionFija) grupoDuracionFija.style.display = 'none';
        mostrarMensaje(contenedorAlerta, respuesta.mensaje, 'exito');
        await cargarServiciosPeluquero();
      } catch (error) {
        mostrarMensaje(contenedorAlerta, error.message);
      }
    });
  }

  await cargarServiciosPeluquero();

  // Cerrar sesion
  if (btnCerrarSesion) {
    btnCerrarSesion.addEventListener('click', async () => {
      await peticionApi('/api/auth/logout', { metodo: 'POST' }).catch(() => {});
      window.location.href = '/acceso.html';
    });
  }
});