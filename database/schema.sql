-- ============================================================================
-- ESQUEMA DE BASE DE DATOS - AGENDA CANINA (PostgreSQL / Neon)
-- 11 tablas normalizadas + extensión btree_gist para evitar dobles reservas.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "btree_gist";

-- ----------------------------------------------------------------------------
-- 1. CATÁLOGO GEOGRÁFICO: REGIONES Y COMUNAS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS regiones (
  id INTEGER PRIMARY KEY,
  nombre VARCHAR(100) NOT NULL UNIQUE,
  orden INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS comunas (
  id SERIAL PRIMARY KEY,
  region_id INTEGER NOT NULL REFERENCES regiones(id) ON DELETE RESTRICT,
  nombre VARCHAR(100) NOT NULL,
  UNIQUE (region_id, nombre)
);

-- ----------------------------------------------------------------------------
-- 2. PELUQUEROS (PROFESIONALES / LOCALES FIJOS)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS peluqueros (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre VARCHAR(50) NOT NULL,
  apellido VARCHAR(50) NOT NULL,
  email VARCHAR(100) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  nombre_local VARCHAR(80) NOT NULL,
  slug_url VARCHAR(50) NOT NULL UNIQUE,
  comuna_id INTEGER NOT NULL REFERENCES comunas(id) ON DELETE RESTRICT,
  direccion VARCHAR(120) NOT NULL,
  telefono VARCHAR(20) NOT NULL,
  experiencia_mantos VARCHAR(20) NOT NULL DEFAULT 'consolidada'
    CHECK (experiencia_mantos IN ('consolidada', 'en_desarrollo')),
  factor_velocidad NUMERIC(3, 2) NOT NULL DEFAULT 1.00
    CHECK (factor_velocidad BETWEEN 0.50 AND 2.00),
  anticipacion_min_horas INTEGER NOT NULL DEFAULT 2
    CHECK (anticipacion_min_horas BETWEEN 1 AND 72),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 3. SERVICIOS OFRECIDOS POR CADA PELUQUERO
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS servicios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  peluquero_id UUID NOT NULL REFERENCES peluqueros(id) ON DELETE CASCADE,
  nombre VARCHAR(70) NOT NULL,
  descripcion VARCHAR(200) NOT NULL,
  usa_matriz_completa BOOLEAN NOT NULL DEFAULT TRUE,
  duracion_fija_min INTEGER NULL CHECK (duracion_fija_min > 0),
  aplica_extra_comportamiento BOOLEAN NOT NULL DEFAULT TRUE,
  precio_referencial_base INTEGER NOT NULL CHECK (precio_referencial_base >= 0),
  activo BOOLEAN NOT NULL DEFAULT TRUE
);

-- ----------------------------------------------------------------------------
-- 4. MATRIZ DE TIEMPOS BASE [TAMAÑO x TIPO DE MANTO] POR PELUQUERO
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS matriz_tiempos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  peluquero_id UUID NOT NULL REFERENCES peluqueros(id) ON DELETE CASCADE,
  tamano VARCHAR(20) NOT NULL
    CHECK (tamano IN ('mini', 'pequeno', 'mediano', 'grande', 'gigante')),
  tipo_manto VARCHAR(20) NOT NULL
    CHECK (tipo_manto IN ('corto', 'largo_liso', 'rizado', 'doble_manto')),
  minutos_base INTEGER NOT NULL CHECK (minutos_base BETWEEN 15 AND 360),
  UNIQUE (peluquero_id, tamano, tipo_manto)
);

-- ----------------------------------------------------------------------------
-- 5. HORARIOS DE DISPONIBILIDAD SEMANAL DEL LOCAL
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS horarios_disponibilidad (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  peluquero_id UUID NOT NULL REFERENCES peluqueros(id) ON DELETE CASCADE,
  dia_semana INTEGER NOT NULL CHECK (dia_semana BETWEEN 0 AND 6), -- 0=Dom, 1=Lun ... 6=Sáb
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  hora_apertura TIME NOT NULL DEFAULT '09:00',
  hora_cierre TIME NOT NULL DEFAULT '18:30',
  colacion_inicio TIME NULL DEFAULT '13:30',
  colacion_fin TIME NULL DEFAULT '14:30',
  UNIQUE (peluquero_id, dia_semana)
);

-- ----------------------------------------------------------------------------
-- 6. BLOQUEOS PUNTUALES DE AGENDA (FERIADOS, VACACIONES, TARDES LIBRES)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bloqueos_agenda (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  peluquero_id UUID NOT NULL REFERENCES peluqueros(id) ON DELETE CASCADE,
  fecha_inicio TIMESTAMPTZ NOT NULL,
  fecha_fin TIMESTAMPTZ NOT NULL,
  motivo VARCHAR(120) NULL,
  CHECK (fecha_fin > fecha_inicio)
);

-- ----------------------------------------------------------------------------
-- 7. CATÁLOGO DE RAZAS CANINAS (CON SUGERENCIA DE TAMAÑO Y MANTO)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS razas (
  id SERIAL PRIMARY KEY,
  nombre VARCHAR(60) NOT NULL UNIQUE,
  tamano_sugerido VARCHAR(20) NOT NULL
    CHECK (tamano_sugerido IN ('mini', 'pequeno', 'mediano', 'grande', 'gigante')),
  manto_sugerido VARCHAR(20) NOT NULL
    CHECK (manto_sugerido IN ('corto', 'largo_liso', 'rizado', 'doble_manto'))
);

-- ----------------------------------------------------------------------------
-- 8. TUTORES REGISTRADOS (DUEÑOS DE MASCOTAS CON CUENTA)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tutores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre VARCHAR(50) NOT NULL,
  apellido VARCHAR(50) NOT NULL,
  email VARCHAR(100) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  telefono VARCHAR(20) NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 9. MASCOTAS GUARDADAS POR TUTORES REGISTRADOS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS mascotas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tutor_id UUID NOT NULL REFERENCES tutores(id) ON DELETE CASCADE,
  raza_id INTEGER NULL REFERENCES razas(id) ON DELETE SET NULL,
  raza VARCHAR(60) NOT NULL,
  nombre VARCHAR(40) NOT NULL,
  tamano VARCHAR(20) NOT NULL
    CHECK (tamano IN ('mini', 'pequeno', 'mediano', 'grande', 'gigante')),
  tipo_manto VARCHAR(20) NOT NULL
    CHECK (tipo_manto IN ('corto', 'largo_liso', 'rizado', 'doble_manto')),
  comportamiento_habitual VARCHAR(20) NOT NULL DEFAULT 'tranquilo'
    CHECK (comportamiento_habitual IN ('tranquilo', 'nervioso', 'reactivo')),
  notas_peluquero TEXT NULL
);

-- ----------------------------------------------------------------------------
-- 10 y 11. CITAS / RESERVAS (SOPORTA TUTORES CON CUENTA E INVITADOS)
-- Incluye restricción EXCLUDE USING gist para impedir doble reserva simultánea.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS citas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_reserva VARCHAR(12) NOT NULL UNIQUE,
  peluquero_id UUID NOT NULL REFERENCES peluqueros(id) ON DELETE CASCADE,
  servicio_id UUID NOT NULL REFERENCES servicios(id) ON DELETE RESTRICT,
  tutor_id UUID NULL REFERENCES tutores(id) ON DELETE SET NULL,
  mascota_id UUID NULL REFERENCES mascotas(id) ON DELETE SET NULL,

  -- Datos de contacto del tutor (registrado o invitado)
  tutor_nombre VARCHAR(50) NOT NULL,
  tutor_apellido VARCHAR(50) NOT NULL,
  tutor_email VARCHAR(100) NOT NULL,
  tutor_telefono VARCHAR(20) NOT NULL,

  -- Snapshot técnico de la mascota al momento de agendar
  mascota_nombre VARCHAR(40) NOT NULL,
  raza_id INTEGER NULL REFERENCES razas(id) ON DELETE SET NULL,
  mascota_raza VARCHAR(60) NOT NULL,
  tamano VARCHAR(20) NOT NULL
    CHECK (tamano IN ('mini', 'pequeno', 'mediano', 'grande', 'gigante')),
  tipo_manto VARCHAR(20) NOT NULL
    CHECK (tipo_manto IN ('corto', 'largo_liso', 'rizado', 'doble_manto')),
  estado_manto VARCHAR(20) NOT NULL
    CHECK (estado_manto IN ('sin_motas', 'motas_leves', 'muy_anudado')),
  comportamiento VARCHAR(20) NOT NULL
    CHECK (comportamiento IN ('tranquilo', 'nervioso', 'reactivo')),

  -- Bloque temporal y valores calculados
  fecha_hora_inicio TIMESTAMPTZ NOT NULL,
  fecha_hora_fin TIMESTAMPTZ NOT NULL,
  duracion_estimada_min INTEGER NOT NULL CHECK (duracion_estimada_min > 0),
  precio_referencial INTEGER NOT NULL CHECK (precio_referencial >= 0),

  -- Notas y estado operativo
  notas_tutor VARCHAR(300) NULL,
  observacion_post_servicio TEXT NULL,
  estado VARCHAR(25) NOT NULL DEFAULT 'confirmada'
    CHECK (estado IN ('confirmada', 'completada', 'no_asistio', 'cancelada_tutor', 'cancelada_peluquero')),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CHECK (fecha_hora_fin > fecha_hora_inicio),

  -- Control de concurrencia: impide solapamiento de citas activas para un mismo peluquero
  CONSTRAINT sin_solapamiento_citas EXCLUDE USING gist (
    peluquero_id WITH =,
    tstzrange(fecha_hora_inicio, fecha_hora_fin) WITH &&
  ) WHERE (estado IN ('confirmada', 'completada'))
);

CREATE INDEX IF NOT EXISTS idx_citas_peluquero_fecha ON citas (peluquero_id, fecha_hora_inicio);
CREATE INDEX IF NOT EXISTS idx_citas_codigo_email ON citas (codigo_reserva, tutor_email);