import { describe, expect, it } from "vitest";
import { lerExtrato, PARSERS } from "@/lib/extratos/parsers";
import type { Line } from "@/lib/extratos/types";
import linhas from "./fixtures/bb-linhas.json";

const bb = PARSERS.find((p) => p.id === "bb");
function ler(ls: Line[]) {
  if (!bb) throw new Error("Parser BB ausente");
  return bb.ler(ls);
}
const linha = (y: number, cells: [string, number][], page = 1): Line => ({
  page, y, cells: cells.map(([text, x]) => ({ text, x, x2: x + 20 })),
  text: cells.map(([text]) => text).join("  "),
});
const cab = linha(100, [["Histórico", 208], ["Documento", 390], ["Valor R$", 460], ["Saldo", 534]]);
const lancamento = linha(120, [["03/08/2026", 49], ["0000", 143], ["13113", 179], ["123", 208], ["Tar Extrato Meio Magnét", 230], ["80.301", 404], ["10,00 D", 462]]);

describe("Banco do Brasil — histórico em várias linhas", () => {
  it("associa fragmentos separados ao lançamento, preservando data, documento e valor", () => {
    const r = ler([cab, lancamento, linha(135, [["Cobrança referente", 208], ["31/07/2026", 290]])]);
    expect(r.transacoes).toHaveLength(1);
    expect(r.transacoes[0]).toMatchObject({ data: "2026-08-03", historico: "Tar Extrato Meio Magnét - Cobrança referente 31/07/2026", documento: "80.301", debito: 10 });
  });
  it("não confunde uma data na coluna de histórico com um novo lançamento", () => {
    const r = ler([cab, lancamento, linha(135, [["31/07/2026", 208], ["Cobrança referente", 260]])]);
    expect(r.transacoes).toHaveLength(1);
    expect(r.transacoes[0]?.historico).toContain("31/07/2026 Cobrança referente");
  });
  it("completa um título impresso abaixo da linha de valores", () => {
    const semTitulo = linha(120, [["03/08/2026", 49], ["123", 208], ["80.301", 404], ["10,00D", 462]]);
    const r = ler([cab, semTitulo, linha(135, [["Tar Extrato Meio Magnét", 208]])]);
    expect(r.transacoes[0]).toMatchObject({ historico: "Tar Extrato Meio Magnét", debito: 10 });
    expect(r.transacoes[0]?.duvida).toBeUndefined();
  });
  it("continua na página seguinte sem incorporar cabeçalho ou rodapé", () => {
    const r = ler([cab, lancamento, linha(10, [["Página 2", 208]], 2), { ...cab, page: 2 }, linha(120, [["Cobrança referente 31/07/2026", 208]], 2), linha(140, [["--------------------------------", 208]], 2), linha(155, [["Não associar", 208]], 2)]);
    expect(r.transacoes[0]?.historico).toBe("Tar Extrato Meio Magnét - Cobrança referente 31/07/2026");
    expect(r.avisos.some((a) => a.includes("Não associar"))).toBe(true);
  });
  it("não anexa complemento após uma linha monetária não reconhecida", () => {
    const r = ler([cab, lancamento, linha(135, [["Não identificado", 208], ["20,00 C", 462]]), linha(150, [["Outro histórico", 208]])]);
    expect(r.transacoes[0]?.historico).toBe("Tar Extrato Meio Magnét");
    expect(r.avisos).toHaveLength(2);
  });
});

describe("Banco do Brasil — PDF real", () => {
  it("mantém 82 lançamentos e os saldos impressos", () => {
    const r = lerExtrato(linhas);
    expect(r?.transacoes).toHaveLength(82);
    expect(r?.saldoInicial).toBe(835576.94);
    expect(r?.saldoFinal).toBe(175351.50);
    expect(r?.fechou).toBe(true);
  });
  it("preserva complementos na mudança de página", () => {
    const r = lerExtrato(linhas);
    expect(r?.transacoes.find((t) => t.documento === "70.710.059.400.548")?.historico).toBeDefined();
    expect(r?.transacoes.some((t) => t.historico.includes("07/08 10:05 10688064000 HEINZ HUYER"))).toBe(true);
    expect(r?.transacoes.some((t) => t.historico.includes("28/08 04:18 53991378000160 CONDOMINIO"))).toBe(true);
  });
});