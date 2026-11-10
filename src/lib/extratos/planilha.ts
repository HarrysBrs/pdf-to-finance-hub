import { dataPlanilha, montarHistorico, normalizar, type Natureza, type Regra, type Entidade } from "./conciliacao";
import { parseValor } from "./format";
import type { TxtLinha } from "./conciliacao";

export type Layout = { aba: string; cabecalho: number; data: string; valor: string; juros: string; desconto: string; fornecedor: string; documento: string; categoria: string; historico: string; modo: "pagamento" | "recebimento" | "sinal" | "coluna"; colunaTipo: string; textoRecebimento: string; modeloComDoc: string; modeloSemDoc: string; contaBanco: string };
export const LAYOUT_PADRAO: Layout = { aba: "", cabecalho: 0, data: "", valor: "", juros: "", desconto: "", fornecedor: "", documento: "", categoria: "", historico: "", modo: "pagamento", colunaTipo: "", textoRecebimento: "", modeloComDoc: "Pagamento NF {documento} {fornecedor}", modeloSemDoc: "Pagamento {classificacao} {fornecedor}", contaBanco: "" };
export type LinhaFin = { id: string; linha: number; data: string; valor: number | null; juros: number; desconto: number; natureza: Natureza; fornecedor: string; documento: string; categoria: string; historico: string; erro: string };
export type ContasEmpresa = { conta_juros_pagos: string; conta_descontos_obtidos: string; conta_juros_recebidos: string; conta_descontos_concedidos: string };

/** Chave de comparação: sem acento, caixa ou espaços (relatórios quebram palavras: "MANUTENÇÃ O"). */
export const chave = (s: string) => normalizar(s).replace(/\s+/g, "");
const num = (v: unknown) => (typeof v === "number" ? v : parseValor(String(v ?? "")));
const txt = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();

/** Lê as linhas; linhas sem data e sem valor que só têm texto continuam a linha anterior (célula quebrada). */
export function lerLinhas(linhas: unknown[][], l: Layout): LinhaFin[] {
  const col = (r: unknown[], k: string) => (k === "" ? "" : r[Number(k)]);
  const out: LinhaFin[] = [];
  linhas.slice(l.cabecalho + 1).forEach((r, i) => {
    if (r.every((v) => v === "" || v == null)) return;
    const n = i + l.cabecalho + 2;
    const rawData = col(r, l.data), rawValor = col(r, l.valor);
    const ant = out[out.length - 1];
    if (ant && txt(rawData) === "" && txt(rawValor) === "") {
      const junta = (a: string, b: unknown) => [a, txt(b)].filter(Boolean).join(" ");
      ant.fornecedor = junta(ant.fornecedor, col(r, l.fornecedor)); ant.documento = junta(ant.documento, col(r, l.documento));
      ant.categoria = junta(ant.categoria, col(r, l.categoria)); ant.historico = junta(ant.historico, col(r, l.historico));
      return;
    }
    const data = dataPlanilha(rawData);
    const v = num(rawValor);
    const juros = Math.abs(num(col(r, l.juros)) ?? 0), desconto = Math.abs(num(col(r, l.desconto)) ?? 0);
    let natureza: Natureza = l.modo === "recebimento" ? "recebimento" : "pagamento";
    if (l.modo === "sinal") natureza = v !== null && v < 0 ? "pagamento" : "recebimento";
    if (l.modo === "coluna") natureza = chave(txt(col(r, l.colunaTipo))) === chave(l.textoRecebimento) && l.textoRecebimento.trim() ? "recebimento" : "pagamento";
    const valor = v !== null && Number.isFinite(v) ? Math.abs(v) : null;
    out.push({ id: `l${n}`, linha: n, data, valor, juros, desconto, natureza, fornecedor: txt(col(r, l.fornecedor)), documento: txt(col(r, l.documento)), categoria: txt(col(r, l.categoria)), historico: txt(col(r, l.historico)), erro: [!data && "Data inválida", !valor && "Valor inválido ou zero", valor !== null && valor - juros + desconto <= 0 && "Juros/desconto maiores que o valor"].filter(Boolean).join("; ") });
  });
  // Linha de total (sem data, com valor) no fim do relatório não é lançamento.
  return out.filter((x) => !(x.erro.includes("Data inválida") && !x.fornecedor && !x.categoria));
}

export const regraDe = (c: LinhaFin, regras: Regra[]) => regras.find((r) => chave(r.classificacao) === chave(c.categoria) && r.natureza === c.natureza);
export const entidadeDe = (nome: string, ents: Entidade[]) => ents.find((e) => chave(e.nome) === chave(nome));

/** Categorias e fornecedores/clientes da planilha que ainda não têm cadastro. */
export function novidades(linhas: LinhaFin[], regras: Regra[], ents: Entidade[]) {
  const cats = new Map<string, { categoria: string; natureza: Natureza }>(), forn = new Map<string, string>();
  for (const c of linhas) {
    if (!c.categoria) continue;
    const r = regraDe(c, regras);
    if (!r) cats.set(`${chave(c.categoria)}|${c.natureza}`, { categoria: c.categoria, natureza: c.natureza });
    else if (r.usar_entidade && c.fornecedor && !entidadeDe(c.fornecedor, ents)) forn.set(chave(c.fornecedor), c.fornecedor);
  }
  return { categorias: [...cats.values()].sort((a, b) => a.categoria.localeCompare(b.categoria)), fornecedores: [...forn.values()].sort() };
}

/** Lançamentos contábeis: principal pelo valor original (pago + juros... ) e juros/desconto separados. */
export function lancamentos(c: LinhaFin, l: Layout, regras: Regra[], ents: Entidade[], ce: ContasEmpresa): { linhas: TxtLinha[]; falta: string[] } {
  const falta: string[] = [];
  const r = regraDe(c, regras);
  const contra = !r ? "" : r.usar_entidade ? entidadeDe(c.fornecedor, ents)?.conta_contabil ?? "" : r.conta_contrapartida;
  if (!r) falta.push(`categoria "${c.categoria || "(vazia)"}"`); else if (!contra) falta.push(r.usar_entidade ? `fornecedor/cliente "${c.fornecedor || "(vazio)"}"` : `conta da categoria "${c.categoria}"`);
  if (!l.contaBanco) falta.push("conta do banco");
  const valor = c.valor ?? 0, original = Math.round((valor - c.juros + c.desconto) * 100) / 100;
  const hist = montarHistorico(c.documento ? l.modeloComDoc : l.modeloSemDoc, { historico: c.historico, entidade: c.fornecedor, documento: c.documento, classificacao: c.categoria, data: c.data, valor: original });
  const pag = c.natureza === "pagamento", b = l.contaBanco;
  const out: TxtLinha[] = [{ data: c.data, debito: pag ? contra : b, credito: pag ? b : contra, valor: original, historico: hist }];
  if (c.juros > 0) { const cj = pag ? ce.conta_juros_pagos : ce.conta_juros_recebidos; if (!cj) falta.push(pag ? "conta de juros pagos" : "conta de juros recebidos"); out.push({ data: c.data, debito: pag ? cj : b, credito: pag ? b : cj, valor: c.juros, historico: `Juros s/ ${hist}` }); }
  if (c.desconto > 0) { const cd = pag ? ce.conta_descontos_obtidos : ce.conta_descontos_concedidos; if (!cd) falta.push(pag ? "conta de descontos obtidos" : "conta de descontos concedidos"); out.push({ data: c.data, debito: pag ? b : cd, credito: pag ? cd : b, valor: c.desconto, historico: `Desconto s/ ${hist}` }); }
  return { linhas: out, falta };
}
