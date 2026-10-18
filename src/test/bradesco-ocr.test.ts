import { describe, expect, it } from "vitest";
import { lerBradescoOCR } from "@/lib/extratos/bradesco-ocr";
import palavras from "./fixtures/bradesco-ocr.json";

describe("Bradesco — PDF real", () => {
  it("lê 18 lançamentos sem incluir Últimos Lançamentos", () => {
    expect(lerBradescoOCR(palavras).transacoes).toHaveLength(18);
  });
  it("preserva o débito impresso de 26.000,00", () => {
    expect(lerBradescoOCR(palavras).transacoes[10]?.debito).toBe(26000);
  });
  it("lê saldo final impresso de 279.128,17 no Total à esquerda", () => {
    const r = lerBradescoOCR(palavras);
    expect(r.saldoInicial).toBe(145855.91);
    expect(r.saldoFinal).toBe(279128.17);
    expect(r.fechou).toBe(true);
  });
});