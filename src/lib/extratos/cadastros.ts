import { supabase } from "@/integrations/supabase/client";
export const cadastrosQuery = (empresaId: string) => ({
  queryKey: ["cadastros-contabeis", empresaId],
  queryFn: async () => {
    const [bancos, entidades, regras] = await Promise.all([
      supabase.from("contas_bancarias").select("*").eq("empresa_id", empresaId).order("banco"),
      supabase.from("entidades_contabeis").select("*").eq("empresa_id", empresaId).order("nome"),
      supabase.from("regras_contabeis").select("*").eq("empresa_id", empresaId).order("classificacao"),
    ]);
    for (const r of [bancos, entidades, regras]) if (r.error) throw r.error;
    return { bancos: bancos.data ?? [], entidades: entidades.data ?? [], regras: regras.data ?? [] };
  },
});