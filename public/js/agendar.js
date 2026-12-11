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
  const elNombreLocal = document.getElementById('agendar-nombre-local');
  const selectServicio = document.getElementById('select-servicio');
  const selectRaza = document.getElementById('mascota-raza-select');
  const grupoRazaTexto = document.getElementById('grupo-raza-texto');
  const inputRazaTexto = document.getElementById('mascota-raza-texto');
  const selectTamano = document.getElementById('mascota-tamano');
  const selectManto = document.getElementById('mascota-manto');
  const selectEstadoManto = document.getElementById('mascota-estado-manto');
  const selectComportamiento = document.getElementById('mascota-comportamiento');

  const inputFecha = document.getElementById('fecha-cita');
  const contenedorBloques = document.getElementById('contenedor-bloques-horarios');
  const inputHoraSeleccionada = document.getElementById('hora-inicio-seleccionada');

  const elDuracionEstimada = document.getElementById('resumen-duracion');
  const elPrecioReferencial = document.getElementById('resumen-precio');
  const elHorarioResumen = document.getElementById('resumen-fecha-hora');

  const bloqueMascotasGuardadas = document.getElementById('bloque-mascotas-guardadas');
  const selectMascotaGuardada = document.getElementById('select-mascota-guardada');

  let catalogoRazas = [];
  let mascotasTutor = [];
  let serviciosLocal = [];
  let duracionActualMin = 60;

  if (inputFecha) {
    inputFecha.min = obtenerFechaHoyLocal();
  }

  /**
   * Consulta al servidor la duracion estimada y los bloques libres para la configuracion actual.
   */
  async function actualizarCalculoYDisponibilidad() {
    const servicioId = selectServicio?.value || '';
    if (!servicioId) return;

    const query = new URLSearchParams({
      slug,
      servicio_id: servicioId,
      tamano: selectTamano?.value || 'mediano',
      tipo_manto: selectManto?.value || 'corto',
      estado_manto: selectEstadoManto?.value || 'sin_motas',
      comportamiento: selectComportamiento?.value || 'tranquilo',
      fecha: inputFecha?.value || ''
    });

    try {
      const datos = await peticionApi(`/api/publico/disponibilidad?${query.toString()}`);
      duracionActualMin = datos.duracionEstimadaMin;

      if (elDuracionEstimada) {
        elDuracionEstimada.textContent = `${duracionActualMin} minutos`;
      }
      if (elPrecioReferencial) {
        elPrecioReferencial.textContent = formatearPesos(datos.precioReferencial);
      }

      if (inputFecha?.value && contenedorBloques) {
        renderizarBloquesHorarios(datos.bloquesDisponibles || [], datos.mensajeDia);
      }
    } catch (error) {
      mostrarMensaje(contenedorAlerta, error.message);
    }
  }

  /**
   * Dibuja los botones de bloques horarios libres para la fecha elegida.
   *
   * @param {string[]} bloques - Lista de horas HH:MM disponibles.
   * @param {string} [mensajeDia] - Aviso opcional si el local esta cerrado ese dia.
   */
  function renderizarBloquesHorarios(bloques, mensajeDia) {
    contenedorBloques.innerHTML = '';
    inputHoraSeleccionada.value = '';
    actualizarTextoResumenHorario();

    if (bloques.length === 0) {
      const aviso = document.createElement('p');
      aviso.className = 'texto-ayuda';
      aviso.textContent = mensajeDia || 'No quedan bloques disponibles con esta duración para la fecha elegida. Prueba otro día.';
      contenedorBloques.appendChild(aviso);
      return;
    }

    bloques.forEach((hora) => {
      const boton = document.createElement('button');
      boton.type = 'button';
      boton.className = 'boton-bloque-hora';
      boton.textContent = hora;

      boton.addEventListener('click', () => {
        contenedorBloques.querySelectorAll('.boton-bloque-hora').forEach((b) => b.classList.remove('seleccionado'));
        boton.classList.add('seleccionado');
        inputHoraSeleccionada.value = hora;
        actualizarTextoResumenHorario();
      });

      contenedorBloques.appendChild(boton);
    });
  }

  function actualizarTextoResumenHorario() {
    if (!elHorarioResumen) return;
    const fechaVal = inputFecha?.value;
    const horaVal = inputHoraSeleccionada?.value;
    if (fechaVal && horaVal) {
      elHorarioResumen.textContent = `${fechaVal} a las ${horaVal} hrs`;
    } else if (fechaVal) {
      elHorarioResumen.textContent = `${fechaVal} (selecciona una hora)`;
    } else {
      elHorarioResumen.textContent = 'Por definir';
    }
  }

  // Carga inicial paralela: datos del local, catalogos y sesion activa
  try {
    const [datosLocal, datosCatalogos, datosSesion] = await Promise.all([
      peticionApi(`/api/publico/local?slug=${encodeURIComponent(slug)}`),
      peticionApi('/api/publico/catalogos'),
      peticionApi('/api/auth/sesion').catch(() => ({ autenticado: false }))
    ]);

    if (elNombreLocal) {
      elNombreLocal.textContent = `Agendar hora en ${datosLocal.local.nombre_local}`;
    }

    // Poblar selector de servicios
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
    }

    // Poblar selector de razas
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

    // Si hay un tutor autenticado, precargar sus datos y sus mascotas guardadas
    if (datosSesion.autenticado && datosSesion.usuario?.rol === 'tutor') {
      const inputNombreTutor = document.getElementById('tutor-nombre');
      const inputEmailTutor = document.getElementById('tutor-email');
      if (inputNombreTutor && !inputNombreTutor.value) {
        inputNombreTutor.value = datosSesion.usuario.nombre || '';
      }
      if (inputEmailTutor && !inputEmailTutor.value) {
        inputEmailTutor.value = datosSesion.usuario.email || '';
      }

      const resMascotas = await peticionApi('/api/tutor/mascotas').catch(() => ({ mascotas: [] }));
      mascotasTutor = resMascotas.mascotas || [];

      if (mascotasTutor.length > 0 && bloqueMascotasGuardadas && selectMascotaGuardada) {
        bloqueMascotasGuardadas.style.display = 'block';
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

  // Autocompletar campos si el tutor elige una de sus mascotas guardadas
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
        grupoRazaTexto.style.display = 'none';
      } else {
        selectRaza.value = 'otra';
        grupoRazaTexto.style.display = 'block';
        inputRazaTexto.value = mascota.raza;
      }

      actualizarCalculoYDisponibilidad();
    });
  }

  // Sugerir tamano y manto al cambiar la raza seleccionada
  if (selectRaza) {
    selectRaza.addEventListener('change', () => {
      if (selectRaza.value === 'otra') {
        grupoRazaTexto.style.display = 'block';
        inputRazaTexto.required = true;
      } else {
        grupoRazaTexto.style.display = 'none';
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

  // Recalcular ante cambios en servicio, caracteristicas o fecha
  [selectServicio, selectTamano, selectManto, selectEstadoManto, selectComportamiento, inputFecha].forEach((el) => {
    if (el) {
      el.addEventListener('change', () => {
        actualizarTextoResumenHorario();
        actualizarCalculoYDisponibilidad();
      });
    }
  });

  // Confirmar reserva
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
        const respuesta = await peticionApi('/api/citas/crear', {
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
