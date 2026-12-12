import { describe, expect, it } from "vitest";
import type { BancoLinha } from "@/lib/extratos/conciliacao";
import type { LinhaFin } from "@/lib/extratos/planilha";
import { chavesLinhas, conferir, ehMovimentoInterno, extratoSemPar, mesPredominante, quaseIgual, resumo, statusPlanilha, type MovExtrato } from "@/lib/extratos/conferencia";

let n = 0;
const lin = (data: string, valor: number, fornecedor = "", o: Partial<LinhaFin> = {}): LinhaFin => ({ id: `p${++n}`, linha: n + 1, data, valor, juros: 0, desconto: 0, natureza: "pagamento", fornecedor, documento: "", categoria: "CAT", historico: "", forma: "", erro: "", ...o });
const ext = (data: string, valor: number, historico = "PGTO BOLETO", o: Partial<BancoLinha> & { interno?: boolean } = {}): MovExtrato => ({ id: `b${++n}`, data, credito: valor > 0 ? valor : null, debito: valor < 0 ? -valor : null, historico, documento: "", ...o });
const grupo = (r: ReturnType<typeof conferir>, tipo: string) => r.grupos.filter((g) => g.tipo === tipo);

describe("conferência — casamento exato (automático)", () => {
  it("mesma data, valor e natureza: conferida automaticamente", () => {
    const p = lin("2026-09-10", 100), b = ext("2026-09-10", -100);
    const r = conferir([p], [b]);
    expect(r.grupos).toHaveLength(1);
    expect(r.grupos[0]).toMatchObject({ tipo: "exata", auto: true, planilha: [p.id], extrato: [b.id] });
    expect(r.soPlanilha).toEqual([]); expect(r.soExtrato).toEqual([]);
  });
  it("natureza diferente não casa (pagamento × crédito)", () => {
    const r = conferir([lin("2026-09-10", 100)], [ext("2026-09-10", 100)]);
    expect(r.grupos).toHaveLength(0); expect(r.soPlanilha).toHaveLength(1); expect(r.soExtrato).toHaveLength(1);
  });
  it("recebimento casa com crédito", () => {
    const p = lin("2026-09-10", 55.5, "CLIENTE", { natureza: "recebimento" });
    expect(conferir([p], [ext("2026-09-10", 55.5)]).grupos[0]).toMatchObject({ tipo: "exata", planilha: [p.id] });
  });
  it("valor ou data diferentes não casam como exata", () => {
    expect(grupo(conferir([lin("2026-09-10", 100)], [ext("2026-09-10", -100.01)]), "exata")).toHaveLength(0);
    expect(grupo(conferir([lin("2026-09-10", 100)], [ext("2026-09-11", -100)]), "exata")).toHaveLength(0);
  });
  it("lançamentos repetidos iguais nos dois lados: pares 1 a 1", () => {
    const r = conferir([lin("2026-09-10", 150), lin("2026-09-10", 150)], [ext("2026-09-10", -150), ext("2026-09-10", -150)]);
    expect(grupo(r, "exata")).toHaveLength(2); expect(r.soPlanilha).toEqual([]); expect(r.soExtrato).toEqual([]);
    expect(r.grupos.every((g) => !g.auto)).toBe(true);
  });
  it("2 iguais na planilha e 1 no extrato: 1 conferida e 1 falta (não inventa o segundo)", () => {
    const r = conferir([lin("2026-09-10", 150), lin("2026-09-10", 150)], [ext("2026-09-10", -150)]);
    expect(grupo(r, "exata")).toHaveLength(1); expect(r.soPlanilha).toHaveLength(1);
    expect(r.grupos[0]?.auto).toBe(false);
  });
  it("1 na planilha e 2 iguais no extrato: 1 conferida e 1 vem a mais", () => {
    const r = conferir([lin("2026-09-10", 150)], [ext("2026-09-10", -150), ext("2026-09-10", -150)]);
    expect(grupo(r, "exata")).toHaveLength(1); expect(r.soExtrato).toHaveLength(1);
    expect(r.grupos[0]?.auto).toBe(false);
  });
  it("com repetidos de nomes diferentes, o nome no histórico escolhe o par", () => {
    const a = lin("2026-09-10", 80, "ALFA COMERCIAL LTDA"), z = lin("2026-09-10", 80, "ZETA SERVICOS LTDA");
    const bz = ext("2026-09-10", -80, "PIX NOME: ZETA SERVICOS LTDA"), ba = ext("2026-09-10", -80, "PIX NOME: ALFA COMERCIAL LTDA");
    const r = conferir([a, z], [bz, ba]);
    expect(r.grupos.find((g) => g.planilha[0] === a.id)?.extrato).toEqual([ba.id]);
    expect(r.grupos.find((g) => g.planilha[0] === z.id)?.extrato).toEqual([bz.id]);
  });
  it("linhas com erro e movimentos inválidos não são comparados (vão para as sobras)", () => {
    const ruim = lin("", 100, "X", { erro: "Data inválida" }), duplo = ext("2026-09-10", 0, "X", { credito: 10, debito: 10 });
    const r = conferir([ruim], [duplo]);
    expect(r.grupos).toHaveLength(0); expect(r.soPlanilha).toEqual([ruim.id]); expect(r.soExtrato).toEqual([duplo.id]);
  });
  it("dúvida não conferida no extrato exige aceite", () => {
    const r = conferir([lin("2026-09-10", 100)], [ext("2026-09-10", -100, "PGTO", { duvida: "Valor incerto", conferido: false })]);
    expect(r.grupos[0]?.auto).toBe(false);
  });
  it("nome divergente exige aceite mesmo com data e valor iguais", () => {
    const r = conferir([lin("2026-09-10", 100, "ALFA")], [ext("2026-09-10", -100, "PIX ZETA")]);
    expect(r.grupos[0]?.auto).toBe(false);
  });
});

describe("conferência — soma (várias linhas da planilha = 1 movimento)", () => {
  it("4 linhas do mesmo dia somam 1 PIX: sugestão, não automática", () => {
    const ps = [lin("2026-09-03", 2525), lin("2026-09-03", 2525), lin("2026-09-03", 87390.5), lin("2026-09-03", 87390.5)];
    const b = ext("2026-09-03", -179831, "PIX");
    const r = conferir(ps, [b]);
    expect(r.grupos).toHaveLength(1);
    expect(r.grupos[0]).toMatchObject({ tipo: "soma", auto: false, extrato: [b.id] });
    expect(r.grupos[0]!.planilha.sort()).toEqual(ps.map((p) => p.id).sort());
  });
  it("não mistura dias nem naturezas", () => {
    const r = conferir([lin("2026-09-03", 60), lin("2026-09-04", 40), lin("2026-09-03", 40, "X", { natureza: "recebimento" })], [ext("2026-09-03", -100)]);
    expect(r.grupos).toHaveLength(0);
  });
  it("ambíguo (valores diferentes que fecham a mesma soma): não sugere nada", () => {
    const r = conferir([lin("2026-09-03", 100), lin("2026-09-03", 50), lin("2026-09-03", 70), lin("2026-09-03", 80)], [ext("2026-09-03", -150)]);
    expect(grupo(r, "soma")).toHaveLength(0);
  });
  it("equivalentes (mesmos valores) não são ambíguos: usa os primeiros", () => {
    const r = conferir([lin("2026-09-03", 100), lin("2026-09-03", 50), lin("2026-09-03", 50)], [ext("2026-09-03", -150)]);
    expect(grupo(r, "soma")).toHaveLength(1);
  });
  it("linha já conferida na exata não é reaproveitada na soma", () => {
    const a = lin("2026-09-03", 100), b = lin("2026-09-03", 50), c = lin("2026-09-03", 30);
    const r = conferir([a, b, c], [ext("2026-09-03", -100), ext("2026-09-03", -80)]);
    expect(grupo(r, "exata")).toHaveLength(1);
    expect(grupo(r, "soma")[0]?.planilha.sort()).toEqual([b.id, c.id].sort());
  });
});

describe("conferência — desmembrada (1 linha da planilha = vários movimentos)", () => {
  it("5 débitos iguais de capitalização = 1 linha", () => {
    const p = lin("2026-09-17", 1102.4, "CAPITALIZACAO");
    const bs = Array.from({ length: 5 }, () => ext("2026-09-17", -220.48, "CAPITALIZACAO RG"));
    const r = conferir([p], bs);
    expect(r.grupos[0]).toMatchObject({ tipo: "desmembrada", auto: false, planilha: [p.id] });
    expect(r.grupos[0]!.extrato).toHaveLength(5); expect(r.soExtrato).toEqual([]);
  });
  it("valor + tarifa no mesmo dia (câmbio): 1 linha = 2 movimentos", () => {
    const p = lin("2026-09-30", 12139.86, "FORNECEDOR CAMBIO");
    const cambio = ext("2026-09-30", -11959.86, "DEBITO OPERACAO CAMBIO"), tarifa = ext("2026-09-30", -180, "DEB TARIF CAMBIO"), outro = ext("2026-09-30", -3324.87, "DARF");
    const r = conferir([p], [cambio, tarifa, outro]);
    expect(r.grupos[0]).toMatchObject({ tipo: "desmembrada" });
    expect(r.grupos[0]!.extrato.sort()).toEqual([cambio.id, tarifa.id].sort());
    expect(r.soExtrato).toEqual([outro.id]);
  });
  it("só junta movimentos do MESMO dia (3 num dia + 2 no dia seguinte não formam a linha)", () => {
    const p = lin("2026-09-17", 1102.4, "CAPITALIZACAO");
    const bs = [...Array.from({ length: 3 }, () => ext("2026-09-17", -220.48)), ...Array.from({ length: 2 }, () => ext("2026-09-18", -220.48))];
    const r = conferir([p], bs);
    expect(grupo(r, "desmembrada")).toHaveLength(0); expect(r.soPlanilha).toEqual([p.id]); expect(r.soExtrato).toHaveLength(5);
  });
  it("só junta movimentos da MESMA natureza (um crédito não completa um débito)", () => {
    const p = lin("2026-09-17", 300), r = conferir([p], [ext("2026-09-17", -200), ext("2026-09-17", 100)]);
    expect(r.grupos).toHaveLength(0);
  });
  it("duas linhas disputando a mesma tarifa: cada movimento é usado uma só vez", () => {
    const p1 = lin("2026-09-30", 1180), p2 = lin("2026-09-30", 2180);
    const r = conferir([p1, p2], [ext("2026-09-30", -1000), ext("2026-09-30", -180), ext("2026-09-30", -2000)]);
    const usados = r.grupos.flatMap((g) => g.extrato);
    expect(new Set(usados).size).toBe(usados.length);
  });
});

describe("conferência — data diferente", () => {
  it("mesmo valor com 3 dias de diferença (fim de semana): sugestão com os dias", () => {
    const p = lin("2026-09-21", 380), b = ext("2026-09-18", -380, "PIX");
    const r = conferir([p], [b]);
    expect(r.grupos[0]).toMatchObject({ tipo: "data", auto: false, dias: -3, planilha: [p.id], extrato: [b.id] });
  });
  it("além da tolerância não sugere", () => expect(conferir([lin("2026-09-21", 380)], [ext("2026-09-16", -380)]).grupos).toHaveLength(0));
  it("tolerância configurável", () => expect(conferir([lin("2026-09-21", 380)], [ext("2026-09-16", -380)], { toleranciaDias: 5 }).grupos).toHaveLength(1));
  it("empate de proximidade: não escolhe", () => expect(conferir([lin("2026-09-20", 380)], [ext("2026-09-19", -380), ext("2026-09-21", -380)]).grupos).toHaveLength(0));
  it("prefere o mais próximo", () => {
    const perto = ext("2026-09-19", -380), longe = ext("2026-09-17", -380);
    expect(conferir([lin("2026-09-20", 380)], [longe, perto]).grupos[0]!.extrato).toEqual([perto.id]);
  });
  it("não rouba o movimento de um casamento exato", () => {
    const a = lin("2026-09-20", 380), b = lin("2026-09-18", 380), m = ext("2026-09-18", -380);
    const r = conferir([a, b], [m]);
    expect(r.grupos).toHaveLength(1); expect(r.grupos[0]).toMatchObject({ tipo: "exata", planilha: [b.id] }); expect(r.soPlanilha).toEqual([a.id]);
  });
});

describe("conferência — valor diferente (valor incorreto)", () => {
  it("troca de dígitos (524,26 × 524,62) no mesmo dia: sugere", () => {
    const p = lin("2026-09-11", 524.26), b = ext("2026-09-11", -524.62);
    const r = conferir([p], [b]);
    expect(r.grupos[0]).toMatchObject({ tipo: "valor", auto: false, diferenca: 0.36 });
  });
  it("mesmo dia e nome do fornecedor no histórico, valor bem diferente: sugere", () => {
    const r = conferir([lin("2026-09-11", 800, "PORTAS AUTOMATICAS LTDA")], [ext("2026-09-11", -250, "PIX NOME: PORTAS AUTOMATICAS")]);
    expect(r.grupos[0]).toMatchObject({ tipo: "valor", diferenca: -550 });
  });
  it("sem nome nem valor parecido: não adivinha", () => expect(conferir([lin("2026-09-11", 800, "ALFA")], [ext("2026-09-11", -250, "PIX NOME: OUTRA PESSOA")]).grupos).toHaveLength(0));
  it("dois candidatos plausíveis: não escolhe", () => expect(conferir([lin("2026-09-11", 524.26)], [ext("2026-09-11", -524.62), ext("2026-09-11", -526)]).grupos).toHaveLength(0));
  it("movimento disputado por duas linhas plausíveis: não sugere", () => expect(conferir([lin("2026-09-11", 524.26), lin("2026-09-11", 524.62, "OUTRO")], [ext("2026-09-11", -526)]).grupos).toHaveLength(0));
  it("quaseIgual", () => { expect(quaseIgual(524.26, 524.62)).toBe(true); expect(quaseIgual(100, 100)).toBe(false); expect(quaseIgual(1000, 1009)).toBe(true); expect(quaseIgual(1000, 1500)).toBe(false); });
});

describe("conferência — sobras e movimentos internos", () => {
  it("planilha sem par e extrato sem par aparecem nas sobras", () => {
    const p = lin("2026-09-10", 10), b = ext("2026-09-12", -999.99, "TARIFA");
    const r = conferir([p], [b]);
    expect(r.soPlanilha).toEqual([p.id]); expect(r.soExtrato).toEqual([b.id]);
  });
  it("aplicação e resgate automático são marcados como internos", () => {
    const a = ext("2026-09-10", -500, "APLICACAO AUTOMATICA CDB"), c = ext("2026-09-10", 90, "RESGATE AUTOMATICO CDB"), t = ext("2026-09-10", -3.2, "TARIFA PIX"), i = ext("2026-09-10", -1, "QUALQUER", { interno: true });
    const r = conferir([], [a, c, t, i]);
    expect(r.internos.sort()).toEqual([a.id, c.id, i.id].sort());
    expect(ehMovimentoInterno(t)).toBe(false);
    expect(extratoSemPar(r, { aceitas: [], recusadas: [] })).toEqual({ ids: [t.id], internos: expect.arrayContaining([a.id, c.id, i.id]) });
  });
  it("movimento interno não casa por coincidência de valor (padrão) — só com incluirInternos", () => {
    const p = lin("2026-09-10", 500), b = ext("2026-09-10", -500, "APLICACAO AUTOMATICA CDB");
    const r = conferir([p], [b]);
    expect(r.grupos).toHaveLength(0); expect(r.soPlanilha).toEqual([p.id]); expect(r.internos).toEqual([b.id]);
    expect(conferir([p], [b], { incluirInternos: true }).grupos).toHaveLength(1);
  });
  it("movimento interno não entra em soma de sugestão", () => {
    const r = conferir([lin("2026-09-10", 600)], [ext("2026-09-10", -500), ext("2026-09-10", -100, "APLICACAO AUTOMATICA CDB")]);
    expect(r.grupos).toHaveLength(0);
  });
  it("planilha vazia e extrato vazio", () => expect(conferir([], [])).toMatchObject({ grupos: [], soPlanilha: [], soExtrato: [] }));
});

describe("conferência — decisões do usuário", () => {
  const cenario = () => {
    const ps = [lin("2026-09-03", 60), lin("2026-09-03", 40), lin("2026-09-05", 25)];
    const bs = [ext("2026-09-03", -100), ext("2026-09-05", -25), ext("2026-09-07", -8, "TARIFA")];
    return { ps, bs, r: conferir(ps, bs) };
  };
  it("exata é conferida sem decisão; sugestão fica 'sugerida'", () => {
    const { ps, r } = cenario();
    const st = statusPlanilha(r, { aceitas: [], recusadas: [] });
    expect(st[ps[2]!.id]?.estado).toBe("conferida"); expect(st[ps[0]!.id]?.estado).toBe("sugerida"); expect(st[ps[1]!.id]?.estado).toBe("sugerida");
  });
  it("aceitar torna conferida; recusar devolve para 'faltam' e libera o movimento", () => {
    const { ps, bs, r } = cenario();
    const g = r.grupos.find((x) => x.tipo === "soma")!;
    expect(statusPlanilha(r, { aceitas: [g.id], recusadas: [] })[ps[0]!.id]?.estado).toBe("aceita");
    const rec = statusPlanilha(r, { aceitas: [], recusadas: [g.id] });
    expect(rec[ps[0]!.id]?.estado).toBe("recusada");
    expect(extratoSemPar(r, { aceitas: [], recusadas: [g.id] }).ids.sort()).toEqual([bs[0]!.id, bs[2]!.id].sort());
  });
  it("o id do grupo é estável: mesmo conteúdo em outra ordem/ids de linha gera o mesmo id", () => {
    const a = lin("2026-09-03", 60, "F"), b = lin("2026-09-03", 40, "F"), m = ext("2026-09-03", -100);
    const id1 = conferir([a, b], [m]).grupos[0]!.id;
    const a2 = lin("2026-09-03", 60, "F"), b2 = lin("2026-09-03", 40, "F");
    expect(conferir([b2, a2], [m]).grupos[0]!.id).toBe(id1);
  });
  it("chaves de linhas idênticas recebem #1, #2", () => {
    const x = lin("2026-09-03", 10, "F"), y = lin("2026-09-03", 10, "F");
    const k = chavesLinhas([x, y]);
    expect(k[x.id]!.endsWith("#1")).toBe(true); expect(k[y.id]!.endsWith("#2")).toBe(true);
  });
  it("resumo: totais por situação", () => {
    const { ps, bs, r } = cenario();
    const s = resumo(r, ps, bs, { aceitas: [], recusadas: [] });
    expect(s.conferidas).toEqual({ qtd: 1, valor: 25 }); expect(s.sugeridas).toEqual({ qtd: 2, valor: 100 });
    expect(s.soPlanilha.qtd).toBe(0); expect(s.soExtrato).toEqual({ qtd: 1, valor: 8 });
  });
});

describe("conferência — chaves externas", () => {
  it("chaves calculadas sobre todas as linhas mantêm a numeração mesmo com linhas ignoradas", () => {
    const x = lin("2026-09-03", 10, "F"), y = lin("2026-09-03", 10, "F"), m = ext("2026-09-03", -10);
    const todas = chavesLinhas([x, y]);
    const r = conferir([y], [m], { chaves: todas });
    expect(r.chaves[y.id]!.endsWith("#2")).toBe(true);
    expect(r.grupos[0]!.id).toContain("#2");
  });
});

describe("conferência — mês predominante", () => {
  it("escolhe o mês com mais linhas", () => expect(mesPredominante([{ data: "2026-09-03" }, { data: "2026-09-20" }, { data: "2026-10-01" }])).toBe("2026-09"));
  it("empate ou sem datas: null", () => { expect(mesPredominante([{ data: "2026-09-03" }, { data: "2026-10-01" }])).toBeNull(); expect(mesPredominante([{ data: "" }])).toBeNull(); expect(mesPredominante([])).toBeNull(); });
});

describe("conferência — robustez", () => {
  it("muitas linhas no mesmo dia não travam (limite de itens)", () => {
    const ps = Array.from({ length: 60 }, (_, i) => lin("2026-09-03", 10 + i)), t0 = Date.now();
    conferir(ps, [ext("2026-09-03", -9999)]);
    expect(Date.now() - t0).toBeLessThan(2000);
  });
  it("é determinística: duas execuções dão o mesmo resultado", () => {
    const ps = [lin("2026-09-03", 60), lin("2026-09-03", 40), lin("2026-09-04", 5)], bs = [ext("2026-09-03", -100), ext("2026-09-04", -5)];
    expect(JSON.stringify(conferir(ps, bs))).toBe(JSON.stringify(conferir(ps, bs)));
  });
  it("cada linha da planilha e cada movimento aparece em no máximo um grupo", () => {
    const ps = [lin("2026-09-03", 60), lin("2026-09-03", 40), lin("2026-09-03", 100), lin("2026-09-04", 7)], bs = [ext("2026-09-03", -100), ext("2026-09-03", -100), ext("2026-09-04", -7.07)];
    const r = conferir(ps, bs);
    const p = r.grupos.flatMap((g) => g.planilha), e = r.grupos.flatMap((g) => g.extrato);
    expect(new Set(p).size).toBe(p.length); expect(new Set(e).size).toBe(e.length);
  });
});
