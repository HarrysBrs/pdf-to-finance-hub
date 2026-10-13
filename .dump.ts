import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { readFileSync } from "fs";
import { extrairLinhas } from "./src/lib/extratos/linhas";
const f = process.argv[2];
const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(f)) }).promise;
const lines = await extrairLinhas(doc as any);
for (const l of lines) console.log(l.page, Math.round(l.y), l.cells.map(c => `[${Math.round(c.x)}-${Math.round(c.x2)}]${c.text}`).join(" | "));
