import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LinhaFin } from "@/lib/extratos/planilha";
import { LAYOUT_PADRAO } from "@/lib/extratos/planilha";
import { chavesLinhas, type MovExtrato } from "@/lib/extratos/conferencia";

const listarExtratos = vi.fn(), carregarExtrato = vi.fn(), salvarEstado = vi.fn();
vi.mock("@/lib/extratos/conferencia-api", async () => {
  const est = await import("@/lib/extratos/conferencia-estado");
  return { listarExtratos: (...a: unknown[]) => listarExtratos(...a), carregarExtrato: (...a: unknown[]) => carregarExtrato(...a), salvarEstado: (...a: unknown[]) => salvarEstado(...a), estadoSalvoDe: est.estadoDoArquivo };
});
import { useConferencia } from "@/lib/extratos/use-conferencia";

let n = 0;
const lin = (data: string, valor: number, fornecedor = "", o: Partial<LinhaFin> = {}): LinhaFin => ({ id: `p${++n}`, linha: n + 1, data, valor, juros: 0, desconto: 0, natureza: "pagamento", fornecedor, documento: "", categoria: "CAT", historico: "", forma: "", erro: "", ...o });
const mov = (data: string, valor: number, historico = "PGTO BOLETO"): MovExtrato => ({ id: `b${++n}`, data, credito: valor > 0 ? valor : null, debito: valor < 0 ? -valor : null, historico, documento: "" });

const EXT = { id: "e1", banco: "Banrisul", competencia: "2026-09", conta: null, arquivo_nome: null };
let todas: LinhaFin[], movs: MovExtrato[], mapa: unknown, conf: Record<string, boolean>, ign: Record<string, boolean>;
const setConf = vi.fn((m: Record<string, boolean>) => { conf = m; }), setIgn = vi.fn((m: Record<string, boolean>) => { ign = m; });

const montar = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  return renderHook((p: { conf: Record<string, boolean>; ign: Record<string, boolean> }) => useConferencia({ empresaId: "emp", arquivo: "a.xls", todas, layout: { ...LAYOUT_PADRAO, formasForaDoBanco: "CAR" }, conf: p.conf, setConf, ign: p.ign, setIgn }), { wrapper, initialProps: { conf, ign } });
};

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  n = 0; conf = {}; ign = {}; mapa = {};
  todas = [lin("2026-09-03", 60), lin("2026-09-03", 40), lin("2026-09-05", 25), lin("2026-09-06", 70, "SEM PARAR", { forma: "CAR" })];
  movs = [mov("2026-09-03", -100), mov("2026-09-05", -25), mov("2026-09-07", -8, "TARIFA")];
  listarExtratos.mockReset().mockResolvedValue([EXT]);
  carregarExtrato.mockReset().mockImplementation(async () => ({ movimentos: movs, mapa }));
  salvarEstado.mockReset().mockResolvedValue(undefined);
  setConf.mockClear(); setIgn.mockClear();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

const pronto = async (r: ReturnType<typeof montar>) => { await waitFor(() => expect(r.result.current.resultado).not.toBeNull()); };

describe("useConferencia", () => {
  it("escolhe sozinho o extrato do mês predominante e roda a conferência", async () => {
    const r = montar();
    await pronto(r);
    expect(r.result.current.extratoId).toBe("e1");
    expect(r.result.current.totais).toMatchObject({ conferidas: { qtd: 1 }, sugeridas: { qtd: 2 } });
  });
  it("não escolhe sozinho se houver dois extratos do mesmo mês", async () => {
    listarExtratos.mockResolvedValue([EXT, { ...EXT, id: "e2", banco: "Itaú" }]);
    const r = montar();
    await waitFor(() => expect(r.result.current.extratos).toHaveLength(2));
    expect(r.result.current.extratoId).toBe("");
    expect(r.result.current.resultado).toBeNull();
  });
  it("linha de forma 'CAR' fica fora da comparação até o usuário dizer que passa pelo banco", async () => {
    const r = montar();
    await pronto(r);
    const car = todas[3]!;
    expect(r.result.current.foraTodas.map((l) => l.id)).toEqual([car.id]);
    expect(r.result.current.status[car.id]).toBeUndefined();
    act(() => r.result.current.alternarIncluir(car.id));
    expect(r.result.current.status[car.id]?.estado).toBe("sem-extrato");
  });
  it("aceitar uma sugestão a torna conferida; marcarConferidas põe as linhas em 'conferidas'", async () => {
    const r = montar();
    await pronto(r);
    const g = r.result.current.pendentes[0]!;
    act(() => r.result.current.aceitar(g.id));
    expect(r.result.current.status[g.planilha[0]!]?.estado).toBe("aceita");
    let marcadas = 0;
    act(() => { marcadas = r.result.current.marcarConferidas(); });
    expect(marcadas).toBe(3);
    expect(Object.keys(conf).sort()).toEqual([todas[0]!.id, todas[1]!.id, todas[2]!.id].sort());
  });
  it("salva sozinho depois de um tempo, com o arquivo, a decisão e as chaves por conteúdo", async () => {
    const r = montar();
    await pronto(r);
    await waitFor(() => expect(r.result.current.salvamento.estado).toBe("ocioso"));
    expect(salvarEstado).not.toHaveBeenCalled(); // restaurar não grava nada
    const g = r.result.current.pendentes[0]!;
    act(() => r.result.current.aceitar(g.id));
    expect(salvarEstado).not.toHaveBeenCalled(); // ainda no atraso
    await act(async () => { await vi.advanceTimersByTimeAsync(1300); });
    expect(salvarEstado).toHaveBeenCalledTimes(1);
    const [extratoId, estado] = salvarEstado.mock.calls[0]!;
    expect(extratoId).toBe("e1");
    expect(estado).toMatchObject({ arquivo: "a.xls", aceitas: [g.id], recusadas: [] });
    await waitFor(() => expect(r.result.current.salvamento.estado).toBe("salvo"));
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(salvarEstado).toHaveBeenCalledTimes(1); // sem mudança, não regrava
  });
  it("várias mudanças seguidas viram um só salvamento", async () => {
    const r = montar();
    await pronto(r);
    const [g1, g2] = r.result.current.pendentes;
    act(() => r.result.current.aceitar(g1!.id));
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    act(() => r.result.current.recusar(g2 ? g2.id : g1!.id));
    await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
    expect(salvarEstado).toHaveBeenCalledTimes(1);
  });
  it("restaura decisões e marcações salvas (por conteúdo) ao abrir o mesmo arquivo", async () => {
    const chaves = chavesLinhas(todas);
    mapa = { "a.xls": { aceitas: ["x|y"], recusadas: ["z"], conferidas: [chaves[todas[2]!.id]], ignoradas: [chaves[todas[1]!.id]], incluirNoBanco: [chaves[todas[3]!.id]] } };
    const r = montar();
    await pronto(r);
    await waitFor(() => expect(r.result.current.decisoes).toEqual({ aceitas: ["x|y"], recusadas: ["z"] }));
    expect(setConf).toHaveBeenCalledWith({ [todas[2]!.id]: true });
    expect(setIgn).toHaveBeenCalledWith({ [todas[1]!.id]: true });
    expect(r.result.current.incluir).toEqual({ [todas[3]!.id]: true });
  });
  it("PROTEÇÃO: com o extrato demorando a carregar, nada é salvo antes de restaurar (não apaga o que já existia)", async () => {
    mapa = { "a.xls": { aceitas: ["decisao-antiga"] } };
    carregarExtrato.mockImplementation(() => new Promise((ok) => setTimeout(() => ok({ movimentos: movs, mapa }), 4000)));
    const r = montar();
    await waitFor(() => expect(r.result.current.extratoId).toBe("e1"));
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(salvarEstado).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    await waitFor(() => expect(r.result.current.decisoes.aceitas).toEqual(["decisao-antiga"]));
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(salvarEstado).not.toHaveBeenCalled(); // restaurou e nada mudou: continua sem gravar
  });
  it("bloco salvo de OUTRO arquivo não é aplicado", async () => {
    mapa = { "outro.xls": { aceitas: ["x"], conferidas: ["k"] } };
    const r = montar();
    await pronto(r);
    await waitFor(() => expect(r.result.current.decisoes).toEqual({ aceitas: [], recusadas: [] }));
    expect(setConf).not.toHaveBeenCalled();
  });
  it("sem nada salvo, não apaga o que o usuário já marcou antes de escolher o extrato", async () => {
    conf = { [todas[0]!.id]: true };
    const r = montar();
    await pronto(r);
    expect(setConf).not.toHaveBeenCalled();
    expect(conf).toEqual({ [todas[0]!.id]: true });
  });
  it("trocar de extrato zera as decisões da tela e não grava nada por conta própria", async () => {
    const r = montar();
    await pronto(r);
    act(() => r.result.current.aceitar(r.result.current.pendentes[0]!.id));
    act(() => r.result.current.escolher(""));
    expect(r.result.current.decisoes).toEqual({ aceitas: [], recusadas: [] });
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(salvarEstado).not.toHaveBeenCalled();
  });
  it("erro ao salvar aparece no estado de salvamento", async () => {
    salvarEstado.mockRejectedValue(new Error("sem rede"));
    const r = montar();
    await pronto(r);
    act(() => r.result.current.aceitar(r.result.current.pendentes[0]!.id));
    await act(async () => { await vi.advanceTimersByTimeAsync(1300); });
    await waitFor(() => expect(r.result.current.salvamento).toMatchObject({ estado: "erro", erro: "sem rede" }));
  });
  it("desfazer remove a decisão; aceitarTodas aceita só as pendentes", async () => {
    const r = montar();
    await pronto(r);
    const total = r.result.current.pendentes.length;
    act(() => r.result.current.aceitarTodas());
    expect(r.result.current.pendentes).toHaveLength(0);
    expect(r.result.current.decisoes.aceitas).toHaveLength(total);
    act(() => r.result.current.desfazer(r.result.current.decisoes.aceitas[0]!));
    expect(r.result.current.pendentes).toHaveLength(1);
  });
});
