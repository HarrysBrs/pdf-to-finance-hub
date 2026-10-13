import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { readFileSync } from "fs";
import { extrairLinhas } from "./src/lib/extratos/linhas";
import { lerExtrato } from "./src/lib/extratos/parsers";
const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(process.argv[2])) }).promise;
const r = lerExtrato(await extrairLinhas(doc as any));
if (!r) { console.log("NÃO RECONHECIDO"); process.exit(); }
const { transacoes, ...rest } = r;
console.log(JSON.stringify(rest));
console.log("n=", transacoes.length, "cred=", transacoes.filter(t=>!t.aplicacaoAutomatica).reduce((a,t)=>a+(t.credito??0),0).toFixed(2), "deb=", transacoes.filter(t=>!t.aplicacaoAutomatica).reduce((a,t)=>a+(t.debito??0),0).toFixed(2));
for (const t of transacoes.filter(t=>t.duvida)) console.log("DUV", JSON.stringify(t));
for (const t of transacoes.slice(0,4).concat(transacoes.slice(-3))) console.log(JSON.stringify(t));
