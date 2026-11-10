ALTER TABLE public.empresas ADD COLUMN IF NOT EXISTS layout_planilha jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.empresas ADD COLUMN IF NOT EXISTS conta_juros_pagos text NOT NULL DEFAULT '';
ALTER TABLE public.empresas ADD COLUMN IF NOT EXISTS conta_descontos_obtidos text NOT NULL DEFAULT '';
ALTER TABLE public.empresas ADD COLUMN IF NOT EXISTS conta_juros_recebidos text NOT NULL DEFAULT '';
ALTER TABLE public.empresas ADD COLUMN IF NOT EXISTS conta_descontos_concedidos text NOT NULL DEFAULT '';