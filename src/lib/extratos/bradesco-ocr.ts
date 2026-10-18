// Leitura do Bradesco "Net Empresa" quando o PDF não tem texto real (gerado via "Imprimir em PDF":
// os números aparecem desenhados, não digitados). Usamos OCR sobre a própria página renderizada;
// por isso cada valor é sempre conferido contra o saldo impresso (conferir()) e qualquer célula
// numérica com baixa confiança do OCR fica marcada como dúvida — nunca inventamos o valor.
// @ts-nocheck
import { isoDeBR, numeroBR } from "./linhas";
import { conferir } from "./parsers";
import type { ResultadoExtrato, Transacao } from "./types";
import type { OcrWord } from "./ocr";

const CONF_MIN = 75;

const normEsp = (s: string) => s.replace(/\s+/g, " ").trim();

function agruparLinhas(ws: OcrWord[], tol = 14) {
  const ordenadas = [...ws].sort((a, b) => a.y0 - b.y0);
  const linhas: { y: number; ws: OcrWord[] }[] = [];
  for (const w of ordenadas) {
    const ln = linhas.find((l) => Math.abs(l.y - w.y0) <= tol);
    if (ln) {
      ln.ws.push(w);
      ln.y = (ln.y + w.y0) / 2;
    } else linhas.push({ y: w.y0, ws: [w] });
  }
  linhas.sort((a, b) => a.y - b.y);
  return linhas;
}

const textoDaLinha = (ws: OcrWord[]) => ws.sort((a, b) => a.x0 - b.x0).map((w) => w.text).join(" ");
const textoDasSublinhas = (ws: OcrWord[]) => agruparLinhas(ws).map((l) => textoDaLinha(l.ws)).join(" ");

const RE_DATA = /^\d{2}\/\d{2}\/\d{4}$/;
const RE_MONEY = /^-?\d[\d.]*,\d{2}-?$/;

export function detectarBradescoOCR(palavras: OcrWord[]) {
  return palavras.some((w) => w.text.toLowerCase() === "bradesco");
}

export function lerBradescoOCR(palavras: OcrWord[]) {
  const r: ResultadoExtrato = {
    banco: "Bradesco",
    agencia: "",
    conta: "",
    titular: "",
    periodoInicio: null,
    periodoFim: null,
    saldoInicial: null,
    saldoFinal: null,
    transacoes: [],
    avisos: [
      "Leitura por reconhecimento de imagem (OCR): o Bradesco não gerou um PDF com texto selecionável para este extrato. Revise com atenção todos os valores e datas antes de aprovar — o OCR pode confundir dígitos parecidos (ex.: 3/8, 0/6, 1/7).",
    ],
  };

  const todasLinhas = agruparLinhas(palavras).map((l) => normEsp(textoDaLinha(l.ws)));
  for (const t of todasLinhas) {
    const cab = t.match(/Ag:?\s*(\d+)\s*\|\s*CC:?\s*(\S+)/i);
    if (cab) {
      r.agencia = cab[1];
      r.conta = cab[2].replace(/[.,]$/, "");
    }
    const per = t.match(/Entre\s*(\d{2}\/\d{2}\/\d{4})\s*e\s*(\d{2}\/\d{2}\/\d{4})/i);
    if (per) {
      r.periodoInicio = isoDeBR(per[1]);
      r.periodoFim = isoDeBR(per[2]);
    }
    if (!r.titular && /CNPJ/i.test(t) && /(LTDA|S\/A|S\.A\.|\bME\b|EIRELI)/i.test(t)) {
      r.titular = normEsp(t.split(/\|?\s*CNPJ/i)[0]);
    }
  }

  const porPagina = new Map<number, OcrWord[]>();
  for (const w of palavras) {
    if (!porPagina.has(w.page)) porPagina.set(w.page, []);
    porPagina.get(w.page)!.push(w);
  }

  let diaAtual = "";
  let pararTudo = false;
  for (const pagina of [...porPagina.keys()].sort((a, b) => a - b)) {
    if (pararTudo) break;
    const ws = porPagina.get(pagina)!;
    const xLanc = ws.find((w) => w.text === "Lançamento")?.x0;
    const xDcto = ws.find((w) => w.text === "Dcto.")?.x0;
    const xCred = ws.find((w) => w.text === "Crédito")?.x0;
    const xDeb = ws.find((w) => w.text === "Débito")?.x0;
    const xSal = ws.find((w) => w.text === "Saldo")?.x0;
    if (xLanc == null || xDcto == null || xCred == null || xDeb == null || xSal == null) {
      if (pagina === 1) r.avisos.push("Não encontrei o cabeçalho da tabela de lançamentos nesta página.");
      continue;
    }
    const bData = xLanc - 50;
    const bLanc = xDcto - 40;
    const bDcto = xCred - 25;
    const bCred = xDeb - 55;
    const bDeb = xSal - 80;
    const coluna = (w: OcrWord) => {
      if (w.x0 < bData) return "data" as const;
      if (w.x0 < bLanc) return "lanc" as const;
      if (w.x0 < bDcto) return "dcto" as const;
      if (w.x0 < bCred) return "credito" as const;
      if (w.x0 < bDeb) return "debito" as const;
      return "saldo" as const;
    };

    const yCabecalho = Math.min(...ws.filter((w) => w.text === "Lançamento").map((w) => w.y0));
    let tabela = ws.filter((w) => w.y0 > yCabecalho + 20);

    const totalWord = tabela
      .filter((w) => w.text === "Total" && (coluna(w) === "data" || coluna(w) === "lanc"))
      .sort((a, b) => a.y0 - b.y0)[0];
    if (totalWord) {
      const valorFinal = tabela.find((w) => coluna(w) === "saldo" && Math.abs(w.y0 - totalWord.y0) <= 14 && RE_MONEY.test(w.text));
      if (valorFinal) {
        r.saldoFinal = numeroBR(valorFinal.text);
        if (valorFinal.conf < CONF_MIN) r.avisos.push("Saldo final com baixa confiança no OCR — confira o valor impresso no PDF.");
      }
      tabela = tabela.filter((w) => w.y0 < totalWord.y0 - 14);
      pararTudo = true;
    }

    const linhasVisuais = agruparLinhas(tabela, 14);
    const anchors = linhasVisuais
      .filter((l) => l.ws.some((w) => (coluna(w) === "credito" || coluna(w) === "debito" || coluna(w) === "saldo") && RE_MONEY.test(w.text)))
      .sort((a, b) => a.y - b.y);

    let fundoAnterior = -1;
    for (const anc of anchors) {
      const y1 = Math.max(...anc.ws.map((w) => w.y1));
      const faixa = tabela.filter((w) => w.y0 > fundoAnterior && w.y0 <= y1);
      const dataW = faixa.find((w) => coluna(w) === "data" && RE_DATA.test(w.text));
      const lancW = faixa.filter((w) => coluna(w) === "lanc");
      const historico = normEsp(textoDasSublinhas(lancW));
      const dctoW = anc.ws.filter((w) => coluna(w) === "dcto");
      const credW = anc.ws.filter((w) => coluna(w) === "credito" && RE_MONEY.test(w.text));
      const debW = anc.ws.filter((w) => coluna(w) === "debito" && RE_MONEY.test(w.text));
      const salW = anc.ws.filter((w) => coluna(w) === "saldo" && RE_MONEY.test(w.text));
      const credito = credW[0] ? numeroBR(credW[0].text) : null;
      const debito = debW[0] ? Math.abs(numeroBR(debW[0].text)!) : null;
      const saldo = salW[0] ? numeroBR(salW[0].text) : null;

      if (dataW) diaAtual = isoDeBR(dataW.text) ?? diaAtual;

      if (/SALDO ANTERIOR/i.test(historico)) {
        r.saldoInicial = saldo;
        fundoAnterior = y1;
        continue;
      }
      if (!historico || /^total$/i.test(historico)) {
        if (/^total$/i.test(historico)) {
          r.saldoFinal = saldo;
          pararTudo = true;
        }
        fundoAnterior = y1;
        continue;
      }

      const confs = [...dctoW, ...credW, ...debW, ...salW].map((w) => w.conf);
      const confMin = confs.length ? Math.min(...confs) : 100;

      const tx: Transacao = {
        data: diaAtual,
        historico,
        documento: dctoW[0]?.text ?? "",
        credito,
        debito,
        saldo,
        pagina,
      };
      if (!tx.data) tx.duvida = "Data não identificada";
      if (credito === null && debito === null) tx.duvida ??= "Valor não identificado pelo OCR";
      if (confMin < CONF_MIN) tx.duvida ??= `Leitura por OCR com confiança baixa (${confMin}%) — confira este valor no PDF`;
      r.transacoes.push(tx);
      fundoAnterior = y1;
    }
  }

  const conf = conferir(r, true);
  return { parser: "bradesco-ocr", ...r, ...conf };
}
