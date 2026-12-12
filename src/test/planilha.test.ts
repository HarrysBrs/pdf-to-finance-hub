import { describe, expect, it } from "vitest";
import { lerLinhas, lancamentos, novidades, foraDoBanco, LAYOUT_PADRAO, type Layout } from "@/lib/extratos/planilha";
const L: Layout = { ...LAYOUT_PADRAO, data: "0", fornecedor: "1", documento: "2", categoria: "3", valor: "4", desconto: "5", juros: "6", contaBanco: "62" };
const ce = { conta_juros_pagos: "900", conta_descontos_obtidos: "800", conta_juros_recebidos: "", conta_descontos_concedidos: "" };
const regras = [{ classificacao: "BLOCOS E LENTES", natureza: "pagamento", usar_entidade: true, conta_contrapartida: "" }, { classificacao: "INTERNET", natureza: "pagamento", usar_entidade: false, conta_contrapartida: "356" }];
const ents = [{ nome: "ULTRA OPTICS DO BRASIL PRODUTOS OPTICOS LTDA", conta_contabil: "2451" }];
describe("Planilha financeira → TXT", () => {
  const ls = lerLinhas([["Pagto","Forn","Doc","Class","Valor","Desc","Juros"],["25/09/2026","ULTRA OPTICS DO","368851/2","BLOCOS E",12.09,0,0],["","BRASIL PRODUTOS OPTICOS LTDA","","LENTES","","",""],["28/09/2026","ALGAR","","INTERNET",215.29,0,0],["","","","",227.38,"",""]], L);
  it("junta linhas quebradas do relatório e ignora o total", () => { expect(ls).toHaveLength(2); expect(ls[0]?.fornecedor).toBe("ULTRA OPTICS DO BRASIL PRODUTOS OPTICOS LTDA"); expect(ls[0]?.categoria).toBe("BLOCOS E LENTES"); });
  it("categoria com fornecedor usa a conta do fornecedor", () => expect(lancamentos(ls[0]!, L, regras, ents, ce).lancamento).toMatchObject({ debitos: [{ conta: "2451", valor: 12.09 }], creditos: [{ conta: "62", valor: 12.09 }], historico: "Pagamento NF 368851/2 ULTRA OPTICS DO BRASIL PRODUTOS OPTICOS LTDA" }));
  it("categoria com conta própria usa a conta da categoria", () => expect(lancamentos(ls[1]!, L, regras, ents, ce).lancamento).toMatchObject({ debitos: [{ conta: "356", valor: 215.29 }], creditos: [{ conta: "62", valor: 215.29 }], historico: "Pagamento INTERNET ALGAR" }));
  it("desconto: partida múltipla — fornecedor pelo valor original; banco e descontos obtidos no crédito", () => { const r = lancamentos({ ...ls[0]!, valor: 399.98, desconto: 516.15 }, L, regras, ents, ce); expect(r.falta).toEqual([]); expect(r.lancamento.debitos).toEqual([{ conta: "2451", valor: 916.13 }]); expect(r.lancamento.creditos).toEqual([{ conta: "62", valor: 399.98 }, { conta: "800", valor: 516.15 }]); });
  it("juros: partida múltipla — original e juros no débito, banco com o líquido", () => { const r = lancamentos({ ...ls[0]!, valor: 110, juros: 10 }, L, regras, ents, ce); expect(r.falta).toEqual([]); expect(r.lancamento.debitos).toEqual([{ conta: "2451", valor: 100 }, { conta: "900", valor: 10 }]); expect(r.lancamento.creditos).toEqual([{ conta: "62", valor: 110 }]); });
  it("avisa fornecedor sem cadastro", () => expect(novidades(ls, regras, []).fornecedores).toEqual(["ULTRA OPTICS DO BRASIL PRODUTOS OPTICOS LTDA"]));
  it("avisa categoria nova", () => expect(novidades(ls, [], ents).categorias.map((c) => c.categoria)).toEqual(["BLOCOS E LENTES", "INTERNET"]));
  it("conta faltando é pendência", () => expect(lancamentos(ls[0]!, L, regras, [], ce).falta).toContain('fornecedor/cliente "ULTRA OPTICS DO BRASIL PRODUTOS OPTICOS LTDA"'));

  it("histórico usa o nome da classificação do cadastro, não o texto quebrado do relatório", () => {
    const quebrada = { ...ls[1]!, categoria: "INTER NET" };
    expect(lancamentos(quebrada, L, regras, ents, ce).lancamento.historico).toBe("Pagamento INTERNET ALGAR");
  });
  it("todas as partidas do lançamento usam o mesmo histórico", () => { const r = lancamentos({ ...ls[0]!, valor: 110, juros: 10 }, L, regras, ents, ce).lancamento; expect(r.historico).toBe("Pagamento NF 368851/2 ULTRA OPTICS DO BRASIL PRODUTOS OPTICOS LTDA"); });
  it("partidas fecham: débitos = créditos (juros e desconto)", () => {
    const soma = (ps: { valor: number }[]) => Math.round(ps.reduce((t, p) => t + p.valor, 0) * 100);
    for (const x of [{ valor: 1895.63, desconto: 7.78 }, { valor: 524.26, juros: 10.44 }, { valor: 998.27, juros: 24.97 }]) {
      const { lancamento: l } = lancamentos({ ...ls[0]!, ...x }, L, regras, ents, ce);
      expect(soma(l.debitos)).toBe(soma(l.creditos));
    }
  });
  it("caso real Satisloh: principal 1.903,41, banco/cartão 1.895,63 e desconto 7,78", () => {
    const l = lancamentos({ ...ls[0]!, valor: 1895.63, desconto: 7.78 }, L, regras, ents, ce).lancamento;
    expect(l.debitos).toEqual([{ conta: "2451", valor: 1903.41 }]);
    expect(l.creditos).toEqual([{ conta: "62", valor: 1895.63 }, { conta: "800", valor: 7.78 }]);
  });
  it("recebimento com juros: banco no débito; cliente e juros recebidos no crédito", () => {
    const r = [{ classificacao: "VENDAS", natureza: "recebimento", usar_entidade: false, conta_contrapartida: "700" }];
    const l = lancamentos({ ...ls[0]!, natureza: "recebimento", categoria: "VENDAS", valor: 110, juros: 10 }, L, r, [], { ...ce, conta_juros_recebidos: "910" });
    expect(l.falta).toEqual([]);
    expect(l.lancamento.debitos).toEqual([{ conta: "62", valor: 110 }]);
    expect(l.lancamento.creditos).toEqual([{ conta: "700", valor: 100 }, { conta: "910", valor: 10 }]);
  });
  it("juros e desconto na mesma linha ficam como pendência", () => expect(lancamentos({ ...ls[0]!, valor: 100, juros: 5, desconto: 3 }, L, regras, ents, ce).falta.join()).toContain("juros e desconto na mesma linha"));
  it("conta de juros ausente é pendência", () => expect(lancamentos({ ...ls[0]!, valor: 110, juros: 10 }, L, regras, ents, { ...ce, conta_juros_pagos: "" }).falta).toContain("conta de juros pagos"));
  it("forma de pagamento: lê a coluna e identifica as que não passam pelo banco", () => {
    const rows = [["data", "forn", "doc", "cat", "valor", "forma"], ["2026-09-10", "SEM PARAR", "", "PEDAGIO", 150, "CAR"], ["2026-09-10", "FORN B", "", "PEDAGIO", 70, "BAN"], ["2026-09-10", "FORN C", "", "PEDAGIO", 80, ""]];
    const lay: Layout = { ...L, data: "0", fornecedor: "1", documento: "2", categoria: "3", valor: "4", colunaForma: "5", formasForaDoBanco: "car; cartão" };
    const r = lerLinhas(rows, lay);
    expect(r.map((x) => x.forma)).toEqual(["CAR", "BAN", ""]);
    expect(r.map((x) => foraDoBanco(x, lay))).toEqual([true, false, false]);
    expect(foraDoBanco(r[0]!, { formasForaDoBanco: "" })).toBe(false);
    expect(foraDoBanco(r[0]!, {} as Layout)).toBe(false);
  });
});
