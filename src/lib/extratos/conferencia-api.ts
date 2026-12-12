import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { MovExtrato } from "./conferencia";
import { estadoDoArquivo, type EstadoSalvo } from "./conferencia-estado";

/** Chamadas ao banco da conferência (regras puras em conferencia.ts e conferencia-estado.ts). */
// O cliente gerado ainda não conhece a coluna `conferencia_planilha` nem a função da migração 0005.
const db = supabase as unknown as SupabaseClient;
const falha = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

export type ExtratoResumo = { id: string; banco: string; competencia: string; conta: string | null; arquivo_nome: string | null };

export async function listarExtratos(empresaId: string): Promise<ExtratoResumo[]> {
  const { data, error } = await db.from("extratos").select("id,banco,competencia,conta,arquivo_nome").eq("empresa_id", empresaId).order("competencia", { ascending: false });
  falha(error);
  return (data ?? []) as ExtratoResumo[];
}

type LinhaBanco = { id: string; data: string | null; credito: number | null; debito: number | null; historico: string; documento: string; duvida: string | null; conferido: boolean; aplicacao_automatica: boolean };

/** Movimentos do extrato (todas as páginas) e o mapa de estados salvos por arquivo. */
export async function carregarExtrato(extratoId: string): Promise<{ movimentos: MovExtrato[]; mapa: unknown }> {
  const ext = await db.from("extratos").select("conferencia_planilha").eq("id", extratoId).single();
  falha(ext.error);
  const movimentos: MovExtrato[] = [];
  for (let de = 0; ; de += 1000) {
    const r = await db.from("lancamentos").select("id,data,credito,debito,historico,documento,duvida,conferido,aplicacao_automatica").eq("extrato_id", extratoId).order("ordem").range(de, de + 999);
    falha(r.error);
    const lote = (r.data ?? []) as LinhaBanco[];
    for (const l of lote) movimentos.push({ id: l.id, data: l.data, credito: l.credito, debito: l.debito, historico: l.historico, documento: l.documento, duvida: l.duvida, conferido: l.conferido, interno: l.aplicacao_automatica });
    if (lote.length < 1000) break;
  }
  return { movimentos, mapa: (ext.data as { conferencia_planilha: unknown } | null)?.conferencia_planilha ?? {} };
}

export const estadoSalvoDe = (mapa: unknown, arquivo: string): EstadoSalvo => estadoDoArquivo(mapa, arquivo);

/** Grava só o bloco deste arquivo (função atômica do banco; não mexe nos blocos de outros arquivos). */
export async function salvarEstado(extratoId: string, estado: EstadoSalvo): Promise<void> {
  const { error } = await db.rpc("salvar_conferencia_planilha", { p_extrato: extratoId, p_arquivo: estado.arquivo, p_estado: estado });
  falha(error);
}
