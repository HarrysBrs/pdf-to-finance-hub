export const brl = (n: number | null | undefined) =>
  n === null || n === undefined
    ? ""
    : n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const dataBR = (iso: string | null | undefined) => {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
};

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const competenciaLabel = (c: string) => {
  const [y, m] = c.split("-");
  return `${MESES[Number(m) - 1] ?? m} de ${y}`;
};

/** "1.234,56" ou "1234.56" -> número; vazio -> null; inválido -> NaN */
export function parseValor(s: string): number | null {
  const t = s.trim();
  if (!t) return null;
  const n = t.includes(",") ? Number(t.replace(/\./g, "").replace(",", ".")) : Number(t);
  return n;
}
