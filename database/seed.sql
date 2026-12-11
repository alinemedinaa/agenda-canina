-- ============================================================================
-- DATOS SEMILLA (SEED) - AGENDA CANINA
-- Carga inicial de regiones/comunas representativas, razas y local demo.
-- ============================================================================

-- 1. Regiones representativas
INSERT INTO regiones (id, nombre, orden) VALUES
  (5, 'Región de Valparaíso', 5),
  (13, 'Región Metropolitana de Santiago', 13),
  (8, 'Región del Biobío', 8)
ON CONFLICT (id) DO NOTHING;

-- 2. Comunas principales por región
INSERT INTO comunas (region_id, nombre) VALUES
  (5, 'Viña del Mar'),
  (5, 'Valparaíso'),
  (5, 'Concón'),
  (5, 'Quilpué'),
  (5, 'Villa Alemana'),
  (13, 'Providencia'),
  (13, 'Las Condes'),
  (13, 'Ñuñoa'),
  (13, 'Santiago'),
  (13, 'Maipú'),
  (8, 'Concepción'),
  (8, 'Talcahuano')
ON CONFLICT (region_id, nombre) DO NOTHING;

-- 3. Catálogo representativo de razas frecuentes en peluquería canina
INSERT INTO razas (nombre, tamano_sugerido, manto_sugerido) VALUES
  ('Chihuahua', 'mini', 'corto'),
  ('Yorkshire Terrier', 'mini', 'largo_liso'),
  ('Pomerania (Spitz Enano)', 'mini', 'doble_manto'),
  ('Pug / Carlino', 'pequeno', 'corto'),
  ('Bulldog Francés', 'pequeno', 'corto'),
  ('Shih Tzu', 'pequeno', 'largo_liso'),
  ('Maltés', 'pequeno', 'largo_liso'),
  ('Poodle Toy / Miniatura', 'pequeno', 'rizado'),
  ('Schnauzer Miniatura', 'pequeno', 'rizado'),
  ('Cocker Spaniel', 'mediano', 'largo_liso'),
  ('Beagle', 'mediano', 'corto'),
  ('Poodle Mediano', 'mediano', 'rizado'),
  ('Border Collie', 'mediano', 'doble_manto'),
  ('Golden Retriever', 'grande', 'doble_manto'),
  ('Labrador Retriever', 'grande', 'corto'),
  ('Pastor Alemán', 'grande', 'doble_manto'),
  ('Husky Siberiano', 'grande', 'doble_manto'),
  ('Boyero de Berna', 'gigante', 'doble_manto'),
  ('Terranova', 'gigante', 'doble_manto')
ON CONFLICT (nombre) DO NOTHING;

-- 4. Local de demostración (para probar el botón "Ver local de demostración")
-- Nota: password_hash corresponde a 'Demo2026' generado con bcryptjs (10 rounds)
WITH comuna_demo AS (
  SELECT id FROM comunas WHERE nombre = 'Viña del Mar' LIMIT 1
),
peluquero_insertado AS (
  INSERT INTO peluqueros (
    nombre, apellido, email, password_hash, nombre_local, slug_url,
    comuna_id, direccion, telefono, experiencia_mantos, factor_velocidad, anticipacion_min_horas
  )
  SELECT
    'Camila', 'Rojas', 'demo@agendacanina.cl',
    '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy',
    'Peluquería Canina Huellitas Demo', 'demo-peluqueria',
    id, 'Av. Libertad 650, Local 3', '+56987654321',
    'consolidada', 1.00, 2
  FROM comuna_demo
  ON CONFLICT (slug_url) DO NOTHING
  RETURNING id
),
pel_id AS (
  SELECT id FROM peluquero_insertado
  UNION ALL
  SELECT id FROM peluqueros WHERE slug_url = 'demo-peluqueria' LIMIT 1
)
INSERT INTO servicios (peluquero_id, nombre, descripcion, usa_matriz_completa, duracion_fija_min, aplica_extra_comportamiento, precio_referencial_base)
SELECT id, 'Baño completo con corte', 'Incluye baño hidratante, secado, corte de raza o rebaje, limpieza de oídos y corte de uñas.', TRUE, NULL::INTEGER, TRUE, 22000 FROM pel_id
UNION ALL
SELECT id, 'Solo baño y secado', 'Baño profundo, desenredado básico, secado completo, limpieza de oídos y corte de uñas.', TRUE, NULL::INTEGER, TRUE, 16000 FROM pel_id
UNION ALL
SELECT id, 'Corte de uñas', 'Servicio rápido de corte y limado de uñas.', FALSE, 15, TRUE, 5000 FROM pel_id;

-- 5. Matriz de tiempos estándar para el local demo (20 combinaciones Tamaño x Manto)
WITH pel_id AS (
  SELECT id FROM peluqueros WHERE slug_url = 'demo-peluqueria' LIMIT 1
)
INSERT INTO matriz_tiempos (peluquero_id, tamano, tipo_manto, minutos_base)
SELECT id, datos.tamano, datos.tipo_manto, datos.minutos
FROM pel_id,
(VALUES
  ('mini', 'corto', 40),
  ('mini', 'largo_liso', 60),
  ('mini', 'rizado', 75),
  ('mini', 'doble_manto', 65),
  ('pequeno', 'corto', 45),
  ('pequeno', 'largo_liso', 75),
  ('pequeno', 'rizado', 90),
  ('pequeno', 'doble_manto', 80),
  ('mediano', 'corto', 60),
  ('mediano', 'largo_liso', 95),
  ('mediano', 'rizado', 110),
  ('mediano', 'doble_manto', 105),
  ('grande', 'corto', 75),
  ('grande', 'largo_liso', 120),
  ('grande', 'rizado', 140),
  ('grande', 'doble_manto', 135),
  ('gigante', 'corto', 95),
  ('gigante', 'largo_liso', 150),
  ('gigante', 'rizado', 175),
  ('gigante', 'doble_manto', 170)
) AS datos(tamano, tipo_manto, minutos)
ON CONFLICT (peluquero_id, tamano, tipo_manto) DO NOTHING;

-- 6. Horario semanal estándar del local demo (Lunes a Sábado de 09:00 a 18:30, colación 13:30-14:30)
WITH pel_id AS (
  SELECT id FROM peluqueros WHERE slug_url = 'demo-peluqueria' LIMIT 1
)
INSERT INTO horarios_disponibilidad (peluquero_id, dia_semana, activo, hora_apertura, hora_cierre, colacion_inicio, colacion_fin)
SELECT id, dia, (dia BETWEEN 1 AND 6), '09:00', '18:30', '13:30', '14:30'
FROM pel_id, generate_series(0, 6) AS dia