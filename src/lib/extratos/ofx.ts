import { centavos } from "./conciliacao";

export type OfxTransacao = { data: string; valor: number; nome: string; memo: string; documento: string };
export type Ofx = { banco: string; conta: string; inicio: string | null; fim: string | null; saldo: number | null; transacoes: OfxTransacao[] };

const tag = (bloco: string, t: string) => new RegExp(`<${t}>([^<\\r\\n]*)`, "i").exec(bloco)?.[1]?.trim() ?? "";
const data = (s: string) => (/^\d{8}/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : "");

/** Lê OFX (SGML 1.x ou XML 2.x). Valores são usados exatamente como gravados no arquivo. */
export function lerOfx(texto: string): Ofx {
  if (!/<OFX>/i.test(texto)) throw new Error("O arquivo não é um OFX válido.");
  const transacoes = [...texto.matchAll(/<STMTTRN>([\s\S]*?)(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>)/gi)].map((m) => {
    const b = m[1] ?? "";
    const valor = Number(tag(b, "TRNAMT").replace(",", "."));
    return { data: data(tag(b, "DTPOSTED")), valor, nome: tag(b, "NAME"), memo: tag(b, "MEMO"), documento: tag(b, "CHECKNUM") || tag(b, "FITID") };
  });
  const bal = /<LEDGERBAL>([\s\S]*?)(<\/LEDGERBAL>|$)/i.exec(texto)?.[1] ?? "";
  const saldo = bal ? Number(tag(bal, "BALAMT").replace(",", ".")) : NaN;
  return { banco: tag(texto, "BANKID"), conta: tag(texto, "ACCTID"), inicio: data(tag(texto, "DTSTART")) || null, fim: data(tag(texto, "DTEND")) || null, saldo: Number.isFinite(saldo) ? saldo : null, transacoes };
}

export type LinhaComparada = { data: string | null; credito: number | null; debito: number | null };
/** Compara o extrato lido do PDF com o OFX por data + valor + sentido, contando repetições. */
export function compararOfx<T extends LinhaComparada>(extrato: T[], ofx: OfxTransacao[]) {
  const chave = (d: string | null, cents: number) => `${d}|${cents}`;
  const restantes = new Map<string, T[]>();
  for (const l of extrato) {
    const k = chave(l.data, (l.credito ?? 0) > 0 ? centavos(l.credito!) : -centavos(l.debito ?? 0));
    restantes.set(k, [...(restantes.get(k) ?? []), l]);
  }
  const soNoOfx: OfxTransacao[] = [];
  for (const t of ofx) {
    const lista = restantes.get(chave(t.data, centavos(t.valor)));
    if (lista?.length) lista.shift();
    else soNoOfx.push(t);
  }
  return { soNoOfx, soNoExtrato: [...restantes.values()].flat() };
}
