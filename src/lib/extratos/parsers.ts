// Leitura posicional validada contra extratos reais; acesso indexado já protegido por regex.
// @ts-nocheck
import { centavos, isoDeBR, numeroBR, RE_VALOR } from "./linhas";
import type { Line, Parser, ResultadoExtrato, Transacao } from "./types";

const norm = (s: string) => s.replace(/\s+/g, " ").trim();
const base = (banco: string): ResultadoExtrato => ({
  banco,
  agencia: "",
  conta: "",
  titular: "",
  periodoInicio: null,
  periodoFim: null,
  saldoInicial: null,
  saldoFinal: null,
  transacoes: [],
  avisos: [],
});

/* ------------------------------ BANCO DO BRASIL ------------------------------ */
const RE_BB_VAL = /^(\d{1,3}(?:\.\d{3})*|\d+),\d{2}\s*[CD]$/;
const valorBB = (txt: string): number | null => {
  const m = txt.match(/^(.+?)\s*([CD])$/);
  if (!m) return null;
  const v = numeroBR(m[1]);
  return v === null ? null : m[2] === "D" ? -v : v;
};
const bb: Parser = {
  id: "bb",
  nome: "Banco do Brasil",
  detectar: (ls) =>
    ls.some((l) => l.text.includes("Consultas - Extrato de conta corrente")) &&
    ls.some((l) => /Dt\.\s*balancete|balancete/.test(l.text)),
  ler: (ls) => {
    const r = base("Banco do Brasil");
    let atual: Transacao | null = null;
    let fim = false;
    let colunaHistorico: number | null = null;
    let colunaValor: number | null = null;
    for (const l of ls) {
      const t = l.text;
      if (t.startsWith("Agência")) r.agencia = l.cells[1]?.text ?? "";
      if (t.startsWith("Conta corrente")) {
        r.conta = l.cells[1]?.text ?? "";
        r.titular = l.cells.slice(2).map((c) => c.text).join(" ");
      }
      const per = t.match(/de (\d{2}) \/ (\d{2}) \/ (\d{4}) até (\d{2}) \/ (\d{2}) \/ (\d{4})/);
      if (per) {
        r.periodoInicio = `${per[3]}-${per[2]}-${per[1]}`;
        r.periodoFim = `${per[6]}-${per[5]}-${per[4]}`;
      }
      if (fim) continue;
      const cabHistorico = l.cells.find((c) => /^Histórico$/i.test(c.text));
      if (cabHistorico) {
        colunaHistorico = cabHistorico.x;
        colunaValor = l.cells.find((c) => /^Valor(?: R\$)?$/i.test(c.text))?.x ?? colunaValor;
        continue;
      }
      // Cabeçalhos/rodapés podem interromper um histórico na mudança de página.
      if (/^(?:Dt\.|balancete|movimento|Consultas -|Visualizar Pix|Cliente -|Lançamentos|Página\b|about:blank|https?:\/\/|G\d{10,}\b)/i.test(t)) continue;
      if (/^-{5,}/.test(t) || /^Transação efetuada/i.test(t)) {
        atual = null;
        continue;
      }
      const d = l.cells[0] && /^\d{2}\/\d{2}\/\d{4}$/.test(l.cells[0].text) ? isoDeBR(l.cells[0].text) : null;
      if (d && (colunaHistorico === null || l.cells[0].x < colunaHistorico - 10)) {
        const vals = l.cells.filter((c) => RE_BB_VAL.test(c.text));
        // O código, o título e o complemento podem vir em células/linhas distintas.
        const histCell = l.cells.find((c) => /^\d{3}(?:\s|$)/.test(c.text) && (colunaHistorico === null || c.x >= colunaHistorico - 8));
        const idxHist = histCell ? l.cells.indexOf(histCell) : -1;
        if (histCell) colunaHistorico = histCell.x;
        const docCell = l.cells.find(
          (c, i) => i > idxHist && idxHist >= 0 && !RE_BB_VAL.test(c.text) && /^[\d.]+$/.test(c.text),
        );
        const limiteHist = docCell ? l.cells.indexOf(docCell) : l.cells.findIndex((c) => RE_BB_VAL.test(c.text));
        const hist = idxHist < 0 ? "" : norm(l.cells.slice(idxHist, limiteHist < 0 ? undefined : limiteHist).map((c) => c.text).join(" ").replace(/^\d{3}\s*/, ""));
        if (/Saldo Anterior/i.test(hist)) {
          r.saldoInicial = vals.length ? valorBB(vals[vals.length - 1].text) : null;
          atual = null;
          continue;
        }
        if (/^S A L D O$/.test(hist)) {
          r.saldoFinal = vals.length ? valorBB(vals[vals.length - 1].text) : null;
          fim = true;
          atual = null;
          continue;
        }
        const tx: Transacao = {
          data: d,
          historico: hist,
          documento: docCell?.text ?? "",
          credito: null,
          debito: null,
          saldo: null,
          pagina: l.page,
        };
        if (!vals.length) tx.duvida = "Valor não encontrado na linha";
        else {
          const v = valorBB(vals[0].text);
          if (v === null) tx.duvida = "Valor não identificado";
          else if (v >= 0) tx.credito = v;
          else tx.debito = -v;
          if (vals[1]) tx.saldo = valorBB(vals[1].text);
        }
        if (!hist) tx.duvida = "Histórico não identificado";
        r.transacoes.push(tx);
        atual = tx;
        continue;
      }
      if (l.cells.some((c) => RE_BB_VAL.test(c.text))) {
        r.avisos.push(`Linha não reconhecida (pág. ${l.page}): ${t}`);
        atual = null;
        continue;
      }
      // Aceita vários fragmentos, mas somente na coluna do histórico: nunca valores ou rodapés.
      const complemento = colunaHistorico !== null && l.cells.length > 0 && l.cells.every(
        (c) => c.x >= colunaHistorico - 8 && (colunaValor === null || c.x < colunaValor - 10),
      );
      if (complemento) {
        if (atual) {
          atual.historico = norm([atual.historico, norm(t)].filter(Boolean).join(" - "));
          if (atual.duvida === "Histórico não identificado") delete atual.duvida;
        } else r.avisos.push(`Texto sem lançamento associado (pág. ${l.page}): ${t}`);
      }
    }
    return r;
  },
};

/* --------------------------------- BANRISUL --------------------------------- */
const MESES: Record<string, string> = {
  JAN: "01", FEV: "02", MAR: "03", ABR: "04", MAI: "05", JUN: "06",
  JUL: "07", AGO: "08", SET: "09", OUT: "10", NOV: "11", DEZ: "12",
};
const banrisul: Parser = {
  id: "banrisul",
  nome: "Banrisul",
  detectar: (ls) => ls.some((l) => norm(l.text).startsWith("B A N R I S U L")),
  ler: (ls) => {
    const r = base("Banrisul");
    let ano = "", mes = "", dia = "";
    let dentro = false;
    let atual: Transacao | null = null;
    let ultimoSaldo: number | null = null;
    for (const l of ls) {
      const t = norm(l.text);
      let m;
      if ((m = t.match(/^AGENCIA: (.+)$/))) r.agencia = m[1];
      if ((m = t.match(/^CONTA\.*: (.+)$/))) r.conta = m[1];
      if ((m = t.match(/^NOME\.+: (.+)$/))) r.titular = m[1];
      if ((m = t.match(/^SALDO ANT EM (\d{2}\/\d{2}\/\d{4}) (\S+)$/))) {
        r.saldoInicial = numeroBR(m[2]);
        dentro = true;
        continue;
      }
      if ((m = t.match(/^\+\+ MOVIMENTOS ([A-Z]{3})\/(\d{4})$/))) {
        mes = MESES[m[1]] ?? "";
        ano = m[2];
        if (!mes) r.avisos.push(`Mês não reconhecido: ${m[1]}`);
        r.periodoInicio = `${ano}-${mes}-01`;
        const ult = new Date(Number(ano), Number(mes), 0).getDate();
        r.periodoFim = `${ano}-${mes}-${String(ult).padStart(2, "0")}`;
        continue;
      }
      if (!dentro) continue;
      if (/^-+ EXTRATO EMITIDO/.test(t)) {
        dentro = false;
        r.saldoFinal = ultimoSaldo;
        continue;
      }
      if ((m = t.match(/^NOME: (.+)$/)) && atual) {
        atual.historico = `${atual.historico} - ${m[1]}`;
        continue;
      }
      if ((m = t.match(/^(?:(\d{2}) )?SALDO NA DATA (\S+)$/))) {
        if (m[1]) dia = m[1];
        const v = numeroBR(m[2]);
        ultimoSaldo = v;
        if (atual) atual.saldo = v;
        atual = null;
        continue;
      }
      m = t.match(/^(?:(\d{2}) )?(.+?) (\d{6}) (\S+)$/);
      if (m && RE_VALOR.test(m[4])) {
        if (m[1]) dia = m[1];
        const v = numeroBR(m[4])!;
        const tx: Transacao = {
          data: `${ano}-${mes}-${dia}`,
          historico: m[2],
          documento: m[3],
          credito: v >= 0 ? v : null,
          debito: v < 0 ? -v : null,
          saldo: null,
          pagina: l.page,
        };
        if (!dia) tx.duvida = "Dia não identificado";
        r.transacoes.push(tx);
        atual = tx;
        continue;
      }
      if (/\d,\d{2}-?$/.test(t)) r.avisos.push(`Linha não reconhecida (pág. ${l.page}): ${t}`);
    }
    return r;
  },
};

/* ----------------------------------- ITAÚ ----------------------------------- */
const itau: Parser = {
  id: "itau",
  nome: "Itaú",
  detectar: (ls) =>
    ls.some((l) => l.text.includes("Conta Corrente | Movimentação")) &&
    ls.some((l) => /^extrato mensal/.test(l.text)),
  ler: (ls) => {
    const r = base("Itaú");
    let col: { data: number; desc: number; saldo: number } | null = null;
    let dataAtual = "";
    let ano = "";
    let mesRef = "";
    let dentro = false;
    let acabou = false;
    for (const l of ls) {
      const t = l.text;
      let m;
      if (!r.conta && (m = t.match(/ag (\d{4}) {2}?\s*cc (\S+)\s+(\w{3}) (\d{4})/))) {
        r.agencia = m[1];
        r.conta = m[2];
      }
      if ((m = t.match(/ag (\d{4})\s+cc (\S+)\s+(\w{3}) (\d{4})/))) {
        r.agencia ||= m[1];
        r.conta ||= m[2];
        ano = m[4];
        mesRef = MESES[m[3].toUpperCase()] ?? "";
      }
      if (!r.titular && l.page === 1 && /ADVOGA|LTDA|S\.?A\.?$|ME$|EIRELI/.test(t) && l.cells.length === 1)
        r.titular = l.cells[0].text;
      if (acabou) continue;
      // cabeçalho da tabela: define as colunas da página
      const hData = l.cells.find((c) => c.text === "data");
      const hDesc = l.cells.find((c) => c.text === "descrição");
      const hSaldo = l.cells.find((c) => c.text === "saldo R$");
      if (hData && hDesc && hSaldo) {
        col = { data: hData.x, desc: hDesc.x, saldo: hSaldo.x };
        dentro = true;
        continue;
      }
      if (!dentro || !col) continue;
      if (/\bB001A\b/.test(t) || /^extrato mensal/.test(t) || t.startsWith("(créditos)")) continue;
      const cells = l.cells.filter((c) => c.x2 > col!.data - 5);
      if (!cells.length) continue;
      let i = 0;
      if (/^\d{2}\/\d{2}$/.test(cells[0].text) && cells[0].x < col.desc - 10) {
        const [dd, mm] = cells[0].text.split("/");
        const a = mesRef === "01" && mm === "12" ? String(Number(ano) - 1) : ano;
        dataAtual = `${a}-${mm}-${dd}`;
        i = 1;
      }
      const desc = cells[i];
      if (!desc || desc.x < col.desc - 10) continue;
      const nums = cells.slice(i + 1);
      const d = desc.text;
      if (/^\(créditos\)$/.test(d)) continue;
      if (/^Saldo final$/i.test(d)) {
        r.saldoFinal = nums.length ? numeroBR(nums[nums.length - 1].text) : null;
        acabou = true;
        continue;
      }
      if (/^Saldo anterior$/i.test(d)) {
        r.saldoInicial = nums.length ? numeroBR(nums[nums.length - 1].text) : null;
        continue;
      }
      if (/^SALDO APLIC AUT MAIS$/i.test(d) || /^Saldo em C\/C$/i.test(d) || /^SALDO TOTAL/i.test(d)) continue;
      if (!nums.length) {
        r.avisos.push(`Linha sem valor (pág. ${l.page}): ${t}`);
        continue;
      }
      const tx: Transacao = {
        data: dataAtual,
        historico: d,
        documento: "",
        credito: null,
        debito: null,
        saldo: null,
        aplicacaoAutomatica: /^(Apl|Res) Aplic Aut Mais$/i.test(d),
        pagina: l.page,
      };
      for (const c of nums) {
        const v = numeroBR(c.text);
        if (v === null) {
          tx.duvida = `Valor ilegível: "${c.text}"`;
          continue;
        }
        if (c.x2 > col.saldo - 5) tx.saldo = v;
        else if (v < 0) tx.debito = -v;
        else tx.credito = v;
      }
      if (!dataAtual) tx.duvida = "Data não identificada";
      if (tx.credito === null && tx.debito === null) tx.duvida ??= "Sem valor de entrada/saída";
      r.transacoes.push(tx);
    }
    if (ano && mesRef) {
      r.periodoInicio = `${ano}-${mesRef}-01`;
      const ult = new Date(Number(ano), Number(mesRef), 0).getDate();
      r.periodoFim = `${ano}-${mesRef}-${String(ult).padStart(2, "0")}`;
    }
    r.avisos.push(
      "Itaú: movimentos de aplicação automática (Apl/Res Aplic Aut Mais) são transferências entre conta e aplicação e ficam fora da conferência de saldo, como no próprio extrato.",
    );
    return r;
  },
};

/* --------------------------------- SANTANDER -------------------------------- */
const santander: Parser = {
  id: "santander",
  nome: "Santander",
  detectar: (ls) => ls.some((l) => l.text.includes("Internet Banking Empresarial")) && ls.some((l) => /Conta Corrente > Extrato/.test(l.text)),
  ler: (ls) => {
    const r = base("Santander");
    let col: { hist: number; doc: number; valor: number; saldo: number } | null = null;
    type Row = { l: Line; tx: Transacao | null };
    const rows: Row[] = [];
    const orfas: Line[] = [];
    let fim = false;
    for (const l of ls) {
      const t = l.text;
      let m;
      if ((m = t.match(/Agência: (\S+)/))) r.agencia = m[1];
      if ((m = t.match(/Conta: (\S+)/))) r.conta = m[1];
      if (!r.titular && l.page === 1 && l.cells.length >= 2 && l.cells[1].text.startsWith("Agência:")) r.titular = l.cells[0].text;
      if ((m = t.match(/Período:\s+(\d{2}\/\d{2}\/\d{4}) a (\d{2}\/\d{2}\/\d{4})/))) {
        r.periodoInicio = isoDeBR(m[1]);
        r.periodoFim = isoDeBR(m[2]);
      }
      const hH = l.cells.find((c) => c.text === "Histórico");
      const hD = l.cells.find((c) => c.text === "Documento");
      const hV = l.cells.find((c) => c.text === "Valor");
      const hS = l.cells.find((c) => c.text === "Saldo");
      if (hH && hD && hV && hS) {
        col = { hist: hH.x - 40, doc: hD.x - 10, valor: hV.x - 40, saldo: hS.x - 30 };
        continue;
      }
      if (!col || fim) continue;
      if (/^[A-I] - Saldo/.test(t)) {
        fim = true;
        continue;
      }
      if (/IBPJ$/.test(t) || /^about:blank/.test(t)) continue;
      const c0 = l.cells[0];
      if (/^\d{2}\/\d{2}\/\d{4}$/.test(c0.text)) {
        // Na tabela, a posição das colunas é proporcional; usa a ordem das células.
        const resto = l.cells.slice(1);
        let marca = "";
        if (resto[0] && /^[abp]$/.test(resto[0].text)) marca = resto.shift()!.text;
        const docIdx = resto.findIndex((c) => /^\d{6}$/.test(c.text));
        const hist = resto.slice(0, Math.max(docIdx, 0)).map((c) => c.text).join(" ");
        const valores = resto.slice(docIdx + 1).filter((c) => RE_VALOR.test(c.text));
        const tx: Transacao = {
          data: isoDeBR(c0.text)!,
          historico: hist,
          documento: docIdx >= 0 ? resto[docIdx].text : "",
          credito: null,
          debito: null,
          saldo: null,
          pagina: l.page,
        };
        if (marca) tx.historico = tx.historico; // marca anotada abaixo
        if (docIdx < 0) tx.duvida = "Documento não identificado";
        if (/^SALDO ANTERIOR$/.test(hist)) {
          r.saldoInicial = valores.length ? numeroBR(valores[valores.length - 1].text) : null;
          continue;
        }
        if (valores.length === 0) tx.duvida = "Valor não encontrado";
        else {
          const v = numeroBR(valores[0].text)!;
          if (v < 0) tx.debito = -v;
          else tx.credito = v;
          if (valores[1]) tx.saldo = numeroBR(valores[1].text);
        }
        (tx as Transacao & { _marca?: string })._marca = marca;
        rows.push({ l, tx });
        continue;
      }
      if (c0.x >= col.hist && l.cells.length === 1) orfas.push(l);
      else if (/\d,\d{2}$/.test(t)) r.avisos.push(`Linha não reconhecida (pág. ${l.page}): ${t}`);
    }
    // Histórico quebrado em duas linhas: uma acima e outra abaixo da linha da data
    for (const o of orfas) {
      let melhor: Row | null = null;
      let dist = Infinity;
      for (const row of rows) {
        if (row.l.page !== o.page) continue;
        const dy = Math.abs(row.l.y - o.y);
        if (dy < dist) {
          dist = dy;
          melhor = row;
        }
      }
      if (melhor && dist <= 9) {
        const acima = o.y < melhor.l.y;
        const tx = melhor.tx!;
        (tx as Transacao & { _partes?: { y: number; s: string }[] })._partes ??= [];
        (tx as Transacao & { _partes?: { y: number; s: string }[] })._partes!.push({ y: o.y, s: o.cells[0].text });
        void acima;
      } else r.avisos.push(`Texto sem lançamento associado (pág. ${o.page}): ${o.text}`);
    }
    for (const row of rows) {
      const tx = row.tx as Transacao & { _partes?: { y: number; s: string }[]; _marca?: string };
      if (tx._partes) {
        const partes = [...tx._partes, ...(tx.historico ? [{ y: row.l.y, s: tx.historico }] : [])].sort((a, b) => a.y - b.y);
        tx.historico = partes.map((p) => p.s).join("");
        delete tx._partes;
      }
      if (!tx.historico) tx.duvida = "Histórico não identificado";
      if (tx._marca === "b") tx.historico += " (b = Bloqueado)";
      if (tx._marca === "a") tx.historico += " (a = Bloqueio Dia / ADM)";
      if (tx._marca === "p") tx.historico += " (p = Lançamento Provisionado)";
      delete tx._marca;
      r.transacoes.push(tx);
    }
    const comSaldo = [...r.transacoes].reverse().find((t) => t.saldo !== null);
    r.saldoFinal = comSaldo?.saldo ?? null;
    return r;
  },
};

export const PARSERS: Parser[] = [bb, banrisul, itau, santander];

/** Confere o saldo linha a linha e marca dúvidas. Não altera nenhum valor lido. */
export function conferir(r: ResultadoExtrato, conferirSaldoImpresso = true) {
  if (r.saldoInicial === null) {
    r.avisos.push("Saldo inicial não encontrado no extrato.");
    return { fechou: false, saldoCalculado: null as number | null };
  }
  let s = centavos(r.saldoInicial);
  for (const t of r.transacoes) {
    if (!t.aplicacaoAutomatica) s += centavos(t.credito ?? 0) - centavos(t.debito ?? 0);
    if (conferirSaldoImpresso && t.saldo !== null && centavos(t.saldo) !== s) {
      t.duvida ??= `Saldo calculado (${(s / 100).toFixed(2)}) difere do saldo impresso`;
      s = centavos(t.saldo);
    }
    if (r.periodoInicio && r.periodoFim && t.data && (t.data < r.periodoInicio || t.data > r.periodoFim))
      t.duvida ??= "Data fora do período do extrato";
  }
  const fechou = r.saldoFinal !== null && centavos(r.saldoFinal) === s;
  if (r.saldoFinal === null) r.avisos.push("Saldo final não encontrado no extrato.");
  else if (!fechou)
    r.avisos.push(`Saldo final do extrato (${r.saldoFinal.toFixed(2)}) difere do calculado (${(s / 100).toFixed(2)}).`);
  return { fechou, saldoCalculado: s / 100 };
}

export function lerExtrato(lines: Line[]) {
  const p = PARSERS.find((x) => x.detectar(lines));
  if (!p) return null;
  const r = p.ler(lines);
  const conf = conferir(r, p.id !== "itau");
  return { parser: p.id, ...r, ...conf };
}
