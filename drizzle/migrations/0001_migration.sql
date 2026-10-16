-- Each collaborator only sees the companies (and their statements/transactions) they created.
DROP POLICY IF EXISTS "equipe acessa empresas" ON public.empresas;
CREATE POLICY "colaborador acessa suas empresas" ON public.empresas
  FOR ALL
  USING (created_by = auth.uid())
  WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "equipe acessa extratos" ON public.extratos;
CREATE POLICY "colaborador acessa extratos de suas empresas" ON public.extratos
  FOR ALL
  USING (EXISTS (SELECT 1 FROM public.empresas e WHERE e.id = extratos.empresa_id AND e.created_by = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.empresas e WHERE e.id = extratos.empresa_id AND e.created_by = auth.uid()));

DROP POLICY IF EXISTS "equipe acessa lancamentos" ON public.lancamentos;
CREATE POLICY "colaborador acessa lancamentos de suas empresas" ON public.lancamentos
  FOR ALL
  USING (EXISTS (
    SELECT 1 FROM public.extratos x JOIN public.empresas e ON e.id = x.empresa_id
    WHERE x.id = lancamentos.extrato_id AND e.created_by = auth.uid()
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.extratos x JOIN public.empresas e ON e.id = x.empresa_id
    WHERE x.id = lancamentos.extrato_id AND e.created_by = auth.uid()
  ));
