import bcrypt from 'bcryptjs';
import { obtenerClienteSql } from '../lib/conexion-bd.js';
import {
  limpiarEspacios,
  esNombreValido,
  validarYNormalizarCorreo,
  validarYNormalizarTelefonoChileno,
  esPasswordValida,
  validarYNormalizarSlug
} from '../lib/validaciones.js';
import {
  firmarTokenSesion,
  crearCabeceraCookieSesion,
  crearCabeceraCerrarSesion,
  obtenerUsuarioDesdePeticion
} from '../lib/autenticacion.js';

export async function GET(peticion) {
  const url = new URL(peticion.url);
  const accion = url.searchParams.get('accion');

  if (accion === 'sesion') {
    const usuario = await obtenerUsuarioDesdePeticion(peticion);
    return Response.json({ autenticado: Boolean(usuario), usuario });
  }

  return Response.json({ error: 'Accion GET no valida en auth.' }, { status: 400 });
}

export async function POST(peticion) {
  try {
    const url = new URL(peticion.url);
    const accion = url.searchParams.get('accion');

    if (accion === 'logout') {
      return new Response(
        JSON.stringify({ mensaje: 'Sesion cerrada correctamente.' }),
        {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'Set-Cookie': crearCabeceraCerrarSesion()
          }
        }
      );
    }

    const cuerpo = await peticion.json();
    const sql = obtenerClienteSql();

    // --- LOGIN ---
    if (accion === 'login') {
      const rol = cuerpo.rol === 'tutor' ? 'tutor' : 'peluquero';
      const { valido: correoValido, valorNormalizado: email } = validarYNormalizarCorreo(cuerpo.email);
      const password = String(cuerpo.password || '');

      if (!correoValido || !password) {
        return Response.json({ error: 'Ingresa tu correo y contrasena.' }, { status: 400 });
      }

      const filas = rol === 'peluquero'
        ? await sql`SELECT id, nombre, email, password_hash FROM peluqueros WHERE email = ${email} LIMIT 1`
        : await sql`SELECT id, nombre, email, password_hash FROM tutores WHERE email = ${email} LIMIT 1`;

      const usuario = filas[0] || null;
      if (!usuario || !(await bcrypt.compare(password, usuario.password_hash))) {
        return Response.json({ error: 'Correo o contrasena incorrectos.' }, { status: 401 });
      }

      const token = await firmarTokenSesion({ id: usuario.id, rol, nombre: usuario.nombre, email: usuario.email });
      const redirigirA = rol === 'peluquero' ? '/panel-peluquero.html' : '/panel-tutor.html';

      return new Response(JSON.stringify({ mensaje: 'Inicio de sesion exitoso.', redirigirA }), {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Set-Cookie': crearCabeceraCookieSesion(token) }
      });
    }

    // --- REGISTRO PELUQUERO ---
    if (accion === 'registro-peluquero') {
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

      if (!esNombreValido(nombre) || !esNombreValido(apellido)) {
        return Response.json({ error: 'Nombre y apellido deben contener entre 2 y 50 letras validas.' }, { status: 400 });
      }
      if (!correoValido) return Response.json({ error: 'El correo electronico ingresado no es valido.' }, { status: 400 });
      if (!esPasswordValida(password)) {
        return Response.json({ error: 'La contrasena debe tener entre 8 y 64 caracteres, con letras y numeros.' }, { status: 400 });
      }
      if (nombreLocal.length < 3 || nombreLocal.length > 80) {
        return Response.json({ error: 'El nombre del local debe tener entre 3 y 80 caracteres.' }, { status: 400 });
      }
      if (!slugValido) {
        return Response.json({ error: 'El enlace personalizado no es valido o esta reservado.' }, { status: 400 });
      }
      if (!Number.isInteger(comunaId) || comunaId <= 0 || direccion.length < 4 || direccion.length > 120) {
        return Response.json({ error: 'Selecciona una comuna y escribe una direccion valida.' }, { status: 400 });
      }
      if (!telefonoValido) {
        return Response.json({ error: 'Ingresa un telefono movil chileno valido (+569XXXXXXXX).' }, { status: 400 });
      }

      const existentes = await sql`
        SELECT email, slug_url FROM peluqueros WHERE email = ${email} OR slug_url = ${slugUrl} LIMIT 1
      `;
      if (existentes.length > 0) {
        return Response.json({
          error: existentes[0].email === email
            ? 'Ya existe una cuenta registrada con este correo.'
            : 'Este enlace personalizado ya esta en uso. Elige otro.'
        }, { status: 409 });
      }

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
        RETURNING id, nombre, email
      `;

      const pelId = nuevoPeluquero.id;
      await sql`
        INSERT INTO servicios (peluquero_id, nombre, descripcion, usa_matriz_completa, duracion_fija_min, aplica_extra_comportamiento, precio_referencial_base)
        VALUES
          (${pelId}, 'Baño completo con corte', 'Incluye baño hidratante, secado, corte de raza o rebaje, limpieza de oídos y corte de uñas.', TRUE, NULL, TRUE, 22000),
          (${pelId}, 'Solo baño y secado', 'Baño profundo, desenredado básico, secado completo, limpieza de oídos y corte de uñas.', TRUE, NULL, TRUE, 16000),
          (${pelId}, 'Corte de uñas', 'Servicio rápido de corte y limado de uñas.', FALSE, 15, TRUE, 5000)
      `;

      await sql`
        INSERT INTO matriz_tiempos (peluquero_id, tamano, tipo_manto, minutos_base)
        SELECT ${pelId}, d.tamano, d.tipo_manto, d.minutos
        FROM (VALUES
          ('mini', 'corto', 40), ('mini', 'largo_liso', 60), ('mini', 'rizado', 75), ('mini', 'doble_manto', 65),
          ('pequeno', 'corto', 45), ('pequeno', 'largo_liso', 75), ('pequeno', 'rizado', 90), ('pequeno', 'doble_manto', 80),
          ('mediano', 'corto', 60), ('mediano', 'largo_liso', 95), ('mediano', 'rizado', 110), ('mediano', 'doble_manto', 105),
          ('grande', 'corto', 75), ('grande', 'largo_liso', 120), ('grande', 'rizado', 140), ('grande', 'doble_manto', 135),
          ('gigante', 'corto', 95), ('gigante', 'largo_liso', 150), ('gigante', 'rizado', 175), ('gigante', 'doble_manto', 170)
        ) AS d(tamano, tipo_manto, minutos)
      `;

      await sql`
        INSERT INTO horarios_disponibilidad (peluquero_id, dia_semana, activo, hora_apertura, hora_cierre, colacion_inicio, colacion_fin)
        SELECT ${pelId}, dia, (dia BETWEEN 1 AND 6), '09:00', '18:30', '13:30', '14:30'
        FROM generate_series(0, 6) AS dia
      `;

      const token = await firmarTokenSesion({ id: pelId, rol: 'peluquero', nombre: nuevoPeluquero.nombre, email: nuevoPeluquero.email });
      return new Response(JSON.stringify({ mensaje: 'Cuenta creada.', redirigirA: '/panel-peluquero.html' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json', 'Set-Cookie': crearCabeceraCookieSesion(token) }
      });
    }

    // --- REGISTRO TUTOR ---
    if (accion === 'registro-tutor') {
      const nombre = limpiarEspacios(cuerpo.nombre);
      const apellido = limpiarEspacios(cuerpo.apellido);
      const { valido: correoValido, valorNormalizado: email } = validarYNormalizarCorreo(cuerpo.email);
      const { valido: telefonoValido, valorNormalizado: telefono } = validarYNormalizarTelefonoChileno(cuerpo.telefono);
      const password = String(cuerpo.password || '');

      if (!esNombreValido(nombre) || !esNombreValido(apellido)) {
        return Response.json({ error: 'Nombre y apellido deben contener entre 2 y 50 letras validas.' }, { status: 400 });
      }
      if (!telefonoValido) return Response.json({ error: 'Ingresa un telefono movil chileno valido (+569XXXXXXXX).' }, { status: 400 });
      if (!correoValido) return Response.json({ error: 'El correo electronico ingresado no es valido.' }, { status: 400 });
      if (!esPasswordValida(password)) {
        return Response.json({ error: 'La contrasena debe tener entre 8 y 64 caracteres, con letras y numeros.' }, { status: 400 });
      }

      const existente = await sql`SELECT id FROM tutores WHERE email = ${email} LIMIT 1`;
      if (existente.length > 0) {
        return Response.json({ error: 'Ya existe una cuenta de tutor registrada con este correo.' }, { status: 409 });
      }

      const passwordHash = await bcrypt.hash(password, 10);
      const [nuevoTutor] = await sql`
        INSERT INTO tutores (nombre, apellido, email, password_hash, telefono)
        VALUES (${nombre}, ${apellido}, ${email}, ${passwordHash}, ${telefono})
        RETURNING id, nombre, email
      `;

      const token = await firmarTokenSesion({ id: nuevoTutor.id, rol: 'tutor', nombre: nuevoTutor.nombre, email: nuevoTutor.email });
      return new Response(JSON.stringify({ mensaje: 'Cuenta registrada.', redirigirA: '/panel-tutor.html' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json', 'Set-Cookie': crearCabeceraCookieSesion(token) }
      });
    }

    return Response.json({ error: 'Accion POST no reconocida en auth.' }, { status: 400 });
  } catch (error) {
    console.error('Error en api/auth:', error);
    return Response.json({ error: 'Error interno en autenticacion.' }, { status: 500 });
  }
}
