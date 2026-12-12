import { describe, expect, it } from "vitest";
import { conciliar, contas, gerarTxt, gerarTxtLancamentos, mapear, type BancoLinha, type ClienteLinha } from "@/lib/extratos/conciliacao";
const b: BancoLinha = { id:"b", data:"2026-08-03", debito:100, credito:null, historico:"Pagamento", documento:"" };
const c: ClienteLinha = { id:"c", linha:2, data:"2026-08-03", valor:100, natureza:"pagamento", historico:"Fornecedor", classificacao:"Compra matéria prima", entidade:"Fornecedor A", documento:"10", erro:"" };
describe("Conciliação contábil", () => {
  it("concilia mesma data e valor", () => expect(conciliar([b],[c])["b"]?.clienteId).toBe("c"));
  it("não concilia dias diferentes", () => expect(conciliar([b],[{...c,data:"2026-08-04"}])["b"]?.confirmado).toBe(false));
  it("duplicados ficam para revisão manual", () => { const r=conciliar([b],[c,{...c,id:"c2"}])["b"]; expect(r).toBeDefined();expect(r?.clienteId).toBeUndefined(); });
  it("duplicados no banco não reutilizam cliente", () => expect(conciliar([b,{...b,id:"b2"}],[c])["b"]?.confirmado).toBe(false));
  it("pagamento debita fornecedor e credita banco", () => expect(contas("pagamento", c.classificacao,c.entidade,"2050",[{classificacao:c.classificacao,natureza:"pagamento",usar_entidade:true,conta_contrapartida:""}],[{nome:c.entidade,conta_contabil:"188"}])).toEqual({debito:"188",credito:"2050"}));
  it("recebimento debita banco e credita cliente", () => expect(contas("recebimento","Venda de Mercadoria","Cliente A","2050",[{classificacao:"Venda de Mercadoria",natureza:"recebimento",usar_entidade:true,conta_contrapartida:""}],[{nome:"Cliente A",conta_contabil:"14"}])).toEqual({debito:"2050",credito:"14"}));
  it("não inventa conta ausente", () => expect(contas("pagamento","ausente","","2050",[],[]).debito).toBe(""));
  it("preserva dados inválidos como pendências", () => expect(mapear([["Data","Valor"],["31/02/2026","x"]],0,{data:"0",valor:"1",historico:"",classificacao:"",entidade:"",documento:""},"pagamento")[0]?.erro).toContain("Data inválida"));
  it("TXT inclui seis campos e dígito 1, vírgula decimal e CRLF", () => expect(new TextDecoder("windows-1252").decode(gerarTxt([{data:"2026-08-03",debito:"188",credito:"2050",valor:100,historico:"Matéria prima"}]))).toBe("03/08/2026;188;2050;100,00;Matéria prima;1\r\n"));
  it("bloqueia contas ausentes", () => expect(() => gerarTxt([{data:"2026-08-03",debito:"",credito:"2050",valor:100,historico:"Pagamento"}])).toThrow());
  it("não altera silenciosamente delimitadores do histórico", () => expect(() => gerarTxt([{data:"2026-08-03",debito:"188",credito:"2050",valor:100,historico:"A;B"}])).toThrow());
});

const txt = (b: Uint8Array) => new TextDecoder("windows-1252").decode(b);
const H = "Vlr. Pagamento NF x - Fornecedor";
describe("TXT Domínio — partida múltipla", () => {
  it("reproduz o exemplo da Domínio: abre com ;1, partidas seguintes sem o dígito, e novo lançamento com ;1", () => {
    const out = gerarTxtLancamentos([
      { data: "2026-09-10", historico: H, debitos: [{ conta: "1081", valor: 100 }, { conta: "359", valor: 10 }], creditos: [{ conta: "2229", valor: 110 }] },
      { data: "2026-09-11", historico: H, debitos: [{ conta: "1081", valor: 200 }], creditos: [{ conta: "2229", valor: 200 }] },
    ]);
    expect(txt(out)).toBe([`10/09/2026;;2229;110,00;${H};1`, `10/09/2026;1081;;100,00;${H};`, `10/09/2026;359;;10,00;${H};`, `11/09/2026;1081;2229;200,00;${H};1`].join("\r\n") + "\r\n");
  });
  it("vários créditos e um débito: linha de abertura no débito e partidas de crédito depois (espelho, a confirmar)", () => {
    const out = gerarTxtLancamentos([{ data: "2026-09-10", historico: H, debitos: [{ conta: "1081", valor: 1903.41 }], creditos: [{ conta: "2229", valor: 1895.63 }, { conta: "800", valor: 7.78 }] }]);
    expect(txt(out)).toBe([`10/09/2026;1081;;1.903,41;${H};1`, `10/09/2026;;2229;1.895,63;${H};`, `10/09/2026;;800;7,78;${H};`].join("\r\n") + "\r\n");
  });
  it("milhar com ponto como no TXT real do cartão (linha Satisloh NF 11992/1)", () => expect(txt(gerarTxt([{ data: "2026-09-10", debito: "4009", credito: "2229", valor: 1895.63, historico: "Vlr. Pagamento Ref. Cc NF 11992/1 - SATISLOH DO BRASIL LTDA" }]))).toBe("10/09/2026;4009;2229;1.895,63;Vlr. Pagamento Ref. Cc NF 11992/1 - SATISLOH DO BRASIL LTDA;1\r\n"));
  it("lançamento simples continua com um débito, um crédito e ;1", () => expect(txt(gerarTxtLancamentos([{ data: "2026-09-10", historico: H, debitos: [{ conta: "1", valor: 5 }], creditos: [{ conta: "2", valor: 5 }] }]))).toBe(`10/09/2026;1;2;5,00;${H};1\r\n`));
  it("bloqueia débito diferente do crédito", () => expect(() => gerarTxtLancamentos([{ data: "2026-09-10", historico: H, debitos: [{ conta: "1", valor: 100 }], creditos: [{ conta: "2", valor: 99.99 }] }])).toThrow(/soma dos débitos/));
  it("bloqueia partida múltipla dos dois lados", () => expect(() => gerarTxtLancamentos([{ data: "2026-09-10", historico: H, debitos: [{ conta: "1", valor: 60 }, { conta: "3", valor: 40 }], creditos: [{ conta: "2", valor: 70 }, { conta: "4", valor: 30 }] }])).toThrow(/nos dois lados/));
  it("bloqueia conta vazia em qualquer partida", () => expect(() => gerarTxtLancamentos([{ data: "2026-09-10", historico: H, debitos: [{ conta: "1", valor: 100 }, { conta: "", valor: 10 }], creditos: [{ conta: "2", valor: 110 }] }])).toThrow());
  it("histórico com ponto e vírgula continua rejeitado", () => expect(() => gerarTxtLancamentos([{ data: "2026-09-10", historico: "A;B", debitos: [{ conta: "1", valor: 1 }], creditos: [{ conta: "2", valor: 1 }] }])).toThrow(/ponto e vírgula/));
});
