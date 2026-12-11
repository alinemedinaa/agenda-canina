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
  const inputCodigo = document.getElementById('buscar-codigo');
  const inputEmail = document.getElementById('buscar-email');

  const tarjetaComprobante = document.getElementById('tarjeta-comprobante-cita');
  const btnCancelarCita = document.getElementById('btn-cancelar-cita-publica');

  let citaActual = null;

  /**
   * Consulta una cita por codigo y correo y muestra su comprobante en pantalla.
   *
   * @param {string} codigo - Codigo identificador (ej. AC-1234A).
   * @param {string} email - Correo electronico registrado en la reserva.
   * @param {boolean} [esRecienCreada=false] - Muestra mensaje de confirmacion inicial si viene de agendar.
   */
  async function cargarDetalleCita(codigo, email, esRecienCreada = false) {
    ocultarMensaje(contenedorAlerta);

    try {
      const query = new URLSearchParams({ codigo, email });
      const datos = await peticionApi(`/api/publico/gestionar-cita?${query.toString()}`);
      citaActual = datos.cita;

      const { fechaTexto, horaTexto } = formatearFechaHoraChile(citaActual.fecha_hora_inicio);

      document.getElementById('comp-codigo').textContent = citaActual.codigo_reserva;
      document.getElementById('comp-estado').textContent = NOMBRES_ESTADO[citaActual.estado] || citaActual.estado;
      document.getElementById('comp-local').textContent = `${citaActual.nombre_local} (${citaActual.direccion}, ${citaActual.comuna_nombre})`;
      document.getElementById('comp-servicio').textContent = citaActual.servicio_nombre;
      document.getElementById('comp-mascota').textContent = `${citaActual.mascota_nombre} (${citaActual.mascota_raza})`;
      document.getElementById('comp-fecha-hora').textContent = `${fechaTexto} a las ${horaTexto} hrs`;
      document.getElementById('comp-duracion').textContent = `${citaActual.duracion_estimada_min} minutos aprox.`;
      document.getElementById('comp-precio').textContent = `${formatearPesos(citaActual.precio_referencial)} (pago presencial en el local)`;

      if (btnCancelarCita) {
        btnCancelarCita.style.display = citaActual.estado === 'confirmada' ? 'inline-block' : 'none';
      }

      tarjetaComprobante.style.display = 'block';

      if (esRecienCreada) {
        mostrarMensaje(
          contenedorAlerta,
          `¡Reserva confirmada! Guarda tu código ${citaActual.codigo_reserva} para consultar o cancelar tu hora cuando lo necesites.`,
          'exito'
        );
      }
    } catch (error) {
      tarjetaComprobante.style.display = 'none';
      mostrarMensaje(contenedorAlerta, error.message);
    }
  }

  // Si venimos redirigidos desde agendar.html o con parametros en la URL, cargar automaticamente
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
        const respuesta = await peticionApi('/api/publico/gestionar-cita', {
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
