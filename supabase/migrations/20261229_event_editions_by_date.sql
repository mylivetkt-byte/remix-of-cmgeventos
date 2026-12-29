-- Migración GLOBAL para soportar múltiples fechas/ediciones en TODOS los eventos (existentes y nuevos) sin borrar el historial

-- 1. Agregar control de edición actual y calendario de fechas programadas a 'events' (aplica a todos los eventos actuales y futuros)
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS edicion_actual INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS fechas_programadas JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS avance_automatico BOOLEAN NOT NULL DEFAULT false;

-- 2. Agregar número y fecha de edición a la tabla principal 'registrations' (usada por todos los eventos, formularios y reportes)
ALTER TABLE public.registrations
  ADD COLUMN IF NOT EXISTS edicion_numero INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS edicion_fecha TEXT;

-- Poblar edicion_fecha en registros existentes usando la fecha del evento o fecha de registro si está NULL
UPDATE public.registrations r
SET edicion_fecha = COALESCE(
  (SELECT to_char(e.fecha_evento AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD') FROM public.events e WHERE e.id = r.event_id),
  to_char(r.created_at AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD')
)
WHERE r.edicion_fecha IS NULL;

-- Reemplazar restricción única en registrations para permitir que una persona se inscriba en diferentes ediciones/fechas del mismo evento
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN (
        SELECT constraint_name
        FROM information_schema.table_constraints
        WHERE table_schema = 'public'
          AND table_name = 'registrations'
          AND constraint_type = 'UNIQUE'
          AND (constraint_name LIKE '%tipo_documento%' OR constraint_name LIKE '%numero_documento%')
    ) LOOP
        EXECUTE 'ALTER TABLE public.registrations DROP CONSTRAINT IF EXISTS ' || quote_ident(r.constraint_name);
    END LOOP;
END $$;

ALTER TABLE public.registrations
  DROP CONSTRAINT IF EXISTS registrations_event_id_tipo_doc_num_doc_key;

ALTER TABLE public.registrations
  DROP CONSTRAINT IF EXISTS registrations_event_edicion_doc_key;

ALTER TABLE public.registrations
  ADD CONSTRAINT registrations_event_edicion_doc_key
  UNIQUE (event_id, edicion_numero, tipo_documento_id, numero_documento);

-- 3. Actualizar automáticamente TODAS las tablas específicas/dinámicas de eventos existentes (evento_*_registrations y tablas heredadas)
DO $$
DECLARE
    tbl RECORD;
    r RECORD;
BEGIN
    FOR tbl IN (
        SELECT table_name
        FROM information_schema.tables
        WHERE table_schema = 'public'
          AND (table_name LIKE 'evento_%_registrations' OR table_name = 'retiro_sanidad_registrations')
    ) LOOP
        EXECUTE format(
            'ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS edicion_numero INT NOT NULL DEFAULT 1, ADD COLUMN IF NOT EXISTS edicion_fecha TEXT;',
            tbl.table_name
        );

        FOR r IN (
            SELECT constraint_name
            FROM information_schema.table_constraints
            WHERE table_schema = 'public'
              AND table_name = tbl.table_name
              AND constraint_type = 'UNIQUE'
              AND (constraint_name LIKE '%tipo_documento%' OR constraint_name LIKE '%numero_documento%')
        ) LOOP
            EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I;', tbl.table_name, r.constraint_name);
        END LOOP;

        IF tbl.table_name = 'retiro_sanidad_registrations' THEN
            EXECUTE 'ALTER TABLE public.retiro_sanidad_registrations DROP CONSTRAINT IF EXISTS retiro_sanidad_event_edicion_doc_key;';
            EXECUTE 'ALTER TABLE public.retiro_sanidad_registrations ADD CONSTRAINT retiro_sanidad_event_edicion_doc_key UNIQUE (event_id, edicion_numero, tipo_documento_id, numero_documento);';
        END IF;
    END LOOP;
END $$;

-- 4. Actualizar la función que crea tablas para NUEVOS eventos futuros para que nazcan con edicion_numero y edicion_fecha
CREATE OR REPLACE FUNCTION public.create_event_registration_table(event_slug TEXT)
RETURNS VOID AS $$
DECLARE
  clean_table_name TEXT;
BEGIN
  clean_table_name := 'evento_' || regexp_replace(lower(event_slug), '[^a-z0-9_]', '_', 'g') || '_registrations';

  EXECUTE format('
    CREATE TABLE IF NOT EXISTS public.%I (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      event_id UUID REFERENCES public.events(id) ON DELETE CASCADE,
      edicion_numero INT NOT NULL DEFAULT 1,
      edicion_fecha TEXT,
      nombres TEXT NOT NULL,
      apellidos TEXT NOT NULL,
      correo TEXT NOT NULL,
      telefono TEXT NOT NULL,
      numero_documento TEXT NOT NULL,
      tipo_documento_id UUID REFERENCES public.catalog_tipo_documento(id),
      sexo_id UUID REFERENCES public.catalog_sexo(id),
      fecha_nacimiento DATE NOT NULL,
      edad INT NOT NULL,
      direccion TEXT NOT NULL,
      barrio TEXT NOT NULL,
      estado_civil_id UUID REFERENCES public.catalog_estado_civil(id),
      red_id UUID REFERENCES public.catalog_red(id),
      cdp_id UUID REFERENCES public.catalog_cdp(id),
      nombre_invitador TEXT,
      pdf_url TEXT,
      qr_code TEXT,
      asistio BOOLEAN NOT NULL DEFAULT false,
      fecha_asistencia TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS edicion_numero INT NOT NULL DEFAULT 1;
    ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS edicion_fecha TEXT;

    ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Public read" ON public.%I;
    DROP POLICY IF EXISTS "Public insert" ON public.%I;
    DROP POLICY IF EXISTS "Admin all" ON public.%I;

    CREATE POLICY "Public read" ON public.%I FOR SELECT USING (true);
    CREATE POLICY "Public insert" ON public.%I FOR INSERT WITH CHECK (true);
    CREATE POLICY "Admin all" ON public.%I FOR ALL USING (true);
  ', clean_table_name, clean_table_name, clean_table_name, clean_table_name, clean_table_name, clean_table_name, clean_table_name, clean_table_name, clean_table_name, clean_table_name);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
