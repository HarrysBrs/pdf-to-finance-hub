// Leitura por OCR (reconhecimento de imagem), usada apenas quando o PDF não tem texto real
// (ex.: Bradesco "Imprimir em PDF"). Roda inteiramente no navegador, igual à leitura por texto.
// @ts-nocheck
export type OcrWord = { text: string; conf: number; x0: number; y0: number; x1: number; y1: number; page: number };

type PdfPage = {
  getViewport: (o: { scale: number }) => { width: number; height: number };
  render: (p: { canvasContext: CanvasRenderingContext2D; viewport: unknown }) => { promise: Promise<void> };
};
type PdfDoc = { numPages: number; getPage: (n: number) => Promise<PdfPage> };

// ~288dpi: resolução necessária para o OCR ler com confiança os valores pequenos da tabela.
const ESCALA = 4;

// pdfjs-dist usa Map.prototype.getOrInsert(Computed), uma API de navegador muito recente que
// ainda falta em boa parte dos navegadores em uso. Sem este polyfill, renderizar a página (passo
// necessário para o OCR) quebra em qualquer navegador que não a tenha ainda.
function polyfillMapUpsert() {
  const proto = Map.prototype as unknown as Record<string, unknown>;
  if (typeof proto.getOrInsertComputed !== "function") {
    proto.getOrInsertComputed = function (this: Map<unknown, unknown>, key: unknown, fn: (key: unknown) => unknown) {
      if (!this.has(key)) this.set(key, fn(key));
      return this.get(key);
    };
  }
  if (typeof proto.getOrInsert !== "function") {
    proto.getOrInsert = function (this: Map<unknown, unknown>, key: unknown, value: unknown) {
      if (!this.has(key)) this.set(key, value);
      return this.get(key);
    };
  }
}

export async function ocrDocumento(doc: PdfDoc): Promise<OcrWord[]> {
  polyfillMapUpsert();
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("por");
  const palavras: OcrWord[] = [];
  try {
    await worker.setParameters({ tessedit_pageseg_mode: "11", preserve_interword_spaces: "1" });
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const viewport = page.getViewport({ scale: ESCALA });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Não foi possível renderizar o PDF para leitura.");
      await page.render({ canvasContext: ctx, viewport }).promise;
      const { data } = await worker.recognize(canvas, {}, { blocks: true });
      for (const block of data.blocks ?? []) {
        for (const para of block.paragraphs) {
          for (const line of para.lines) {
            for (const w of line.words) {
              if (!w.text.trim()) continue;
              palavras.push({ text: w.text, conf: w.confidence, x0: w.bbox.x0, y0: w.bbox.y0, x1: w.bbox.x1, y1: w.bbox.y1, page: p });
            }
          }
        }
      }
    }
  } finally {
    await worker.terminate();
  }
  return palavras;
}
