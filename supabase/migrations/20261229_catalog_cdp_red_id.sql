-- Migración para agregar la relación entre Casas de Paz (catalog_cdp) y RED Ministerial (catalog_red)

ALTER TABLE public.catalog_cdp
  ADD COLUMN IF NOT EXISTS red_id UUID REFERENCES public.catalog_red(id) ON DELETE SET NULL;
