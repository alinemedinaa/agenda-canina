import {
  peticionApi,
  mostrarMensaje,
  ocultarMensaje,
  formatearPesos,
  obtenerFechaHoyLocal
} from './utilidades.js';

document.addEventListener('DOMContentLoaded', async () => {
  const params = new URLSearchParams(window.location.search);
  const slug = (params.get('slug') || 'demo-peluqueria').trim().toLowerCase();
  const servicioPreseleccionado = params.get('servicio') || '';

  const contenedorAlerta = document.getElementById('mensaje-agendar');
  const enlaceVolverLocal = document.getElementById('enlace-volver-local');
  const selectServicio = document.getElementById('select-servicio');
  const elDescripcionServicio = document.getElementById('descripcion-servicio-activa');

  const selectRaza = document.getElementById('mascota-raza-select');
  const grupoRazaLibre = document.getElementById('grupo-raza-libre');
  const inputRazaTexto = document.getElementById('mascota-raza-texto');
  const selectTamano = document.getElementById('mascota-tamano');
  const selectManto = document.getElementById('mascota-manto');
  const selectEstadoManto = document.getElementById('mascota-nudos');
  const selectComportamiento = document.getElementById('mascota-comportamiento');

  const inputFecha = document.getElementById('fecha-cita');
  const contenedorHorarios = document.getElementById('contenedor-horarios');
  const inputHoraSeleccionada = document.getElementById('hora-inicio-seleccionada');

  const elDuracionEstimada = document.getElementById('resumen-duracion');
  const elPrecioReferencial = document.getElementById('resumen-precio');
  const elHorarioResumen = document.getElementById('resumen-horario');

  const bloqueMascotasGuardadas = document.getElementById('bloque-mascotas-guardadas');
  const selectMascotaGuardada = document.getElementById('select-mascota-guardada');

  let catalogoRazas = [];
  let mascotasTutor = [];
  let serviciosLocal = [];
  let duracionActualMin = 60;

  if (enlaceVolverLocal) {
    enlaceVolverLocal.href = `/${encodeURIComponent(slug)}`;
  }

  if (inputFecha) {
    inputFecha.min = obtenerFechaHoyLocal();
  }

  function actualizarDescripcionServicio() {
    if (!elDescripcionServicio || !selectServicio) return;
    const srv = serviciosLocal.find((s) => s.id === selectServicio.value);
    elDescripcionServicio.textContent = srv ? srv.descripcion : '';
  }

  async function actualizarCalculoYDisponibilidad() {
    const servicioId = selectServicio?.value || '';
    if (!servicioId) return;

    const query = new URLSearchParams({
      accion: 'disponibilidad',
      slug,
      servicio_id: servicioId,
      tamano: selectTamano?.value || 'mediano',
      tipo_manto: selectManto?.value || 'corto',
      estado_manto: selectEstadoManto?.value || 'sin_motas',
      comportamiento: selectComportamiento?.value || 'tranquilo',
      fecha: inputFecha?.value || ''
    });

    try {
      const datos = await peticionApi(`/api/publico?${query.toString()}`);
      duracionActualMin = datos.duracionEstimadaMin;

      if (elDuracionEstimada) {
        elDuracionEstimada.textContent = `${duracionActualMin} min`;
      }
      if (elPrecioReferencial) {
        elPrecioReferencial.textContent = formatearPesos(datos.precioReferencial);
      }

      if (inputFecha?.value && contenedorHorarios) {
        renderizarBloquesHorarios(datos.bloquesDisponibles || [], datos.mensajeDia);
      }
    } catch (error) {
      mostrarMensaje(contenedorAlerta, error.message);
    }
  }

  function renderizarBloquesHorarios(bloques, mensajeDia) {
    contenedorHorarios.innerHTML = '';
    inputHoraSeleccionada.value = '';
    actualizarTextoResumenHorario();

    if (bloques.length === 0) {
      const aviso = document.createElement('p');
      aviso.className = 'ayuda-campo';
      aviso.textContent = mensajeDia || 'No quedan bloques disponibles con esta duración para la fecha elegida. Prueba otro día.';
      contenedorHorarios.appendChild(aviso);
      return;
    }

    bloques.forEach((hora) => {
      const boton = document.createElement('button');
      boton.type = 'button';
      boton.className = 'opcion-hora boton-bloque-hora';
      boton.textContent = hora;

      boton.addEventListener('click', () => {
        contenedorHorarios.querySelectorAll('button').forEach((b) => b.classList.remove('seleccionada', 'seleccionado'));
        boton.classList.add('seleccionada', 'seleccionado');
        inputHoraSeleccionada.value = hora;
        actualizarTextoResumenHorario();
      });

      contenedorHorarios.appendChild(boton);
    });
  }

  function actualizarTextoResumenHorario() {
    if (!elHorarioResumen) return;
    const fechaVal = inputFecha?.value;
    const horaVal = inputHoraSeleccionada?.value;
    if (fechaVal && horaVal) {
      elHorarioResumen.textContent = `${fechaVal} · ${horaVal} hrs`;
    } else if (fechaVal) {
      elHorarioResumen.textContent = `${fechaVal} (elige hora)`;
    } else {
      elHorarioResumen.textContent = 'Por definir';
    }
  }

  try {
    const [datosLocal, datosCatalogos, datosSesion] = await Promise.all([
      peticionApi(`/api/publico?accion=local&slug=${encodeURIComponent(slug)}`),
      peticionApi('/api/publico?accion=catalogos'),
      peticionApi('/api/auth?accion=sesion').catch(() => ({ autenticado: false }))
    ]);

    document.title = `Agendar en ${datosLocal.local.nombre_local} | Agenda Canina`;

    serviciosLocal = datosLocal.servicios || [];
    if (selectServicio) {
      selectServicio.innerHTML = '';
      serviciosLocal.forEach((srv) => {
        const opt = document.createElement('option');
        opt.value = srv.id;
        opt.textContent = `${srv.nombre} (${formatearPesos(srv.precio_referencial_base)})`;
        if (srv.id === servicioPreseleccionado) opt.selected = true;
        selectServicio.appendChild(opt);
      });
      actualizarDescripcionServicio();
    }

    catalogoRazas = datosCatalogos.razas || [];
    if (selectRaza) {
      selectRaza.innerHTML = '<option value="">Selecciona una raza...</option>';
      catalogoRazas.forEach((raza) => {
        const opt = document.createElement('option');
        opt.value = raza.id;
        opt.textContent = raza.nombre;
        selectRaza.appendChild(opt);
      });
      const optOtra = document.createElement('option');
      optOtra.value = 'otra';
      optOtra.textContent = 'Mestizo / Otra raza';
      selectRaza.appendChild(optOtra);
    }

    if (datosSesion.autenticado && datosSesion.usuario?.rol === 'tutor') {
      const inputNombreTutor = document.getElementById('tutor-nombre');
      const inputEmailTutor = document.getElementById('tutor-email');
      if (inputNombreTutor && !inputNombreTutor.value) {
        inputNombreTutor.value = datosSesion.usuario.nombre || '';
      }
      if (inputEmailTutor && !inputEmailTutor.value) {
        inputEmailTutor.value = datosSesion.usuario.email || '';
      }

      const resMascotas = await peticionApi('/api/tutor?accion=mascotas').catch(() => ({ mascotas: [] }));
      mascotasTutor = resMascotas.mascotas || [];

      if (mascotasTutor.length > 0 && bloqueMascotasGuardadas && selectMascotaGuardada) {
        bloqueMascotasGuardadas.classList.remove('panel-oculto');
        mascotasTutor.forEach((m) => {
          const opt = document.createElement('option');
          opt.value = m.id;
          opt.textContent = `${m.nombre} (${m.raza})`;
          selectMascotaGuardada.appendChild(opt);
        });
      }
    }

    await actualizarCalculoYDisponibilidad();
  } catch (error) {
    mostrarMensaje(contenedorAlerta, error.message);
  }

  if (selectMascotaGuardada) {
    selectMascotaGuardada.addEventListener('change', () => {
      const mascota = mascotasTutor.find((m) => m.id === selectMascotaGuardada.value);
      if (!mascota) return;

      document.getElementById('mascota-nombre').value = mascota.nombre;
      selectTamano.value = mascota.tamano;
      selectManto.value = mascota.tipo_manto;
      selectComportamiento.value = mascota.comportamiento_habitual;

      if (mascota.raza_id) {
        selectRaza.value = String(mascota.raza_id);
        grupoRazaLibre.classList.add('panel-oculto');
      } else {
        selectRaza.value = 'otra';
        grupoRazaLibre.classList.remove('panel-oculto');
        inputRazaTexto.value = mascota.raza;
      }

      actualizarCalculoYDisponibilidad();
    });
  }

  if (selectRaza) {
    selectRaza.addEventListener('change', () => {
      if (selectRaza.value === 'otra') {
        grupoRazaLibre.classList.remove('panel-oculto');
        inputRazaTexto.required = true;
      } else {
        grupoRazaLibre.classList.add('panel-oculto');
        inputRazaTexto.required = false;
        const razaObj = catalogoRazas.find((r) => String(r.id) === selectRaza.value);
        if (razaObj) {
          selectTamano.value = razaObj.tamano_sugerido;
          selectManto.value = razaObj.manto_sugerido;
        }
      }
      actualizarCalculoYDisponibilidad();
    });
  }

  if (selectServicio) {
    selectServicio.addEventListener('change', () => {
      actualizarDescripcionServicio();
      actualizarCalculoYDisponibilidad();
    });
  }

  [selectTamano, selectManto, selectEstadoManto, selectComportamiento, inputFecha].forEach((el) => {
    if (el) {
      el.addEventListener('change', () => {
        actualizarTextoResumenHorario();
        actualizarCalculoYDisponibilidad();
      });
    }
  });

  const formAgendar = document.getElementById('form-agendar');
  if (formAgendar) {
    formAgendar.addEventListener('submit', async (evento) => {
      evento.preventDefault();
      ocultarMensaje(contenedorAlerta);

      if (!inputHoraSeleccionada.value) {
        mostrarMensaje(contenedorAlerta, 'Por favor selecciona una fecha y un bloque horario disponible antes de confirmar.');
        return;
      }

      const botonConfirmar = formAgendar.querySelector('button[type="submit"]');
      botonConfirmar.disabled = true;

      try {
        const respuesta = await peticionApi('/api/citas?accion=crear', {
          metodo: 'POST',
          cuerpo: {
            slug,
            servicio_id: selectServicio.value,
            mascota_id: selectMascotaGuardada?.value || null,
            mascota_nombre: document.getElementById('mascota-nombre').value,
            raza_id: selectRaza.value,
            mascota_raza: inputRazaTexto?.value || '',
            tamano: selectTamano.value,
            tipo_manto: selectManto.value,
            estado_manto: selectEstadoManto.value,
            comportamiento: selectComportamiento.value,
            fecha: inputFecha.value,
            hora_inicio: inputHoraSeleccionada.value,
            tutor_nombre: document.getElementById('tutor-nombre').value,
            tutor_apellido: document.getElementById('tutor-apellido').value,
            tutor_email: document.getElementById('tutor-email').value,
            tutor_telefono: document.getElementById('tutor-telefono').value,
            notas_tutor: document.getElementById('notas-tutor')?.value || ''
          }
        });

        window.location.href = `/cita.html?codigo=${encodeURIComponent(respuesta.codigoReserva)}&email=${encodeURIComponent(respuesta.email)}&nueva=1`;
      } catch (error) {
        mostrarMensaje(contenedorAlerta, error.message);
        botonConfirmar.disabled = false;
      }
    });
  }
});