import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { lerOfx, compararOfx } from "@/lib/extratos/ofx";
import { conciliar, montarHistorico, semCadastro, type BancoLinha, type ClienteLinha } from "@/lib/extratos/conciliacao";
const ofx = lerOfx(readFileSync("src/test/fixtures/banrisul-set26.ofx", "latin1"));
const c: ClienteLinha = { id:"c", linha:2, data:"2026-08-03", valor:100, natureza:"pagamento", historico:"NF", classificacao:"Compra", entidade:"Gala Comércio de Veículos", documento:"10", erro:"" };
const b = (id: string, h: string): BancoLinha => ({ id, data:"2026-08-03", debito:100, credito:null, historico:h, documento:"" });
describe("OFX", () => {
  it("lê as 95 transações do Banrisul", () => expect(ofx.transacoes.length).toBe(95));
  it("lê valor e data exatos", () => expect(ofx.transacoes[1]).toMatchObject({ data:"2026-09-01", valor:-320, memo:"ESG REVESTIMENTO EM METAIS LTDA" }));
  it("lê período e conta", () => expect([ofx.inicio, ofx.fim, ofx.conta]).toEqual(["2026-09-01","2026-09-30","00620615934805"]));
  it("aponta lançamento faltando no PDF", () => expect(compararOfx([{data:"2026-09-01",credito:3000,debito:null}], ofx.transacoes.slice(0,2)).soNoOfx.map(t=>t.valor)).toEqual([-320]));
  it("aponta lançamento que não está no OFX", () => expect(compararOfx([{data:"2026-09-01",credito:9,debito:null}], []).soNoExtrato.length).toBe(1));
});
describe("Conciliação por fornecedor", () => {
  it("nome desempata duplicados mas exige revisão", () => { const r = conciliar([b("b","PIX GALA COMERCIO"), b("b2","PIX OUTRO")], [c, {...c,id:"c2",entidade:"Outro Fornecedor"}]); expect(r["b"]?.clienteId).toBe("c"); expect(r["b"]?.confirmado).toBe(false); });
  it("nome diferente concilia mas pede revisão", () => expect(conciliar([b("b","PIX XPTO")],[c])["b"]).toMatchObject({ clienteId:"c", confirmado:false }));
  it("nome igual confirma", () => expect(conciliar([b("b","PIX GALA COMERCIO DE VEICULOS")],[c])["b"]?.confirmado).toBe(true));
  it("planilha só de pagamentos não concilia recebimentos", () => expect(conciliar([{...b("b","x"),debito:null,credito:100}],[{...c,natureza:"recebimento"}],"pagamento")["b"]?.clienteId).toBeUndefined());
});
describe("Histórico e cadastros", () => {
  it("monta histórico pelo modelo", () => expect(montarHistorico("PAGTO NF {documento} - {fornecedor}", { historico:"", entidade:"Gala", documento:"10", classificacao:"", data:"2026-08-03", valor:1 })).toBe("PAGTO NF 10 - Gala"));
  it("avisa classificação sem cadastro", () => expect(semCadastro([c],[],[]).classificacoes).toEqual(["Compra (pagamento)"]));
  it("avisa fornecedor sem cadastro", () => expect(semCadastro([c],[{classificacao:"compra",natureza:"pagamento",usar_entidade:true,conta_contrapartida:""}],[]).entidades).toEqual(["Gala Comércio de Veículos"]));
});
