ALTER TABLE public.extratos ADD COLUMN IF NOT EXISTS conferencia_planilha jsonb NOT NULL DEFAULT '{}'::jsonb;
CREATE OR REPLACE FUNCTION public.salvar_conferencia_planilha(p_extrato uuid, p_arquivo text, p_estado jsonb) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  IF p_arquivo IS NULL OR btrim(p_arquivo) = '' OR length(p_arquivo) > 300 THEN
    RAISE EXCEPTION 'Nome de arquivo inválido.' USING ERRCODE = '22023';
  END IF;
  IF p_estado IS NULL OR jsonb_typeof(p_estado) <> 'object' THEN
    RAISE EXCEPTION 'Estado da conferência inválido.' USING ERRCODE = '22023';
  END IF;
  IF pg_column_size(p_estado) > 2000000 THEN
    RAISE EXCEPTION 'Estado da conferência grande demais.' USING ERRCODE = '54000';
  END IF;
  UPDATE public.extratos
     SET conferencia_planilha = jsonb_set(COALESCE(conferencia_planilha, '{}'::jsonb), ARRAY[p_arquivo], p_estado, true)
   WHERE id = p_extrato;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Extrato não encontrado ou sem permissão.' USING ERRCODE = 'P0002';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.salvar_conferencia_planilha(uuid, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.salvar_conferencia_planilha(uuid, text, jsonb) TO authenticated, service_role;