import bcrypt from 'bcryptjs';
import { obtenerClienteSql } from '../../lib/conexion-bd.js';
import {
  limpiarEspacios,
  esNombreValido,
  validarYNormalizarCorreo,
  validarYNormalizarTelefonoChileno,
  esPasswordValida,
  validarYNormalizarSlug
} from '../../lib/validaciones.js';
import { firmarTokenSesion, crearCabeceraCookieSesion } from '../../lib/autenticacion.js';

/**
 * Registra una nueva cuenta de peluquero con su establecimiento fijo,
 * precarga su catalogo base de servicios, su matriz de tiempos [Tamano x Manto]
 * y su jornada laboral estandar, iniciando sesion automaticamente.
 */
export async function POST(peticion) {
  try {
    const cuerpo = await peticion.json();

    const nombre = limpiarEspacios(cuerpo.nombre);
    const apellido = limpiarEspacios(cuerpo.apellido);
    const { valido: correoValido, valorNormalizado: email } = validarYNormalizarCorreo(cuerpo.email);
    const password = String(cuerpo.password || '');
    const nombreLocal = limpiarEspacios(cuerpo.nombre_local);
    const { valido: slugValido, valorNormalizado: slugUrl } = validarYNormalizarSlug(cuerpo.slug_url);
    const comunaId = Number(cuerpo.comuna_id);
    const direccion = limpiarEspacios(cuerpo.direccion);
    const { valido: telefonoValido, valorNormalizado: telefono } = validarYNormalizarTelefonoChileno(cuerpo.telefono);

    const factorVelocidad = Number(cuerpo.factor_velocidad) || 1.0;
    const experienciaMantos = cuerpo.experiencia_mantos === 'en_desarrollo' ? 'en_desarrollo' : 'consolidada';

    // Validaciones en servidor
    if (!esNombreValido(nombre) || !esNombreValido(apellido)) {
      return Response.json({ error: 'Nombre y apellido deben contener entre 2 y 50 letras validas.' }, { status: 400 });
    }
    if (!correoValido) {
      return Response.json({ error: 'El correo electronico ingresado no es valido.' }, { status: 400 });
    }
    if (!esPasswordValida(password)) {
      return Response.json({ error: 'La contrasena debe tener entre 8 y 64 caracteres, incluyendo letras y numeros.' }, { status: 400 });
    }
    if (nombreLocal.length < 3 || nombreLocal.length > 80) {
      return Response.json({ error: 'El nombre del local debe tener entre 3 y 80 caracteres.' }, { status: 400 });
    }
    if (!slugValido) {
      return Response.json({ error: 'El enlace personalizado no es valido o corresponde a una ruta reservada.' }, { status: 400 });
    }
    if (!Number.isInteger(comunaId) || comunaId <= 0 || direccion.length < 4 || direccion.length > 120) {
      return Response.json({ error: 'Debes seleccionar una comuna y escribir una direccion valida.' }, { status: 400 });
    }
    if (!telefonoValido) {
      return Response.json({ error: 'El telefono movil debe corresponder a un numero chileno valido (+569XXXXXXXX).' }, { status: 400 });
    }
    if (![0.75, 1.0, 1.15].includes(factorVelocidad)) {
      return Response.json({ error: 'El factor de velocidad seleccionado no es valido.' }, { status: 400 });
    }

    const sql = obtenerClienteSql();

    // Verifica unicidad de correo y enlace personalizado
    const existentes = await sql`
      SELECT email, slug_url FROM peluqueros
      WHERE email = ${email} OR slug_url = ${slugUrl}
      LIMIT 1
    `;

    if (existentes.length > 0) {
      const conflicto = existentes[0].email === email
        ? 'Ya existe una cuenta de peluquero registrada con este correo.'
        : 'Este enlace personalizado ya esta en uso por otra peluqueria. Elige otro.';
      return Response.json({ error: conflicto }, { status: 409 });
    }

    // Encriptacion de contrasena e insercion del peluquero
    const passwordHash = await bcrypt.hash(password, 10);

    const [nuevoPeluquero] = await sql`
      INSERT INTO peluqueros (
        nombre, apellido, email, password_hash, nombre_local, slug_url,
        comuna_id, direccion, telefono, experiencia_mantos, factor_velocidad
      )
      VALUES (
        ${nombre}, ${apellido}, ${email}, ${passwordHash}, ${nombreLocal}, ${slugUrl},
        ${comunaId}, ${direccion}, ${telefono}, ${experienciaMantos}, ${factorVelocidad}
      )
      RETURNING id, nombre, email, slug_url
    `;

    const peluqueroId = nuevoPeluquero.id;

    // Precarga 1: Catalogo base de servicios iniciales
    await sql`
      INSERT INTO servicios (peluquero_id, nombre, descripcion, usa_matriz_completa, duracion_fija_min, aplica_extra_comportamiento, precio_referencial_base)
      VALUES
        (${peluqueroId}, 'Baño completo con corte', 'Incluye baño hidratante, secado, corte de raza o rebaje, limpieza de oídos y corte de uñas.', TRUE, NULL, TRUE, 22000),
        (${peluqueroId}, 'Solo baño y secado', 'Baño profundo, desenredado básico, secado completo, limpieza de oídos y corte de uñas.', TRUE, NULL, TRUE, 16000),
        (${peluqueroId}, 'Corte de uñas', 'Servicio rápido de corte y limado de uñas.', FALSE, 15, TRUE, 5000)
    `;

    // Precarga 2: Matriz estandar de 20 combinaciones [Tamano x Manto]
    await sql`
      INSERT INTO matriz_tiempos (peluquero_id, tamano, tipo_manto, minutos_base)
      SELECT ${peluqueroId}, datos.tamano, datos.tipo_manto, datos.minutos
      FROM (VALUES
        ('mini', 'corto', 40), ('mini', 'largo_liso', 60), ('mini', 'rizado', 75), ('mini', 'doble_manto', 65),
        ('pequeno', 'corto', 45), ('pequeno', 'largo_liso', 75), ('pequeno', 'rizado', 90), ('pequeno', 'doble_manto', 80),
        ('mediano', 'corto', 60), ('mediano', 'largo_liso', 95), ('mediano', 'rizado', 110), ('mediano', 'doble_manto', 105),
        ('grande', 'corto', 75), ('grande', 'largo_liso', 120), ('grande', 'rizado', 140), ('grande', 'doble_manto', 135),
        ('gigante', 'corto', 95), ('gigante', 'largo_liso', 150), ('gigante', 'rizado', 175), ('gigante', 'doble_manto', 170)
      ) AS datos(tamano, tipo_manto, minutos)
    `;

    // Precarga 3: Jornada laboral estandar (Lunes a Sabado 09:00 a 18:30, colacion 13:30-14:30)
    await sql`
      INSERT INTO horarios_disponibilidad (peluquero_id, dia_semana, activo, hora_apertura, hora_cierre, colacion_inicio, colacion_fin)
      SELECT ${peluqueroId}, dia, (dia BETWEEN 1 AND 6), '09:00', '18:30', '13:30', '14:30'
      FROM generate_series(0, 6) AS dia
    `;

    // Firma sesion JWT y responde con cookie HttpOnly
    const token = await firmarTokenSesion({
      id: nuevoPeluquero.id,
      rol: 'peluquero',
      nombre: nuevoPeluquero.nombre,
      email: nuevoPeluquero.email
    });

    return new Response(
      JSON.stringify({
        mensaje: 'Cuenta creada correctamente.',
        redirigirA: '/panel-peluquero.html'
      }),
      {
        status: 201,
        headers: {
          'Content-Type': 'application/json',
          'Set-Cookie': crearCabeceraCookieSesion(token)
        }
      }
    );
  } catch (error) {
    console.error('Error en registro-peluquero:', error);
    return Response.json({ error: 'Error interno al registrar el peluquero.' }, { status: 500 });
  }
}