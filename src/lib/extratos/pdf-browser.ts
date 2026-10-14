import { extrairLinhas } from "./linhas";
import { lerExtrato } from "./parsers";

/** Lê o PDF no navegador. Retorna null quando o banco/formato não é reconhecido. */
export async function converterPdf(file: File) {
  const pdfjs = await import("pdfjs-dist");
  const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const linhas = await extrairLinhas(doc as never);
  if (linhas.length < 5) return { erro: "sem-texto" as const };
  const r = lerExtrato(linhas);
  if (!r) return { erro: "banco-desconhecido" as const };
  return { resultado: r };
}
