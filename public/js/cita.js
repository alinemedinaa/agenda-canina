import {
  peticionApi,
  mostrarMensaje,
  ocultarMensaje,
  formatearPesos,
  formatearFechaHoraChile
} from './utilidades.js';

const NOMBRES_ESTADO = {
  confirmada: 'Confirmada',
  completada: 'Atención completada',
  no_asistio: 'No asistió',
  cancelada_tutor: 'Cancelada por el tutor',
  cancelada_peluquero: 'Cancelada por el local'
};

document.addEventListener('DOMContentLoaded', () => {
  const contenedorAlerta = document.getElementById('mensaje-cita');
  const formBuscar = document.getElementById('form-buscar-cita');
  const inputCodigo = document.getElementById('codigo-busqueda');
  const inputEmail = document.getElementById('email-busqueda');

  const seccionDetalle = document.getElementById('seccion-detalle-cita');
  const btnCopiarCodigo = document.getElementById('btn-copiar-codigo');
  const btnCancelarCita = document.getElementById('btn-cancelar-cita');

  let citaActual = null;

  async function cargarDetalleCita(codigo, email, esRecienCreada = false) {
    ocultarMensaje(contenedorAlerta);

    try {
      const query = new URLSearchParams({ accion: 'gestionar-cita', codigo, email });
      const datos = await peticionApi(`/api/publico?${query.toString()}`);
      citaActual = datos.cita;

      const { fechaTexto, horaTexto: horaIni } = formatearFechaHoraChile(citaActual.fecha_hora_inicio);
      const { horaTexto: horaFin } = formatearFechaHoraChile(citaActual.fecha_hora_fin);

      document.getElementById('comprobante-codigo').textContent = citaActual.codigo_reserva;
      document.getElementById('detalle-estado').textContent = NOMBRES_ESTADO[citaActual.estado] || citaActual.estado;
      document.getElementById('detalle-local').textContent = citaActual.nombre_local;
      document.getElementById('detalle-direccion').textContent = `${citaActual.direccion}, ${citaActual.comuna_nombre}`;
      document.getElementById('detalle-servicio').textContent = citaActual.servicio_nombre;
      document.getElementById('detalle-mascota').textContent = `${citaActual.mascota_nombre} (${citaActual.mascota_raza})`;
      document.getElementById('detalle-fecha').textContent = fechaTexto;
      document.getElementById('detalle-horario').textContent = `${horaIni} a ${horaFin} hrs (${citaActual.duracion_estimada_min} min aprox.)`;
      document.getElementById('detalle-precio').textContent = `${formatearPesos(citaActual.precio_referencial)} (pago presencial en el local)`;

      if (btnCancelarCita) {
        btnCancelarCita.style.display = citaActual.estado === 'confirmada' ? 'inline-block' : 'none';
      }

      if (seccionDetalle) {
        seccionDetalle.classList.remove('panel-oculto');
      }

      if (esRecienCreada) {
        mostrarMensaje(
          contenedorAlerta,
          `¡Reserva confirmada! Guarda tu código ${citaActual.codigo_reserva} para consultar o cancelar tu hora cuando lo necesites.`,
          'exito'
        );
      }
    } catch (error) {
      if (seccionDetalle) {
        seccionDetalle.classList.add('panel-oculto');
      }
      mostrarMensaje(contenedorAlerta, error.message);
    }
  }

  if (btnCopiarCodigo) {
    btnCopiarCodigo.addEventListener('click', async () => {
      if (!citaActual) return;
      try {
        await navigator.clipboard.writeText(citaActual.codigo_reserva);
        btnCopiarCodigo.textContent = '¡Copiado!';
        setTimeout(() => {
          btnCopiarCodigo.textContent = 'Copiar código';
        }, 2000);
      } catch {
        mostrarMensaje(contenedorAlerta, `Tu código es: ${citaActual.codigo_reserva}`, 'exito');
      }
    });
  }

  const params = new URLSearchParams(window.location.search);
  const codigoUrl = params.get('codigo');
  const emailUrl = params.get('email');
  const esNueva = params.get('nueva') === '1';

  if (codigoUrl && emailUrl) {
    inputCodigo.value = codigoUrl;
    inputEmail.value = emailUrl;
    cargarDetalleCita(codigoUrl, emailUrl, esNueva);
  }

  if (formBuscar) {
    formBuscar.addEventListener('submit', (evento) => {
      evento.preventDefault();
      cargarDetalleCita(inputCodigo.value, inputEmail.value, false);
    });
  }

  if (btnCancelarCita) {
    btnCancelarCita.addEventListener('click', async () => {
      if (!citaActual) return;

      const confirmar = window.confirm(
        `¿Seguro que deseas cancelar la hora de ${citaActual.mascota_nombre} (${citaActual.codigo_reserva})?`
      );
      if (!confirmar) return;

      btnCancelarCita.disabled = true;

      try {
        const respuesta = await peticionApi('/api/publico', {
          metodo: 'POST',
          cuerpo: {
            codigo: citaActual.codigo_reserva,
            email: inputEmail.value
          }
        });

        await cargarDetalleCita(citaActual.codigo_reserva, inputEmail.value, false);
        mostrarMensaje(contenedorAlerta, respuesta.mensaje, 'exito');
      } catch (error) {
        mostrarMensaje(contenedorAlerta, error.message);
      } finally {
        btnCancelarCita.disabled = false;
      }
    });
  }
});