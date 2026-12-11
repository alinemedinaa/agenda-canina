import {
  peticionApi,
  mostrarMensaje,
  ocultarMensaje,
  formatearPesos,
  formatearFechaHoraChile,
  ETIQUETAS_MASCOTA
} from './utilidades.js';

const ESTADOS_CITA_TUTOR = {
  confirmada: { texto: 'Confirmada', clase: 'estado-confirmada' },
  completada: { texto: 'Atención completada', clase: 'estado-completada' },
  no_asistio: { texto: 'No asistió', clase: 'estado-cancelada' },
  cancelada_tutor: { texto: 'Cancelada por ti', clase: 'estado-cancelada' },
  cancelada_peluquero: { texto: 'Cancelada por el local', clase: 'estado-cancelada' }
};

document.addEventListener('DOMContentLoaded', async () => {
  const contenedorAlerta = document.getElementById('mensaje-panel-tutor');
  const tituloBienvenida = document.getElementById('titulo-bienvenida-tutor');
  const btnCerrarSesion = document.getElementById('btn-cerrar-sesion-tutor');

  const contenedorCitas = document.getElementById('contenedor-citas-tutor');
  const contenedorMascotas = document.getElementById('contenedor-mascotas-tutor');

  const selectRaza = document.getElementById('tut-mascota-raza-select');
  const grupoRazaLibre = document.getElementById('grupo-tut-raza-libre');
  const inputRazaLibre = document.getElementById('tut-mascota-raza-texto');
  const selectTamano = document.getElementById('tut-mascota-tamano');
  const selectManto = document.getElementById('tut-mascota-manto');

  let catalogoRazas = [];

  // Navegacion por pestanas
  const botonesTab = document.querySelectorAll('.tab-panel');
  const secciones = ['sec-tutor-citas', 'sec-tutor-mascotas'];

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

  // Verificar sesion de tutor
  try {
    const sesion = await peticionApi('/api/auth/sesion');
    if (!sesion.autenticado || sesion.usuario?.rol !== 'tutor') {
      window.location.href = '/acceso.html';
      return;
    }

    if (tituloBienvenida) {
      tituloBienvenida.textContent = `Hola, ${sesion.usuario.nombre}`;
    }
  } catch {
    window.location.href = '/acceso.html';
    return;
  }

  // Cargar catalogo de razas para el formulario de nueva mascota
  async function cargarCatalogoRazas() {
    try {
      const datos = await peticionApi('/api/publico/catalogos');
      catalogoRazas = datos.razas || [];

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
    } catch (error) {
      mostrarMensaje(contenedorAlerta, error.message);
    }
  }

  if (selectRaza) {
    selectRaza.addEventListener('change', () => {
      if (selectRaza.value === 'otra') {
        grupoRazaLibre.style.display = 'block';
        inputRazaLibre.required = true;
      } else {
        grupoRazaLibre.style.display = 'none';
        inputRazaLibre.required = false;
        const razaObj = catalogoRazas.find((r) => String(r.id) === selectRaza.value);
        if (razaObj) {
          selectTamano.value = razaObj.tamano_sugerido;
          selectManto.value = razaObj.manto_sugerido;
        }
      }
    });
  }

  // 1. Cargar citas del tutor
  async function cargarCitasTutor() {
    contenedorCitas.innerHTML = '<article class="tarjeta"><p>Cargando tus citas...</p></article>';

    try {
      const datos = await peticionApi('/api/tutor/citas');
      const citas = datos.citas || [];

      if (citas.length === 0) {
        contenedorCitas.innerHTML = '<article class="tarjeta"><p>Aún no tienes reservas asociadas a tu cuenta.</p></article>';
        return;
      }

      contenedorCitas.innerHTML = '';

      citas.forEach((cita) => {
        const { fechaTexto, horaTexto } = formatearFechaHoraChile(cita.fecha_hora_inicio);
        const infoEstado = ESTADOS_CITA_TUTOR[cita.estado] || { texto: cita.estado, clase: 'estado-confirmada' };

        const tarjeta = document.createElement('article');
        tarjeta.className = 'tarjeta tarjeta-cita';

        const encabezado = document.createElement('div');
        encabezado.className = 'cita-encabezado';
        encabezado.innerHTML = `
          <div>
            <span class="horario-bloque">${fechaTexto} · ${horaTexto} hrs</span>
            <span class="subtexto-panel"> (${cita.codigo_reserva})</span>
          </div>
          <span class="insignia-estado ${infoEstado.clase}">${infoEstado.texto}</span>
        `;

        const detalle = document.createElement('div');
        detalle.innerHTML = `
          <p><strong>${cita.mascota_nombre}</strong> (${cita.mascota_raza}) — <strong>${cita.servicio_nombre}</strong></p>
          <p class="subtexto-panel">Local: ${cita.nombre_local} (${cita.direccion}, ${cita.comuna_nombre})</p>
          <p class="subtexto-panel">Duración estimada: ${cita.duracion_estimada_min} min · Valor referencial: ${formatearPesos(cita.precio_referencial)}</p>
        `;

        tarjeta.append(encabezado, detalle);

        if (cita.observacion_post_servicio) {
          const cajaObs = document.createElement('div');
          cajaObs.className = 'caja-nota-cita';
          cajaObs.style.borderLeftColor = 'var(--color-exito)';
          cajaObs.textContent = `Nota del peluquero: ${cita.observacion_post_servicio}`;
          tarjeta.appendChild(cajaObs);
        }

        if (cita.estado === 'confirmada') {
          const acciones = document.createElement('div');
          acciones.className = 'acciones-tarjeta-cita';

          const btnCancelar = document.createElement('button');
          btnCancelar.type = 'button';
          btnCancelar.className = 'boton boton-peligro';
          btnCancelar.style.padding = '0.45rem 0.85rem';
          btnCancelar.textContent = 'Cancelar reserva';
          btnCancelar.addEventListener('click', async () => {
            const ok = window.confirm(`¿Deseas cancelar la cita de ${cita.mascota_nombre} (${cita.codigo_reserva})?`);
            if (!ok) return;

            btnCancelar.disabled = true;
            try {
              const res = await peticionApi('/api/citas/cancelar-tutor', {
                metodo: 'POST',
                cuerpo: { cita_id: cita.id }
              });
              mostrarMensaje(contenedorAlerta, res.mensaje, 'exito');
              await cargarCitasTutor();
            } catch (error) {
              mostrarMensaje(contenedorAlerta, error.message);
              btnCancelar.disabled = false;
            }
          });

          acciones.appendChild(btnCancelar);
          tarjeta.appendChild(acciones);
        }

        contenedorCitas.appendChild(tarjeta);
      });
    } catch (error) {
      mostrarMensaje(contenedorAlerta, error.message);
    }
  }

  // 2. Cargar y registrar mascotas guardadas
  async function cargarMascotasTutor() {
    contenedorMascotas.innerHTML = '<article class="tarjeta"><p>Cargando tus mascotas...</p></article>';

    try {
      const datos = await peticionApi('/api/tutor/mascotas');
      const mascotas = datos.mascotas || [];

      if (mascotas.length === 0) {
        contenedorMascotas.innerHTML = '<article class="tarjeta"><p>Todavía no has guardado ninguna mascota en tu perfil.</p></article>';
        return;
      }

      contenedorMascotas.innerHTML = '';

      mascotas.forEach((m) => {
        const tarjeta = document.createElement('article');
        tarjeta.className = 'tarjeta tarjeta-cita';

        const etiquetas = [
          ETIQUETAS_MASCOTA.tamano[m.tamano] || m.tamano,
          ETIQUETAS_MASCOTA.tipo_manto[m.tipo_manto] || m.tipo_manto,
          ETIQUETAS_MASCOTA.comportamiento[m.comportamiento_habitual] || m.comportamiento_habitual
        ];

        tarjeta.innerHTML = `
          <div>
            <h4 style="font-size: 1.05rem;">${m.nombre} <span class="subtexto-panel">(${m.raza})</span></h4>
          </div>
          <div class="fila-etiquetas-mascota">
            ${etiquetas.map((et) => `<span class="etiqueta-caracteristica">${et}</span>`).join('')}
          </div>
        `;

        if (m.notas_peluquero) {
          const cajaNota = document.createElement('div');
          cajaNota.className = 'caja-nota-cita';
          cajaNota.textContent = `Última ficha técnica del peluquero: ${m.notas_peluquero}`;
          tarjeta.appendChild(cajaNota);
        }

        contenedorMascotas.appendChild(tarjeta);
      });
    } catch (error) {
      mostrarMensaje(contenedorAlerta, error.message);
    }
  }

  const formNuevaMascota = document.getElementById('form-nueva-mascota');
  if (formNuevaMascota) {
    formNuevaMascota.addEventListener('submit', async (evento) => {
      evento.preventDefault();
      ocultarMensaje(contenedorAlerta);

      try {
        const datos = new FormData(formNuevaMascota);
        const respuesta = await peticionApi('/api/tutor/mascotas', {
          metodo: 'POST',
          cuerpo: {
            nombre: datos.get('nombre'),
            raza_id: datos.get('raza_id'),
            raza: datos.get('raza') || '',
            tamano: datos.get('tamano'),
            tipo_manto: datos.get('tipo_manto'),
            comportamiento_habitual: datos.get('comportamiento_habitual')
          }
        });

        formNuevaMascota.reset();
        if (grupoRazaLibre) grupoRazaLibre.style.display = 'none';
        mostrarMensaje(contenedorAlerta, respuesta.mensaje, 'exito');
        await cargarMascotasTutor();
      } catch (error) {
        mostrarMensaje(contenedorAlerta, error.message);
      }
    });
  }

  await Promise.all([cargarCatalogoRazas(), cargarCitasTutor(), cargarMascotasTutor()]);

  // Cerrar sesion
  if (btnCerrarSesion) {
    btnCerrarSesion.addEventListener('click', async () => {
      await peticionApi('/api/auth/logout', { metodo: 'POST' }).catch(() => {});
      window.location.href = '/acceso.html';
    });
  }
});