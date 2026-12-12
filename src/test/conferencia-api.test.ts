import { beforeEach, describe, expect, it, vi } from "vitest";

const respostas: Record<string, Array<{ data: unknown; error: { message: string } | null }>> = {};
const rpc = vi.fn();
const faixas: Array<[number, number]> = [];
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (tabela: string) => {
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq", "order"]) q[m] = () => q;
      q["range"] = (a: number, b: number) => { faixas.push([a, b]); return q; };
      q["single"] = () => Promise.resolve((respostas[tabela] ?? []).shift());
      q["then"] = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve((respostas[tabela] ?? []).shift()).then(ok, ko);
      return q;
    },
    rpc: (...a: unknown[]) => rpc(...a),
  },
}));

import { carregarExtrato, listarExtratos, salvarEstado } from "@/lib/extratos/conferencia-api";
import { estadoVazio } from "@/lib/extratos/conferencia-estado";

const lanc = (i: number, extra = {}) => ({ id: `b${i}`, data: "2026-09-01", credito: null, debito: 10, historico: "X", documento: "", duvida: null, conferido: false, aplicacao_automatica: false, ...extra });

beforeEach(() => {
  for (const k of Object.keys(respostas)) delete respostas[k];
  faixas.length = 0;
  rpc.mockReset().mockResolvedValue({ data: null, error: null });
});

describe("conferencia-api", () => {
  it("lista os extratos da empresa", async () => {
    respostas["extratos"] = [{ data: [{ id: "e1", banco: "Banrisul", competencia: "2026-09-01", conta: null, arquivo_nome: null }], error: null }];
    expect(await listarExtratos("emp")).toHaveLength(1);
  });
  it("carrega todas as páginas de movimentos e marca os internos", async () => {
    respostas["extratos"] = [{ data: { conferencia_planilha: { "a.xls": { aceitas: ["g"] } } }, error: null }];
    respostas["lancamentos"] = [
      { data: Array.from({ length: 1000 }, (_, i) => lanc(i)), error: null },
      { data: [lanc(1000, { aplicacao_automatica: true })], error: null },
    ];
    const r = await carregarExtrato("e1");
    expect(r.movimentos).toHaveLength(1001);
    expect(r.movimentos[1000]).toMatchObject({ id: "b1000", interno: true });
    expect(faixas).toEqual([[0, 999], [1000, 1999]]);
    expect(r.mapa).toEqual({ "a.xls": { aceitas: ["g"] } });
  });
  it("erro ao ler lança (nunca devolve conferência parcial)", async () => {
    respostas["extratos"] = [{ data: { conferencia_planilha: {} }, error: null }];
    respostas["lancamentos"] = [{ data: null, error: { message: "falha de rede" } }];
    await expect(carregarExtrato("e1")).rejects.toThrow("falha de rede");
  });
  it("salvarEstado chama a função atômica com o arquivo e o estado", async () => {
    const estado = { ...estadoVazio("a.xls"), aceitas: ["g1"] };
    await salvarEstado("e1", estado);
    expect(rpc).toHaveBeenCalledWith("salvar_conferencia_planilha", { p_extrato: "e1", p_arquivo: "a.xls", p_estado: estado });
  });
  it("erro ao salvar lança", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "sem permissão" } });
    await expect(salvarEstado("e1", estadoVazio("a.xls"))).rejects.toThrow("sem permissão");
  });
});
