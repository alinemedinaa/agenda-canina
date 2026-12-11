/**
 * Redondea una cantidad de minutos hacia arriba al multiplo de 5 mas cercano,
 * facilitando bloques horarios ordenados en la agenda.
 *
 * @param {number} minutos - Valor exacto calculado.
 * @returns {number} Minutos redondeados en intervalos de 5.
 */
function redondearAIntervaloDeCinco(minutos) {
  return Math.ceil(minutos / 5) * 5;
}

/**
 * Calcula la duracion estimada en minutos de una atencion de peluqueria canina,
 * combinando el tipo de servicio, la matriz [Tamano x Manto], el estado del pelaje,
 * el comportamiento de la mascota y la calibracion personal del peluquero.
 *
 * @param {object} parametros
 * @param {object} parametros.servicio - Registro del servicio elegido.
 * @param {number} parametros.minutosBaseMatriz - Tiempo base en minutos para (tamano, tipo_manto).
 * @param {string} parametros.tipoManto - 'corto' | 'largo_liso' | 'rizado' | 'doble_manto'.
 * @param {string} parametros.estadoManto - 'sin_motas' | 'motas_leves' | 'muy_anudado'.
 * @param {string} parametros.comportamiento - 'tranquilo' | 'nervioso' | 'reactivo'.
 * @param {number} parametros.factorVelocidad - Multiplicador del peluquero (ej. 0.75, 1.00, 1.15).
 * @param {string} parametros.experienciaMantos - 'consolidada' | 'en_desarrollo'.
 * @returns {number} Duracion total estimada en minutos.
 */
export function calcularDuracionEstimada({
  servicio,
  minutosBaseMatriz,
  tipoManto,
  estadoManto,
  comportamiento,
  factorVelocidad = 1.0,
  experienciaMantos = 'consolidada'
}) {
  // Caso A: Servicio rapido con duracion fija en minutos (ej. Corte de unas)
  if (!servicio.usa_matriz_completa) {
    let totalFijo = Number(servicio.duracion_fija_min) || 15;

    if (servicio.aplica_extra_comportamiento) {
      if (comportamiento === 'nervioso') totalFijo += 5;
      if (comportamiento === 'reactivo') totalFijo += 10;
    }

    return redondearAIntervaloDeCinco(totalFijo);
  }

  // Caso B: Servicio completo calculado mediante matriz [Tamano x Manto]
  let minutosAcumulados = Number(minutosBaseMatriz) || 60;

  // 1. Ajuste por estado actual del manto (nudos o pelecha)
  if (estadoManto === 'motas_leves') {
    minutosAcumulados += 15;
  } else if (estadoManto === 'muy_anudado') {
    minutosAcumulados += 35;
  }

  // 2. Ajuste por comportamiento habitual de la mascota
  if (comportamiento === 'nervioso') {
    minutosAcumulados += 15;
  } else if (comportamiento === 'reactivo') {
    minutosAcumulados += 30;
  }

  // 3. Resguardo adicional si el peluquero esta en desarrollo con mantos complejos
  const esMantoComplejo = ['largo_liso', 'rizado', 'doble_manto'].includes(tipoManto);
  if (experienciaMantos === 'en_desarrollo' && esMantoComplejo) {
    minutosAcumulados += estadoManto === 'muy_anudado' ? 30 : 15;
  }

  // 4. Aplicacion del ritmo de trabajo / ayudante del peluquero
  const multiplicador = Number(factorVelocidad) || 1.0;
  const totalCalibrado = minutosAcumulados * multiplicador;

  return Math.max(20, redondearAIntervaloDeCinco(totalCalibrado));
}

/**
 * Convierte una hora en formato "HH:MM" o "HH:MM:SS" a minutos desde las 00:00.
 *
 * @param {string} horaTexto - Hora en formato 24h.
 * @returns {number} Total de minutos transcurridos en el dia.
 */
export function horaAMinutos(horaTexto) {
  const [horas, minutos] = String(horaTexto).split(':').map(Number);
  return horas * 60 + minutos;
}

/**
 * Convierte minutos desde las 00:00 a formato legible "HH:MM".
 *
 * @param {number} totalMinutos - Minutos desde medianoche.
 * @returns {string} Hora formateada en 24 horas.
 */
export function minutosAHora(totalMinutos) {
  const horas = String(Math.floor(totalMinutos / 60)).padStart(2, '0');
  const minutos = String(totalMinutos % 60).padStart(2, '0');
  return `${horas}:${minutos}`;
}

/**
 * Calcula los bloques horarios de inicio disponibles para una fecha especifica,
 * verificando la jornada laboral, el horario de colacion, la anticipacion minima
 * y las citas ya confirmadas en esa fecha.
 *
 * @param {object} parametros
 * @param {object} parametros.horarioDia - Configuracion de apertura, cierre y colacion del dia.
 * @param {number} parametros.duracionEstimadaMin - Duracion que requiere la nueva cita.
 * @param {Array<{ inicioMin: number, finMin: number }>} parametros.rangosOcupados - Bloques ya reservados o bloqueados.
 * @param {number|null} parametros.minutoMinimoHoy - Minuto limite si la fecha consultada es hoy (por anticipacion minima).
 * @returns {string[]} Lista de horas de inicio disponibles (ej. ["09:00", "09:30", "11:00"]).
 */
export function generarBloquesDisponibles({
  horarioDia,
  duracionEstimadaMin,
  rangosOcupados = [],
  minutoMinimoHoy = null
}) {
  if (!horarioDia || !horarioDia.activo) {
    return [];
  }

  const aperturaMin = horaAMinutos(horarioDia.hora_apertura);
  const cierreMin = horaAMinutos(horarioDia.hora_cierre);
  const colacionInicioMin = horarioDia.colacion_inicio ? horaAMinutos(horarioDia.colacion_inicio) : null;
  const colacionFinMin = horarioDia.colacion_fin ? horaAMinutos(horarioDia.colacion_fin) : null;

  const intervalosBloqueados = [...rangosOcupados];
  if (colacionInicioMin !== null && colacionFinMin !== null && colacionFinMin > colacionInicioMin) {
    intervalosBloqueados.push({ inicioMin: colacionInicioMin, finMin: colacionFinMin });
  }

  const bloquesLibres = [];
  const pasoMinutos = 30; // Evalua inicios cada 30 minutos

  for (let inicio = aperturaMin; inicio + duracionEstimadaMin <= cierreMin; inicio += pasoMinutos) {
    // Respeta margen de anticipacion si es el mismo dia
    if (minutoMinimoHoy !== null && inicio < minutoMinimoHoy) {
      continue;
    }

    const fin = inicio + duracionEstimadaMin;

    // Verifica que el bloque completo [inicio, fin) no choque con ninguna reserva ni colacion
    const haySolapamiento = intervalosBloqueados.some(
      (bloque) => inicio < bloque.finMin && fin > bloque.inicioMin
    );

    if (!haySolapamiento) {
      bloquesLibres.push(minutosAHora(inicio));
    }
  }

  return bloquesLibres;
}
