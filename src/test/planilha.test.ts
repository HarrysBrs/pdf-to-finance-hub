import { describe, expect, it } from "vitest";
import { lerLinhas, lancamentos, novidades, LAYOUT_PADRAO, type Layout } from "@/lib/extratos/planilha";
const L: Layout = { ...LAYOUT_PADRAO, data: "0", fornecedor: "1", documento: "2", categoria: "3", valor: "4", desconto: "5", juros: "6", contaBanco: "62" };
const ce = { conta_juros_pagos: "900", conta_descontos_obtidos: "800", conta_juros_recebidos: "", conta_descontos_concedidos: "" };
const regras = [{ classificacao: "BLOCOS E LENTES", natureza: "pagamento", usar_entidade: true, conta_contrapartida: "" }, { classificacao: "INTERNET", natureza: "pagamento", usar_entidade: false, conta_contrapartida: "356" }];
const ents = [{ nome: "ULTRA OPTICS DO BRASIL PRODUTOS OPTICOS LTDA", conta_contabil: "2451" }];
describe("Planilha financeira → TXT", () => {
  const ls = lerLinhas([["Pagto","Forn","Doc","Class","Valor","Desc","Juros"],["25/09/2026","ULTRA OPTICS DO","368851/2","BLOCOS E",12.09,0,0],["","BRASIL PRODUTOS OPTICOS LTDA","","LENTES","","",""],["28/09/2026","ALGAR","","INTERNET",215.29,0,0],["","","","",227.38,"",""]], L);
  it("junta linhas quebradas do relatório e ignora o total", () => { expect(ls).toHaveLength(2); expect(ls[0]?.fornecedor).toBe("ULTRA OPTICS DO BRASIL PRODUTOS OPTICOS LTDA"); expect(ls[0]?.categoria).toBe("BLOCOS E LENTES"); });
  it("categoria com fornecedor usa a conta do fornecedor", () => expect(lancamentos(ls[0]!, L, regras, ents, ce).linhas[0]).toMatchObject({ debito: "2451", credito: "62", valor: 12.09, historico: "Pagamento NF 368851/2 ULTRA OPTICS DO BRASIL PRODUTOS OPTICOS LTDA" }));
  it("categoria com conta própria usa a conta da categoria", () => expect(lancamentos(ls[1]!, L, regras, ents, ce).linhas[0]).toMatchObject({ debito: "356", credito: "62", historico: "Pagamento INTERNET ALGAR" }));
  it("desconto: fornecedor pelo valor original e desconto separado", () => { const r = lancamentos({ ...ls[0]!, valor: 399.98, desconto: 516.15 }, L, regras, ents, ce).linhas; expect(r[0]?.valor).toBe(916.13); expect(r[1]).toMatchObject({ debito: "62", credito: "800", valor: 516.15 }); });
  it("juros: lançamento de despesa separado", () => { const r = lancamentos({ ...ls[0]!, valor: 110, juros: 10 }, L, regras, ents, ce).linhas; expect(r[0]?.valor).toBe(100); expect(r[1]).toMatchObject({ debito: "900", credito: "62", valor: 10 }); });
  it("avisa fornecedor sem cadastro", () => expect(novidades(ls, regras, []).fornecedores).toEqual(["ULTRA OPTICS DO BRASIL PRODUTOS OPTICOS LTDA"]));
  it("avisa categoria nova", () => expect(novidades(ls, [], ents).categorias.map((c) => c.categoria)).toEqual(["BLOCOS E LENTES", "INTERNET"]));
  it("conta faltando é pendência", () => expect(lancamentos(ls[0]!, L, regras, [], ce).falta).toContain('fornecedor/cliente "ULTRA OPTICS DO BRASIL PRODUTOS OPTICOS LTDA"'));
});
