import { extrairLinhas } from "./linhas";
import { lerExtrato } from "./parsers";
import { ocrDocumento } from "./ocr";
import { detectarBradescoOCR, lerBradescoOCR } from "./bradesco-ocr";

/** Lê o PDF no navegador. Retorna null quando o banco/formato não é reconhecido. */
export async function converterPdf(file: File, onStatus?: (s: "texto" | "ocr") => void) {
  const pdfjs = await import("pdfjs-dist");
  const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;

  onStatus?.("texto");
  const linhas = await extrairLinhas(doc as never);
  if (linhas.length >= 5) {
    const r = lerExtrato(linhas);
    if (r) return { resultado: r };
  }

  // Sem texto selecionável (ex.: Bradesco "Imprimir em PDF") — tenta ler por OCR.
  onStatus?.("ocr");
  const palavras = await ocrDocumento(doc as never);
  if (detectarBradescoOCR(palavras)) {
    const r = lerBradescoOCR(palavras);
    return { resultado: r };
  }
  if (linhas.length < 5) return { erro: "sem-texto" as const };
  return { erro: "banco-desconhecido" as const };
}
