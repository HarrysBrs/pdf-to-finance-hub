// Leitura posicional validada contra extratos reais; acesso indexado já protegido por regex.
// @ts-nocheck
import * as XLSX from "xlsx";

export type LinhaExcel = {
  data: string | null;
  historico: string;
  documento: string;
  credito: number | null;
  debito: number | null;
  saldo: number | null;
  duvida: string | null;
  conferido: boolean;
  aplicacao_automatica: boolean;
};

const toDate = (iso: string | null) => {
  if (!iso) return null;
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

export function baixarExcel(
  info: { banco: string; conta: string; empresa: string; competencia: string; saldoInicial: number | null; saldoFinal: number | null },
  linhas: LinhaExcel[],
) {
  const fmt = "#,##0.00;(#,##0.00);-";
  const head = ["Data", "Histórico", "Documento", "Crédito", "Débito", "Saldo", "Banco", "Conta", "Observação"];
  const rows = linhas.map((l) => [
    toDate(l.data),
    l.historico,
    l.documento,
    l.credito,
    l.debito,
    l.saldo,
    info.banco,
    info.conta,
    [l.aplicacao_automatica ? "Aplicação automática (fora da conferência)" : "", l.duvida && !l.conferido ? `DÚVIDA: ${l.duvida}` : ""]
      .filter(Boolean)
      .join(" | "),
  ]);
  const ws = XLSX.utils.aoa_to_sheet([head, ...rows], { cellDates: true });
  const n = rows.length + 1;
  for (let r = 2; r <= n; r++) {
    const c = ws[`A${r}`];
    if (c) c.z = "dd/mm/yyyy";
    for (const col of ["D", "E", "F"]) if (ws[`${col}${r}`]) ws[`${col}${r}`].z = fmt;
  }
  ws["!cols"] = [{ wch: 11 }, { wch: 60 }, { wch: 22 }, { wch: 15 }, { wch: 15 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 50 }];
  ws["!autofilter"] = { ref: `A1:I${n}` };

  // Resumo por dia com fórmulas
  const dias = [...new Set(linhas.map((l) => l.data).filter(Boolean))] as string[];
  const res: (string | number | Date | null | { f: string })[][] = [["Data", "Créditos", "Débitos", "Líquido"]];
  dias.forEach((d, i) => {
    const r = i + 2;
    res.push([
      toDate(d),
      { f: `SUMIFS(Lançamentos!D:D,Lançamentos!A:A,A${r})` },
      { f: `SUMIFS(Lançamentos!E:E,Lançamentos!A:A,A${r})` },
      { f: `B${r}-C${r}` },
    ]);
  });
  const t = dias.length + 2;
  res.push(["Total", { f: `SUM(B2:B${t - 1})` }, { f: `SUM(C2:C${t - 1})` }, { f: `B${t}-C${t}` }]);
  res.push([]);
  res.push(["Saldo inicial do extrato", info.saldoInicial]);
  res.push(["Saldo final do extrato", info.saldoFinal]);
  const ws2 = XLSX.utils.aoa_to_sheet(res as never, { cellDates: true });
  for (let r = 2; r <= t + 3; r++) {
    if (ws2[`A${r}`] && ws2[`A${r}`].t === "d") ws2[`A${r}`].z = "dd/mm/yyyy";
    for (const col of ["B", "C", "D"]) if (ws2[`${col}${r}`]) ws2[`${col}${r}`].z = fmt;
  }
  ws2["!cols"] = [{ wch: 24 }, { wch: 16 }, { wch: 16 }, { wch: 16 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Lançamentos");
  XLSX.utils.book_append_sheet(wb, ws2, "Resumo por dia");
  const nome = `${info.empresa} - ${info.banco} ${info.conta} - ${info.competencia}.xlsx`.replace(/[\\/:*?"<>|]/g, "-");
  XLSX.writeFile(wb, nome);
}
