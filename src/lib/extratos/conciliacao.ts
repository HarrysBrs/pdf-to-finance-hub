import * as XLSX from "xlsx";
import { parseValor, dataBR } from "./format";

export type Natureza = "pagamento" | "recebimento";
export type ClienteLinha = { id: string; linha: number; data: string; valor: number | null; natureza: Natureza; historico: string; classificacao: string; entidade: string; documento: string; erro: string };
export type BancoLinha = { id: string; data: string | null; credito: number | null; debito: number | null; historico: string; documento: string; duvida?: string | null; conferido?: boolean };
export type Mapa = Record<"data" | "valor" | "historico" | "classificacao" | "entidade" | "documento", string>;
export type Decisao = { clienteId?: string | undefined; fonte: "cliente" | "extrato"; confirmado: boolean; classificacao: string; entidade: string; documento: string; historico: string; debito: string; credito: string };
export type Sessao = { arquivo: string; clientes: ClienteLinha[]; decisoes: Record<string, Decisao>; extras: Record<string, "ignorar" | undefined>; campos: string[]; modelo?: string | undefined; escopo?: "ambos" | Natureza | undefined };
export type Regra = { classificacao: string; natureza: string; conta_contrapartida: string; usar_entidade: boolean };
export type Entidade = { nome: string; conta_contabil: string };
export const normalizar = (s: string) => s.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const centavos = (n: number) => Math.round(n * 100);

export async function lerPlanilha(file: File) {
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
  return wb.SheetNames.flatMap((nome) => { const ws = wb.Sheets[nome]; return ws ? [{ nome, linhas: XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "", blankrows: true }) }] : []; });
}
export function dataPlanilha(v: unknown): string {
  if (v instanceof Date && !isNaN(v.getTime())) return `${v.getFullYear()}-${String(v.getMonth()+1).padStart(2,"0")}-${String(v.getDate()).padStart(2,"0")}`;
  if (typeof v === "number") { const d = XLSX.SSF.parse_date_code(v); return d ? `${d.y}-${String(d.m).padStart(2,"0")}-${String(d.d).padStart(2,"0")}` : ""; }
  const s = String(v ?? "").trim();
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  const iso = m ? `${m[3]}-${m[2]}-${m[1]}` : /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
  const d = new Date(`${iso}T12:00:00Z`);
  return !isNaN(d.getTime()) && d.toISOString().slice(0,10) === iso ? iso : "";
}
export function mapear(linhas: unknown[][], cabecalho: number, mapa: Mapa, modo: "pagamento" | "recebimento" | "sinal"): ClienteLinha[] {
  return linhas.slice(cabecalho+1).flatMap((r, i) => {
    if (r.every((v) => v === "" || v === null || v === undefined)) return [];
    const get = (k: keyof Mapa) => mapa[k] === "" ? "" : r[Number(mapa[k])];
    const data = dataPlanilha(get("data"));
    const raw = get("valor");
    const v = typeof raw === "number" ? raw : parseValor(String(raw ?? ""));
    const valor = v !== null && Number.isFinite(v) ? Math.abs(v) : null;
    return [{ id: `cliente-${i+cabecalho+2}`, linha: i+cabecalho+2, data, valor, natureza: (modo === "sinal" ? (v !== null && v < 0 ? "pagamento" : "recebimento") : modo) as Natureza, historico: String(get("historico") ?? ""), classificacao: String(get("classificacao") ?? ""), entidade: String(get("entidade") ?? ""), documento: String(get("documento") ?? ""), erro: [!data && "Data inválida", (valor === null || valor === 0) && "Valor inválido ou zero"].filter(Boolean).join("; ") }];
  });
}
export function movimento(l: BancoLinha) {
  const credito = l.credito ?? 0, debito = l.debito ?? 0;
  return { valor: credito > 0 ? credito : debito, natureza: (credito > 0 ? "recebimento" : "pagamento") as Natureza, valido: (credito > 0) !== (debito > 0) && credito >= 0 && debito >= 0 };
}
const GENERICOS = new Set(["ltda", "me", "epp", "eireli", "comercio", "industria", "servicos", "com", "ind", "de", "da", "do", "dos", "das", "e", "sa", "s/a", "cia"]);
/** true/false se o nome do fornecedor/cliente aparece no histórico do banco; null quando não há nome. */
export function nomeConfere(historicoBanco: string, entidade: string): boolean | null {
  const palavras = normalizar(entidade).split(/[^a-z0-9]+/).filter((p) => p.length >= 3 && !GENERICOS.has(p));
  if (!palavras.length) return null;
  const h = ` ${normalizar(historicoBanco).replace(/[^a-z0-9]+/g, " ")} `;
  return palavras.some((p) => h.includes(` ${p} `));
}
/** Concilia por data + valor + natureza. O nome serve só para desempatar e alertar (exige revisão). */
export function conciliar(banco: BancoLinha[], clientes: ClienteLinha[], escopo: Escopo = "ambos"): Record<string, Decisao> {
  const keyBanco = (b: BancoLinha) => { const m = movimento(b); return `${b.data}|${centavos(m.valor)}|${m.natureza}`; };
  const keyCliente = (c: ClienteLinha) => `${c.data}|${centavos(c.valor ?? 0)}|${c.natureza}`;
  const decisoes: Record<string, Decisao> = {};
  for (const b of banco) {
    const foraEscopo = escopo !== "ambos" && movimento(b).natureza !== escopo;
    let candidatos = foraEscopo ? [] : clientes.filter((c) => !c.erro && keyCliente(c) === keyBanco(b));
    const irmaos = banco.filter((x) => keyBanco(x) === keyBanco(b));
    let desempate = false;
    if (candidatos.length > 1 || irmaos.length > 1) {
      const meus = candidatos.filter((c) => nomeConfere(b.historico, c.entidade) === true);
      const outros = irmaos.filter((x) => x.id !== b.id && meus.some((c) => nomeConfere(x.historico, c.entidade) === true));
      candidatos = meus.length === 1 && !outros.length ? meus : [];
      desempate = true;
    }
    const c = candidatos.length === 1 && movimento(b).valido ? candidatos[0] : undefined;
    const nomeOk = c ? nomeConfere(b.historico, c.entidade) !== false : false;
    decisoes[b.id] = { clienteId: c?.id, fonte: c ? "cliente" : "extrato", confirmado: !!c && !desempate && nomeOk && !(b.duvida && !b.conferido), classificacao: c?.classificacao ?? "", entidade: c?.entidade ?? "", documento: c?.documento ?? b.documento, historico: c?.historico ?? b.historico, debito: "", credito: "" };
  }
  return decisoes;
}
export type Escopo = "ambos" | Natureza;
export type DadosHistorico = { historico: string; entidade: string; documento: string; classificacao: string; data: string; valor: number };
export const CAMPOS_HISTORICO = { historico: "histórico", fornecedor: "fornecedor", documento: "documento", classificacao: "classificação", data: "data", valor: "valor" } as const;
/** Monta o histórico pelo modelo, ex.: "PAGTO NF {documento} - {fornecedor}". Campo vazio some sem deixar sobra. */
export function montarHistorico(modelo: string, d: DadosHistorico) {
  const v: Record<string, string> = { historico: d.historico, fornecedor: d.entidade, documento: d.documento, classificacao: d.classificacao, data: d.data ? `${d.data.slice(8, 10)}/${d.data.slice(5, 7)}/${d.data.slice(0, 4)}` : "", valor: d.valor.toFixed(2).replace(".", ",") };
  return modelo.replace(/\{(\w+)\}/g, (m, k: string) => (k in v ? v[k]!.trim() : m)).replace(/\s+/g, " ").replace(/^[\s\-·/,]+|[\s\-·/,]+$/g, "").trim();
}
/** Classificações e fornecedores/clientes da planilha que ainda não têm cadastro. */
export function semCadastro(clientes: ClienteLinha[], regras: Regra[], entidades: Entidade[]) {
  const classif = new Set<string>(), ent = new Set<string>();
  for (const c of clientes) {
    if (!c.classificacao.trim()) continue;
    const r = regras.find((x) => normalizar(x.classificacao) === normalizar(c.classificacao) && x.natureza === c.natureza);
    if (!r) classif.add(`${c.classificacao.trim()} (${c.natureza})`);
    else if (r.usar_entidade && c.entidade.trim() && !entidades.some((e) => normalizar(e.nome) === normalizar(c.entidade))) ent.add(c.entidade.trim());
  }
  return { classificacoes: [...classif].sort(), entidades: [...ent].sort() };
}
export function contas(natureza: Natureza, classificacao: string, entidade: string, banco: string, regras: Regra[], entidades: Entidade[]) {
  const regra = regras.find((r) => normalizar(r.classificacao) === normalizar(classificacao) && r.natureza === natureza);
  const contraparte = regra?.usar_entidade ? entidades.find((e) => normalizar(e.nome) === normalizar(entidade))?.conta_contabil ?? "" : regra?.conta_contrapartida ?? "";
  return natureza === "pagamento" ? { debito: contraparte, credito: banco } : { debito: banco, credito: contraparte };
}
export type TxtLinha = { data: string; debito: string; credito: string; valor: number; historico: string };
/** Uma partida de um lançamento: conta contábil + valor. */
export type Partida = { conta: string; valor: number };
/** Lançamento contábil com uma ou mais partidas. Soma dos débitos = soma dos créditos; só um dos lados pode ter várias partidas. */
export type TxtLancamento = { data: string; historico: string; debitos: Partida[]; creditos: Partida[] };

const CP1252: Record<number, number> = { 8364:128, 8218:130, 402:131, 8222:132, 8230:133, 8224:134, 8225:135, 710:136, 8240:137, 352:138, 8249:139, 338:140, 381:142, 8216:145, 8217:146, 8220:147, 8221:148, 8226:149, 8211:150, 8212:151, 732:152, 8482:153, 353:154, 8250:155, 339:156, 382:158, 376:159 };
function emCp1252(texto: string): Uint8Array {
  return Uint8Array.from([...texto].map((char) => { const n = char.codePointAt(0) ?? 0; if (n <= 255) return n; const c = CP1252[n]; if (c === undefined) throw new Error(`Caractere não suportado no TXT: ${char}. Ajuste o histórico.`); return c; }));
}
/** Valor como no TXT real da Domínio: milhar com ponto e decimais com vírgula ("1.895,63"). */
const valorTxt = (v: number) => { const c = centavos(v); return `${String(Math.floor(c / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${String(c % 100).padStart(2, "0")}`; };
const soma = (ps: Partida[]) => ps.reduce((s, p) => s + centavos(p.valor), 0);

/**
 * TXT de importação da Domínio. A última coluna marca o INÍCIO de cada lançamento ("1"); as demais partidas do mesmo
 * lançamento vêm nas linhas seguintes com essa coluna vazia. Modelo (partida múltipla, vários débitos e um crédito):
 *   10/09/2026;;2229;110,00;Histórico;1     <- abre o lançamento (crédito, valor total)
 *   10/09/2026;1081;;100,00;Histórico;      <- partida de débito
 *   10/09/2026;359;;10,00;Histórico;        <- partida de débito
 * Vários créditos e um débito seguem o espelho (linha de abertura no débito, partidas de crédito depois) — ainda a confirmar com a Domínio.
 */
export function gerarTxtLancamentos(lancamentos: TxtLancamento[]): Uint8Array {
  if (!lancamentos.length) throw new Error("Nenhum lançamento para exportar.");
  const linhas: string[] = [];
  lancamentos.forEach((l, i) => {
    const n = i + 1, { debitos: deb, creditos: cred } = l;
    const partidaOk = (p: Partida) => /^\d+$/.test(p.conta) && Number.isFinite(p.valor) && centavos(p.valor) > 0;
    if (!dataPlanilha(l.data) || !l.historico.trim() || !deb.length || !cred.length || ![...deb, ...cred].every(partidaOk)) throw new Error(`Lançamento ${n}: confira data, contas, valor e histórico.`);
    if (/[;\r\n]/.test(l.historico)) throw new Error(`Lançamento ${n}: o histórico contém ponto e vírgula ou quebra de linha.`);
    if (soma(deb) !== soma(cred)) throw new Error(`Lançamento ${n}: a soma dos débitos é diferente da soma dos créditos.`);
    if (deb.length > 1 && cred.length > 1) throw new Error(`Lançamento ${n}: partida múltipla nos dois lados (débito e crédito) não é suportada.`);
    const d = dataBR(l.data);
    const linha = (conta: { d?: string; c?: string }, valor: number, inicio: boolean) => `${d};${conta.d ?? ""};${conta.c ?? ""};${valorTxt(valor)};${l.historico};${inicio ? "1" : ""}`;
    const total = soma(deb) / 100;
    if (deb.length === 1 && cred.length === 1) linhas.push(linha({ d: deb[0]!.conta, c: cred[0]!.conta }, total, true));
    else if (cred.length === 1) { linhas.push(linha({ c: cred[0]!.conta }, total, true)); deb.forEach((p) => linhas.push(linha({ d: p.conta }, p.valor, false))); }
    else { linhas.push(linha({ d: deb[0]!.conta }, total, true)); cred.forEach((p) => linhas.push(linha({ c: p.conta }, p.valor, false))); }
  });
  return emCp1252(linhas.join("\r\n") + "\r\n");
}

/** Lançamentos simples (um débito, um crédito): `Data;Débito;Crédito;Valor;Histórico;1`. */
export function gerarTxt(linhas: TxtLinha[]): Uint8Array {
  return gerarTxtLancamentos(linhas.map((l) => ({ data: l.data, historico: l.historico, debitos: [{ conta: l.debito, valor: l.valor }], creditos: [{ conta: l.credito, valor: l.valor }] })));
}
