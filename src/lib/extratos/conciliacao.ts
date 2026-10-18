import * as XLSX from "xlsx";
import { parseValor, dataBR } from "./format";

export type Natureza = "pagamento" | "recebimento";
export type ClienteLinha = { id: string; linha: number; data: string; valor: number | null; natureza: Natureza; historico: string; classificacao: string; entidade: string; documento: string; erro: string };
export type BancoLinha = { id: string; data: string | null; credito: number | null; debito: number | null; historico: string; documento: string; duvida?: string | null; conferido?: boolean };
export type Mapa = Record<"data" | "valor" | "historico" | "classificacao" | "entidade" | "documento", string>;
export type Decisao = { clienteId?: string | undefined; fonte: "cliente" | "extrato"; confirmado: boolean; classificacao: string; entidade: string; documento: string; historico: string; debito: string; credito: string };
export type Sessao = { arquivo: string; clientes: ClienteLinha[]; decisoes: Record<string, Decisao>; extras: Record<string, "ignorar" | undefined>; campos: string[] };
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
export function conciliar(banco: BancoLinha[], clientes: ClienteLinha[]): Record<string, Decisao> {
  const keyBanco = (b: BancoLinha) => { const m = movimento(b); return `${b.data}|${centavos(m.valor)}|${m.natureza}`; };
  const keyCliente = (c: ClienteLinha) => `${c.data}|${centavos(c.valor ?? 0)}|${c.natureza}`;
  const decisoes: Record<string, Decisao> = {};
  for (const b of banco) {
    const candidatos = clientes.filter((c) => !c.erro && keyCliente(c) === keyBanco(b));
    const duplicado = banco.filter((x) => keyBanco(x) === keyBanco(b)).length !== 1;
    const c = candidatos.length === 1 && !duplicado && movimento(b).valido ? candidatos[0] : undefined;
    decisoes[b.id] = { clienteId: c?.id, fonte: c ? "cliente" : "extrato", confirmado: !!c && !(b.duvida && !b.conferido), classificacao: c?.classificacao ?? "", entidade: c?.entidade ?? "", documento: c?.documento ?? b.documento, historico: c?.historico ?? b.historico, debito: "", credito: "" };
  }
  return decisoes;
}
export function contas(natureza: Natureza, classificacao: string, entidade: string, banco: string, regras: Regra[], entidades: Entidade[]) {
  const regra = regras.find((r) => normalizar(r.classificacao) === normalizar(classificacao) && r.natureza === natureza);
  const contraparte = regra?.usar_entidade ? entidades.find((e) => normalizar(e.nome) === normalizar(entidade))?.conta_contabil ?? "" : regra?.conta_contrapartida ?? "";
  return natureza === "pagamento" ? { debito: contraparte, credito: banco } : { debito: banco, credito: contraparte };
}
export type TxtLinha = { data: string; debito: string; credito: string; valor: number; historico: string };
export function gerarTxt(linhas: TxtLinha[]): Uint8Array {
  if (!linhas.length) throw new Error("Nenhum lançamento para exportar.");
  const texto = linhas.map((l, i) => {
    if (!dataPlanilha(l.data) || !/^\d+$/.test(l.debito) || !/^\d+$/.test(l.credito) || !Number.isFinite(l.valor) || l.valor <= 0 || !l.historico.trim()) throw new Error(`Lançamento ${i+1}: confira data, contas, valor e histórico.`);
    if (/[;\r\n]/.test(l.historico)) throw new Error(`Lançamento ${i+1}: o histórico contém ponto e vírgula ou quebra de linha.`);
    return `${dataBR(l.data)};${l.debito};${l.credito};${l.valor.toFixed(2).replace(".",",")};${l.historico};1`;
  }).join("\r\n") + "\r\n";
  const cp1252: Record<number, number> = { 8364:128, 8218:130, 402:131, 8222:132, 8230:133, 8224:134, 8225:135, 710:136, 8240:137, 352:138, 8249:139, 338:140, 381:142, 8216:145, 8217:146, 8220:147, 8221:148, 8226:149, 8211:150, 8212:151, 732:152, 8482:153, 353:154, 8250:155, 339:156, 382:158, 376:159 };
  return Uint8Array.from([...texto].map((char) => { const n = char.codePointAt(0) ?? 0; if (n <= 255) return n; const c = cp1252[n]; if (c === undefined) throw new Error(`Caractere não suportado no TXT: ${char}. Ajuste o histórico.`); return c; }));
}