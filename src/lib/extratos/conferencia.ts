import { centavos, movimento, nomeConfere, normalizar, type BancoLinha, type Natureza } from "./conciliacao";
import { chave, type LinhaFin } from "./planilha";

/**
 * Conferência da planilha financeira do cliente contra o extrato bancário.
 *
 * Princípios: nunca inventa nada e nunca decide sozinho o que é duvidoso.
 *  - "exata"  (automática): mesma data, mesmo valor e mesma natureza, 1 linha com 1 linha.
 *  - "soma", "desmembrada", "data", "valor" são SUGESTÕES: só valem depois que o usuário aceita.
 *  - O que não casa fica em `soPlanilha` (faltou no extrato) ou `soExtrato` (veio a mais no extrato).
 *  - Se houver mais de uma solução possível para a mesma sugestão (ambiguidade), não sugere nada.
 *  - Aplicação/resgate automático (movimento do próprio banco) fica de fora do casamento, salvo `incluirInternos`.
 */
export type MovExtrato = BancoLinha & { interno?: boolean };
export type TipoGrupo = "exata" | "soma" | "desmembrada" | "data" | "valor";
export type Grupo = {
  /** Estável entre sessões (depende só do conteúdo): é o que se guarda como decisão do usuário. */
  id: string;
  tipo: TipoGrupo;
  /** true = casamento automático (exata); false = sugestão que precisa de aceite. */
  auto: boolean;
  planilha: string[];
  extrato: string[];
  motivo: string;
  /** data: dias de diferença (extrato − planilha). */
  dias?: number;
  /** valor: extrato − planilha, em reais. */
  diferenca?: number;
};
export type Conferencia = {
  grupos: Grupo[];
  /** ids de linhas da planilha sem par no extrato (inclui as com erro de leitura). */
  soPlanilha: string[];
  /** ids de movimentos do extrato sem par na planilha. */
  soExtrato: string[];
  /** subconjunto de soExtrato que parece movimento interno (aplicação/resgate automático). */
  internos: string[];
  /** chave estável de cada linha da planilha (id → chave). */
  chaves: Record<string, string>;
};
export type Opcoes = { /** Chaves já calculadas sobre TODAS as linhas da planilha (estáveis mesmo que algumas sejam ignoradas). */ chaves?: Record<string, string>; toleranciaDias?: number; maxPartidas?: number; maxItensPorDia?: number; /** Por padrão aplicação/resgate automático NÃO entra no casamento (evita coincidência de valor). */ incluirInternos?: boolean };
export type Decisoes = { aceitas: string[]; recusadas: string[] };

const val = (c: number) => c / 100;
const diasEntre = (a: string, b: string) => Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 86_400_000);

/** Chave estável de cada linha: data|centavos|natureza|fornecedor|documento, com #n para linhas idênticas (n-ésima ocorrência). */
export function chavesLinhas(linhas: LinhaFin[]): Record<string, string> {
  const vistas = new Map<string, number>(), out: Record<string, string> = {};
  for (const l of linhas) {
    const base = `${l.data}|${centavos(l.valor ?? 0)}|${l.natureza}|${chave(l.fornecedor)}|${chave(l.documento)}`;
    const n = (vistas.get(base) ?? 0) + 1;
    vistas.set(base, n);
    out[l.id] = `${base}#${n}`;
  }
  return out;
}

/** Aplicação/resgate automático e afins: movimento do próprio banco, normalmente fora da planilha do cliente. */
export const ehMovimentoInterno = (m: MovExtrato): boolean => !!m.interno || /(aplicacao|resgate)\s+(automatic|aut\b|cdb|invest)/.test(normalizar(m.historico));

/** Todos os subconjuntos (tamanho min..max) cujos valores somam `alvo`; até `limite` soluções e `visitasMax` nós. */
function subconjuntos<T>(itens: T[], valorDe: (t: T) => number, alvo: number, min: number, max: number): T[][] {
  const ord = [...itens].sort((a, b) => valorDe(b) - valorDe(a));
  const achados: T[][] = [], escolhidos: T[] = [];
  let visitas = 0;
  const buscar = (i: number, restante: number) => {
    if (visitas++ > 200_000 || achados.length >= 50) return;
    if (restante === 0) { if (escolhidos.length >= min) achados.push([...escolhidos]); return; }
    if (escolhidos.length >= max) return;
    for (let j = i; j < ord.length; j++) {
      const v = valorDe(ord[j]!);
      if (v > restante) continue;
      escolhidos.push(ord[j]!);
      buscar(j + 1, restante - v);
      escolhidos.pop();
    }
  };
  buscar(0, alvo);
  return achados;
}

/** Escolhe a solução só se todas as encontradas forem equivalentes (mesmos valores); senão é ambíguo e devolve null. */
function solucaoUnica<T>(solucoes: T[][], valorDe: (t: T) => number): T[] | null {
  if (!solucoes.length) return null;
  const assinatura = (s: T[]) => s.map(valorDe).sort((a, b) => b - a).join(",");
  const primeira = assinatura(solucoes[0]!);
  return solucoes.every((s) => assinatura(s) === primeira) ? solucoes[0]! : null;
}

/** Valores "quase iguais": mesmos dígitos em outra ordem (troca de dígitos) ou diferença de até 1% (mínimo R$ 1,00). */
export function quaseIgual(a: number, b: number): boolean {
  const ca = centavos(a), cb = centavos(b);
  if (ca === cb) return false;
  const dig = (n: number) => String(n).split("").sort().join("");
  if (dig(ca) === dig(cb)) return true;
  return Math.abs(ca - cb) <= Math.max(100, Math.round(Math.max(ca, cb) * 0.01));
}

export function conferir(linhas: LinhaFin[], extrato: MovExtrato[], opcoes: Opcoes = {}): Conferencia {
  const tolerancia = opcoes.toleranciaDias ?? 3, maxPartidas = opcoes.maxPartidas ?? 6, maxItens = opcoes.maxItensPorDia ?? 24;
  const chaves = { ...chavesLinhas(linhas), ...(opcoes.chaves ?? {}) };
  const grupos: Grupo[] = [];
  const idGrupo = (tipo: TipoGrupo, p: string[], e: string[]) => `${tipo}|${p.map((id) => chaves[id]!).sort().join("+")}|${[...e].sort().join("+")}`;
  const juntar = (tipo: TipoGrupo, p: string[], e: string[], extra: Partial<Grupo> & { motivo: string }) => grupos.push({ id: idGrupo(tipo, p, e), tipo, auto: tipo === "exata", planilha: p, extrato: e, ...extra });

  type P = { l: LinhaFin; c: number };
  type B = { b: MovExtrato; c: number; nat: Natureza };
  // Só entra quem pode ser comparado: linha sem erro, com data e valor; movimento com data e um único lado preenchido.
  const ps: P[] = linhas.filter((l) => !l.erro && l.data && l.valor !== null).map((l) => ({ l, c: centavos(l.valor!) }));
  const bs: B[] = [];
  for (const b of extrato) { const m = movimento(b); if (b.data && m.valido && m.valor > 0 && (opcoes.incluirInternos || !ehMovimentoInterno(b))) bs.push({ b, c: centavos(m.valor), nat: m.natureza }); }
  const pLivres = new Set(ps.map((x) => x.l.id)), bLivres = new Set(bs.map((x) => x.b.id));
  const pPorId = new Map(ps.map((x) => [x.l.id, x])), bPorId = new Map(bs.map((x) => [x.b.id, x]));
  const livresP = () => ps.filter((x) => pLivres.has(x.l.id)), livresB = () => bs.filter((x) => bLivres.has(x.b.id));
  const usar = (pids: string[], bids: string[]) => { pids.forEach((id) => pLivres.delete(id)); bids.forEach((id) => bLivres.delete(id)); };

  // 1) Mesma data, valor e natureza; duplicados e dúvidas sempre exigem aceite.
  for (const p of livresP()) {
    const cand = livresB().filter((x) => x.b.data === p.l.data && x.c === p.c && x.nat === p.l.natureza);
    if (!cand.length) continue;
    const b = cand.find((x) => nomeConfere(x.b.historico, p.l.fornecedor) === true) ?? cand[0]!;
    const repetido = ps.filter((x) => x.l.data === p.l.data && x.c === p.c && x.l.natureza === p.l.natureza).length > 1
      || bs.filter((x) => x.b.data === p.l.data && x.c === p.c && x.nat === p.l.natureza).length > 1;
    const auto = !repetido && !(b.b.duvida && !b.b.conferido) && nomeConfere(b.b.historico, p.l.fornecedor) !== false;
    usar([p.l.id], [b.b.id]);
    juntar("exata", [p.l.id], [b.b.id], { auto, motivo: auto ? "Mesma data, valor e natureza." : "Mesma data, valor e natureza, mas há duplicidade, dúvida ou nome divergente. Confira antes de aceitar." });
  }

  // 2) Soma: várias linhas da planilha (mesmo dia e natureza) = 1 movimento do extrato.
  for (const x of livresB()) {
    if (!bLivres.has(x.b.id)) continue;
    const cand = livresP().filter((p) => p.l.data === x.b.data && p.l.natureza === x.nat && p.c < x.c);
    if (cand.length < 2 || cand.length > maxItens) continue;
    const sol = solucaoUnica(subconjuntos(cand, (p) => p.c, x.c, 2, maxPartidas), (p) => p.c);
    if (!sol) continue;
    const ids = sol.map((p) => p.l.id);
    usar(ids, [x.b.id]);
    juntar("soma", ids, [x.b.id], { motivo: `${ids.length} linhas da planilha somam este movimento do extrato.` });
  }

  // 3) Desmembrada: 1 linha da planilha = vários movimentos do extrato (mesmo dia e natureza), ex.: valor + tarifa.
  for (const p of livresP()) {
    if (!pLivres.has(p.l.id)) continue;
    const cand = livresB().filter((x) => x.b.data === p.l.data && x.nat === p.l.natureza && x.c < p.c);
    if (cand.length < 2 || cand.length > maxItens) continue;
    const sol = solucaoUnica(subconjuntos(cand, (x) => x.c, p.c, 2, maxPartidas), (x) => x.c);
    if (!sol) continue;
    const ids = sol.map((x) => x.b.id);
    usar([p.l.id], ids);
    juntar("desmembrada", [p.l.id], ids, { motivo: `Esta linha da planilha corresponde a ${ids.length} movimentos do extrato no mesmo dia.` });
  }

  // 4) Data diferente: mesmo valor e natureza, até `tolerancia` dias; só se houver um candidato mais próximo sem empate.
  for (const p of livresP()) {
    if (!pLivres.has(p.l.id)) continue;
    const cand = livresB().filter((x) => x.c === p.c && x.nat === p.l.natureza && Math.abs(diasEntre(p.l.data, x.b.data!)) <= tolerancia);
    if (!cand.length) continue;
    const menor = Math.min(...cand.map((x) => Math.abs(diasEntre(p.l.data, x.b.data!))));
    const proximos = cand.filter((x) => Math.abs(diasEntre(p.l.data, x.b.data!)) === menor);
    if (proximos.length !== 1) continue;
    const b = proximos[0]!, dias = diasEntre(p.l.data, b.b.data!);
    usar([p.l.id], [b.b.id]);
    juntar("data", [p.l.id], [b.b.id], { dias, motivo: `Mesmo valor, com ${Math.abs(dias)} dia(s) de diferença na data (planilha ${p.l.data}, extrato ${b.b.data}).` });
  }

  // 5) Valor diferente: no mesmo dia e natureza, par único cujo nome confere ou cujo valor é "quase igual" (troca de dígitos / ≤1%).
  for (const p of livresP()) {
    if (!pLivres.has(p.l.id)) continue;
    const mesmoDia = livresB().filter((x) => x.b.data === p.l.data && x.nat === p.l.natureza);
    const candidatos = mesmoDia.filter((x) => nomeConfere(x.b.historico, p.l.fornecedor) === true || quaseIgual(p.l.valor!, val(x.c)));
    if (candidatos.length !== 1) continue;
    const b = candidatos[0]!;
    // o movimento também não pode ser o único candidato razoável de outra linha da planilha
    const rivais = livresP().filter((o) => o.l.id !== p.l.id && o.l.data === b.b.data && o.l.natureza === b.nat && (nomeConfere(b.b.historico, o.l.fornecedor) === true || quaseIgual(o.l.valor!, val(b.c))));
    if (rivais.length) continue;
    const diferenca = Math.round((val(b.c) - p.l.valor!) * 100) / 100;
    usar([p.l.id], [b.b.id]);
    juntar("valor", [p.l.id], [b.b.id], { diferenca, motivo: `Mesmo dia, mas o valor difere em ${Math.abs(diferenca).toFixed(2).replace(".", ",")} (planilha ${p.l.valor!.toFixed(2).replace(".", ",")}, extrato ${val(b.c).toFixed(2).replace(".", ",")}).` });
  }

  const soPlanilha = linhas.filter((l) => !pPorId.has(l.id) || pLivres.has(l.id)).map((l) => l.id);
  const soExtrato = extrato.filter((b) => !bPorId.has(b.id) || bLivres.has(b.id));
  return { grupos, soPlanilha, soExtrato: soExtrato.map((b) => b.id), internos: soExtrato.filter(ehMovimentoInterno).map((b) => b.id), chaves };
}

export type EstadoLinha = "conferida" | "aceita" | "sugerida" | "recusada" | "sem-extrato";
export type StatusLinha = { estado: EstadoLinha; grupo?: Grupo };

/** Estado final de cada linha da planilha, aplicando as decisões do usuário às sugestões. */
export function statusPlanilha(conf: Conferencia, dec: Decisoes): Record<string, StatusLinha> {
  const aceitas = new Set(dec.aceitas), recusadas = new Set(dec.recusadas), out: Record<string, StatusLinha> = {};
  for (const id of conf.soPlanilha) out[id] = { estado: "sem-extrato" };
  for (const g of conf.grupos) {
    const estado: EstadoLinha = g.auto ? "conferida" : aceitas.has(g.id) ? "aceita" : recusadas.has(g.id) ? "recusada" : "sugerida";
    for (const id of g.planilha) out[id] = { estado, grupo: g };
  }
  return out;
}

/** Movimentos do extrato sem par: os que sobraram + os de sugestões recusadas. Os internos vêm separados. */
export function extratoSemPar(conf: Conferencia, dec: Decisoes): { ids: string[]; internos: string[] } {
  const recusadas = new Set(dec.recusadas);
  const volta = conf.grupos.filter((g) => recusadas.has(g.id)).flatMap((g) => g.extrato);
  const internos = new Set(conf.internos);
  const todos = [...conf.soExtrato, ...volta];
  return { ids: todos.filter((id) => !internos.has(id)), internos: todos.filter((id) => internos.has(id)) };
}

/** Totais para o usuário bater a conferência: o que a planilha tem, o que foi conferido, o que faltou. */
export function resumo(conf: Conferencia, linhas: LinhaFin[], extrato: MovExtrato[], dec: Decisoes) {
  const st = statusPlanilha(conf, dec), porId = new Map(linhas.map((l) => [l.id, l]));
  const soma = (ids: string[]) => ids.reduce((s, id) => s + centavos(porId.get(id)?.valor ?? 0), 0) / 100;
  const ids = (e: EstadoLinha[]) => Object.entries(st).filter(([, s]) => e.includes(s.estado)).map(([id]) => id);
  const conferidas = ids(["conferida", "aceita"]), sugeridas = ids(["sugerida"]), faltam = ids(["sem-extrato", "recusada"]);
  const sem = extratoSemPar(conf, dec), extratoPorId = new Map(extrato.map((b) => [b.id, b]));
  const somaExtrato = (xs: string[]) => xs.reduce((s, id) => { const b = extratoPorId.get(id); return s + (b ? centavos(movimento(b).valor) : 0); }, 0) / 100;
  return {
    conferidas: { qtd: conferidas.length, valor: soma(conferidas) },
    sugeridas: { qtd: sugeridas.length, valor: soma(sugeridas) },
    soPlanilha: { qtd: faltam.length, valor: soma(faltam) },
    soExtrato: { qtd: sem.ids.length, valor: somaExtrato(sem.ids) },
    internos: { qtd: sem.internos.length, valor: somaExtrato(sem.internos) },
  };
}

/** Mês ("aaaa-mm") em que cai a maior parte das linhas da planilha; null se não houver linhas datadas ou se houver empate. */
export function mesPredominante(linhas: Pick<LinhaFin, "data">[]): string | null {
  const cont = new Map<string, number>();
  for (const l of linhas) if (l.data) cont.set(l.data.slice(0, 7), (cont.get(l.data.slice(0, 7)) ?? 0) + 1);
  const ord = [...cont.entries()].sort((a, b) => b[1] - a[1]);
  return ord.length && (ord.length === 1 || ord[0]![1] > ord[1]![1]) ? ord[0]![0] : null;
}
