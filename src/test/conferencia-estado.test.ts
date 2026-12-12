import { describe, expect, it } from "vitest";
import { deChaves, estadoDoArquivo, estadoVazio, lerEstado, mesmoEstado, paraChaves } from "@/lib/extratos/conferencia-estado";

describe("estado salvo da conferência", () => {
  it("lê um estado válido", () => {
    const e = lerEstado({ aceitas: ["a"], recusadas: ["b"], conferidas: ["c", "c"], ignoradas: [], incluirNoBanco: ["d"], atualizadoEm: "2026-12-09T10:00:00Z" }, "x.xls");
    expect(e).toEqual({ versao: 1, arquivo: "x.xls", aceitas: ["a"], recusadas: ["b"], conferidas: ["c"], ignoradas: [], incluirNoBanco: ["d"], atualizadoEm: "2026-12-09T10:00:00Z" });
  });
  it("lixo vira estado vazio (nunca lança)", () => {
    for (const lixo of [null, undefined, "texto", 42, [], [1, 2], { aceitas: "x" }, { aceitas: [1, null, {}] }]) {
      expect(lerEstado(lixo, "a.xls")).toMatchObject({ aceitas: [], recusadas: [], conferidas: [], ignoradas: [], incluirNoBanco: [] });
    }
  });
  it("descarta itens que não são texto ou são vazios/enormes", () => {
    expect(lerEstado({ aceitas: ["ok", 1, "", "x".repeat(2001), null] }, "a").aceitas).toEqual(["ok"]);
  });
  it("estadoDoArquivo escolhe só o bloco do arquivo", () => {
    const mapa = { "a.xls": { conferidas: ["1"] }, "b.xls": { conferidas: ["2"] } };
    expect(estadoDoArquivo(mapa, "a.xls").conferidas).toEqual(["1"]);
    expect(estadoDoArquivo(mapa, "b.xls").conferidas).toEqual(["2"]);
    expect(estadoDoArquivo(mapa, "c.xls")).toEqual(estadoVazio("c.xls"));
    expect(estadoDoArquivo(null, "a.xls")).toEqual(estadoVazio("a.xls"));
  });
  it("paraChaves / deChaves: ida e volta, ignorando desmarcados e ids desconhecidos", () => {
    const chaves = { l2: "k2", l3: "k3", l4: "k4" };
    const salvas = paraChaves({ l2: true, l3: false, l9: true, l4: true }, chaves);
    expect(salvas).toEqual(["k2", "k4"]);
    expect(deChaves(salvas, chaves)).toEqual({ l2: true, l4: true });
    expect(deChaves(["k2", "k-que-sumiu"], chaves)).toEqual({ l2: true });
  });
  it("mesmoEstado ignora a data e a ordem", () => {
    const a = { ...estadoVazio("x"), aceitas: ["1", "2"], atualizadoEm: "A" }, b = { ...estadoVazio("x"), aceitas: ["2", "1"], atualizadoEm: "B" };
    expect(mesmoEstado(a, b)).toBe(true);
    expect(mesmoEstado(a, { ...b, recusadas: ["9"] })).toBe(false);
    expect(mesmoEstado(a, { ...b, arquivo: "y" })).toBe(false);
  });
});
