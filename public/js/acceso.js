import { peticionApi, mostrarMensaje, ocultarMensaje } from './utilidades.js';

document.addEventListener('DOMContentLoaded', () => {
  const contenedorAlerta = document.getElementById('mensaje-general');
  const botonesTab = document.querySelectorAll('.boton-pestana');
  const paneles = ['panel-login', 'panel-registro-peluquero', 'panel-registro-tutor'];

  const selectRegion = document.getElementById('pel-region');
  const selectComuna = document.getElementById('pel-comuna');
  const inputNombreLocal = document.getElementById('pel-local');
  const inputSlug = document.getElementById('pel-slug');

  let catalogoComunas = [];
  let slugEditadoManualmente = false;

  function activarPestana(idPanelDestino) {
    ocultarMensaje(contenedorAlerta);

    botonesTab.forEach((boton) => {
      const esActivo = boton.dataset.objetivo === idPanelDestino;
      boton.classList.toggle('activo', esActivo);
      boton.setAttribute('aria-selected', String(esActivo));
    });

    paneles.forEach((idPanel) => {
      const seccion = document.getElementById(idPanel);
      if (seccion) {
        seccion.classList.toggle('panel-oculto', idPanel !== idPanelDestino);
      }
    });
  }

  botonesTab.forEach((boton) => {
    boton.addEventListener('click', () => activarPestana(boton.dataset.objetivo));
  });

  const paramsUrl = new URLSearchParams(window.location.search);
  const modoInicial = paramsUrl.get('modo');
  if (modoInicial === 'registro-peluquero') {
    activarPestana('panel-registro-peluquero');
  } else if (modoInicial === 'registro-tutor') {
    activarPestana('panel-registro-tutor');
  }

  async function cargarRegionesYComunas() {
    try {
      const datos = await peticionApi('/api/publico?accion=catalogos');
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

  // 1. Login
  const formLogin = document.getElementById('form-login');
  if (formLogin) {
    formLogin.addEventListener('submit', async (evento) => {
      evento.preventDefault();
      ocultarMensaje(contenedorAlerta);

      const botonEnviar = formLogin.querySelector('button[type="submit"]');
      botonEnviar.disabled = true;

      try {
        const datosFormulario = new FormData(formLogin);
        const respuesta = await peticionApi('/api/auth?accion=login', {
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

  // 2. Registro Peluquero
  const formRegistroPeluquero = document.getElementById('form-registro-peluquero');
  if (formRegistroPeluquero) {
    formRegistroPeluquero.addEventListener('submit', async (evento) => {
      evento.preventDefault();
      ocultarMensaje(contenedorAlerta);

      const botonEnviar = formRegistroPeluquero.querySelector('button[type="submit"]');
      botonEnviar.disabled = true;

      try {
        const datos = new FormData(formRegistroPeluquero);
        const respuesta = await peticionApi('/api/auth?accion=registro-peluquero', {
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

  // 3. Registro Tutor
  const formRegistroTutor = document.getElementById('form-registro-tutor');
  if (formRegistroTutor) {
    formRegistroTutor.addEventListener('submit', async (evento) => {
      evento.preventDefault();
      ocultarMensaje(contenedorAlerta);

      const botonEnviar = formRegistroTutor.querySelector('button[type="submit"]');
      botonEnviar.disabled = true;

      try {
        const datos = new FormData(formRegistroTutor);
        const respuesta = await peticionApi('/api/auth?accion=registro-tutor', {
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