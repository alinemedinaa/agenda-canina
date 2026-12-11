import { peticionApi, mostrarMensaje, ocultarMensaje } from './utilidades.js';

document.addEventListener('DOMContentLoaded', () => {
  const contenedorAlerta = document.getElementById('mensaje-acceso');
  const botonesTab = document.querySelectorAll('.boton-tab');
  const seccionesFormulario = document.querySelectorAll('.panel-formulario');

  const selectRegion = document.getElementById('pel-region');
  const selectComuna = document.getElementById('pel-comuna');
  const inputNombreLocal = document.getElementById('pel-nombre-local');
  const inputSlug = document.getElementById('pel-slug');

  let catalogoComunas = [];
  let slugEditadoManualmente = false;

  /**
   * Cambia la pestana visible entre Iniciar Sesion, Registro Peluquero y Registro Tutor.
   *
   * @param {string} idPanelDestino - ID del formulario a mostrar.
   */
  function activarPestana(idPanelDestino) {
    ocultarMensaje(contenedorAlerta);

    botonesTab.forEach((boton) => {
      const esActivo = boton.dataset.objetivo === idPanelDestino;
      boton.classList.toggle('activo', esActivo);
      boton.setAttribute('aria-selected', String(esActivo));
    });

    seccionesFormulario.forEach((seccion) => {
      seccion.classList.toggle('oculto', seccion.id !== idPanelDestino);
    });
  }

  botonesTab.forEach((boton) => {
    boton.addEventListener('click', () => activarPestana(boton.dataset.objetivo));
  });

  // Permite abrir directamente una pestana si viene por parametro URL (?modo=registro-peluquero)
  const paramsUrl = new URLSearchParams(window.location.search);
  const modoInicial = paramsUrl.get('modo');
  if (modoInicial === 'registro-peluquero') {
    activarPestana('panel-registro-peluquero');
  } else if (modoInicial === 'registro-tutor') {
    activarPestana('panel-registro-tutor');
  }

  /**
   * Carga regiones y comunas desde el backend para el registro de peluqueros.
   */
  async function cargarRegionesYComunas() {
    try {
      const datos = await peticionApi('/api/publico/catalogos');
      catalogoComunas = datos.comunas || [];

      if (selectRegion) {
        selectRegion.innerHTML = '<option value="">Selecciona una región...</option>';
        (datos.regiones || []).forEach((region) => {
          const opcion = document.createElement('option');
          opcion.value = region.id;
          opcion.textContent = region.nombre;
          selectRegion.appendChild(opcion);
        });
      }
    } catch (error) {
      mostrarMensaje(contenedorAlerta, error.message);
    }
  }

  if (selectRegion && selectComuna) {
    selectRegion.addEventListener('change', () => {
      const regionSeleccionada = Number(selectRegion.value);
      selectComuna.innerHTML = '<option value="">Selecciona una comuna...</option>';

      if (!regionSeleccionada) {
        selectComuna.disabled = true;
        return;
      }

      const comunasFiltradas = catalogoComunas.filter((c) => c.region_id === regionSeleccionada);
      comunasFiltradas.forEach((comuna) => {
        const opcion = document.createElement('option');
        opcion.value = comuna.id;
        opcion.textContent = comuna.nombre;
        selectComuna.appendChild(opcion);
      });

      selectComuna.disabled = false;
    });
  }

  // Sugiere automaticamente un enlace limpio a partir del nombre del local
  if (inputNombreLocal && inputSlug) {
    inputSlug.addEventListener('input', () => {
      slugEditadoManualmente = true;
    });

    inputNombreLocal.addEventListener('input', () => {
      if (slugEditadoManualmente) return;
      inputSlug.value = inputNombreLocal.value
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 45);
    });
  }

  // 1. Envio del formulario de Inicio de Sesion
  const formLogin = document.getElementById('form-login');
  if (formLogin) {
    formLogin.addEventListener('submit', async (evento) => {
      evento.preventDefault();
      ocultarMensaje(contenedorAlerta);

      const botonEnviar = formLogin.querySelector('button[type="submit"]');
      botonEnviar.disabled = true;

      try {
        const datosFormulario = new FormData(formLogin);
        const respuesta = await peticionApi('/api/auth/login', {
          metodo: 'POST',
          cuerpo: {
            rol: datosFormulario.get('rol'),
            email: datosFormulario.get('email'),
            password: datosFormulario.get('password')
          }
        });

        window.location.href = respuesta.redirigirA;
      } catch (error) {
        mostrarMensaje(contenedorAlerta, error.message);
        botonEnviar.disabled = false;
      }
    });
  }

  // 2. Envio del formulario de Registro de Peluquero
  const formRegistroPeluquero = document.getElementById('form-registro-peluquero');
  if (formRegistroPeluquero) {
    formRegistroPeluquero.addEventListener('submit', async (evento) => {
      evento.preventDefault();
      ocultarMensaje(contenedorAlerta);

      const botonEnviar = formRegistroPeluquero.querySelector('button[type="submit"]');
      botonEnviar.disabled = true;

      try {
        const datos = new FormData(formRegistroPeluquero);
        const respuesta = await peticionApi('/api/auth/registro-peluquero', {
          metodo: 'POST',
          cuerpo: {
            nombre: datos.get('nombre'),
            apellido: datos.get('apellido'),
            email: datos.get('email'),
            password: datos.get('password'),
            nombre_local: datos.get('nombre_local'),
            slug_url: datos.get('slug_url'),
            comuna_id: Number(datos.get('comuna_id')),
            direccion: datos.get('direccion'),
            telefono: datos.get('telefono'),
            factor_velocidad: Number(datos.get('factor_velocidad')),
            experiencia_mantos: datos.get('experiencia_mantos')
          }
        });

        window.location.href = respuesta.redirigirA;
      } catch (error) {
        mostrarMensaje(contenedorAlerta, error.message);
        botonEnviar.disabled = false;
      }
    });
  }

  // 3. Envio del formulario de Registro de Tutor
  const formRegistroTutor = document.getElementById('form-registro-tutor');
  if (formRegistroTutor) {
    formRegistroTutor.addEventListener('submit', async (evento) => {
      evento.preventDefault();
      ocultarMensaje(contenedorAlerta);

      const botonEnviar = formRegistroTutor.querySelector('button[type="submit"]');
      botonEnviar.disabled = true;

      try {
        const datos = new FormData(formRegistroTutor);
        const respuesta = await peticionApi('/api/auth/registro-tutor', {
          metodo: 'POST',
          cuerpo: {
            nombre: datos.get('nombre'),
            apellido: datos.get('apellido'),
            telefono: datos.get('telefono'),
            email: datos.get('email'),
            password: datos.get('password')
          }
        });

        window.location.href = respuesta.redirigirA;
      } catch (error) {
        mostrarMensaje(contenedorAlerta, error.message);
        botonEnviar.disabled = false;
      }
    });
  }

  cargarRegionesYComunas();
});
