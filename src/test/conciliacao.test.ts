import { describe, expect, it } from "vitest";
import { conciliar, contas, gerarTxt, mapear, type BancoLinha, type ClienteLinha } from "@/lib/extratos/conciliacao";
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