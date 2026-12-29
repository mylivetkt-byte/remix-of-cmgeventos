-- Migración para asignar un color identificador a cada RED Ministerial (catalog_red)

ALTER TABLE public.catalog_red
  ADD COLUMN IF NOT EXISTS color TEXT DEFAULT '#0D9488';

-- Asignar colores distintos por defecto a REDs existentes que no tengan color
WITH numbered AS (
  SELECT id, row_number() OVER (ORDER BY orden, created_at, id) AS rn
  FROM public.catalog_red
  WHERE color IS NULL OR trim(color) = ''
),
palette AS (
  SELECT ARRAY[
    '#2563EB', -- Azul Real
    '#DB2777', -- Fucsia / Magenta
    '#059669', -- Esmeralda
    '#D97706', -- Ámbar / Dorado
    '#7C3AED', -- Púrpura / Violeta
    '#DC2626', -- Rojo Carmesí
    '#0891B2', -- Cian / Turquesa
    '#EA580C', -- Naranja
    '#4F46E5', -- Índigo
    '#16A34A'  -- Verde
  ] AS colors
)
UPDATE public.catalog_red r
SET color = palette.colors[((numbered.rn - 1) % array_length(palette.colors, 1)) + 1]
FROM numbered, palette
WHERE r.id = numbered.id;
