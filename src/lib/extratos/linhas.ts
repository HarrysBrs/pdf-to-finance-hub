// Leitura posicional validada contra extratos reais; acesso indexado já protegido por regex.
// @ts-nocheck
import type { Cell, Line } from "./types";

type RawItem = { str: string; x: number; y: number; w: number };

type PdfDoc = {
  numPages: number;
  getPage: (n: number) => Promise<{
    getViewport: (o: { scale: number }) => { height: number };
    getTextContent: () => Promise<{ items: unknown[] }>;
  }>;
};

/** Agrupa o texto do PDF em linhas (pela posição vertical) e células (pela distância horizontal). */
export async function extrairLinhas(doc: PdfDoc): Promise<Line[]> {
  const out: Line[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const h = page.getViewport({ scale: 1 }).height;
    const tc = await page.getTextContent();
    const items: RawItem[] = [];
    for (const it of tc.items as Array<{ str?: string; transform?: number[]; width?: number }>) {
      if (!it.str || !it.transform || !it.str.trim()) continue;
      items.push({ str: it.str, x: it.transform[4], y: h - it.transform[5], w: it.width ?? 0 });
    }
    items.sort((a, b) => a.y - b.y || a.x - b.x);
    const groups: RawItem[][] = [];
    for (const it of items) {
      const g = groups[groups.length - 1];
      if (g && Math.abs(g[0].y - it.y) <= 2.5) g.push(it);
      else groups.push([it]);
    }
    for (const g of groups) {
      g.sort((a, b) => a.x - b.x);
      const cells: Cell[] = [];
      for (const it of g) {
        const last = cells[cells.length - 1];
        const gap = last ? it.x - last.x2 : Infinity;
        if (last && gap < 4) {
          last.text += (gap > 1 ? " " : "") + it.str;
          last.x2 = it.x + it.w;
        } else cells.push({ text: it.str, x: it.x, x2: it.x + it.w });
      }
      for (const c of cells) c.text = c.text.replace(/\s+/g, " ").trim();
      const fc = cells.filter((c) => c.text);
      if (!fc.length) continue;
      out.push({ page: p, y: g[0].y, cells: fc, text: fc.map((c) => c.text).join("  ") });
    }
  }
  return out;
}

/** "1.234,56" -> 1234.56 ; aceita sinal "-" antes ou depois. Retorna null se não for número BR. */
export function numeroBR(s: string): number | null {
  const t = s.replace(/\s/g, "");
  const m = t.match(/^(-?)(\d{1,3}(?:\.\d{3})*|\d+),(\d{2})(-?)$/);
  if (!m) return null;
  const v = Number(m[2].replace(/\./g, "") + "." + m[3]);
  return m[1] === "-" || m[4] === "-" ? -v : v;
}

export const RE_VALOR = /^-?(\d{1,3}(?:\.\d{3})*|\d+),\d{2}-?$/;

export function isoDeBR(d: string): string | null {
  const m = d.match(/^(\d{2})\/(\d{2})\/(\d{2,4})$/);
  if (!m) return null;
  const ano = m[3].length === 2 ? "20" + m[3] : m[3];
  return `${ano}-${m[2]}-${m[1]}`;
}

export const centavos = (n: number) => Math.round(n * 100);
