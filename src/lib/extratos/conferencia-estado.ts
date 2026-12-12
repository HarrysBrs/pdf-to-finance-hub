/**
 * Estado salvo da conferência: guardado em `extratos.conferencia_planilha` como { [nome do arquivo]: EstadoSalvo },
 * assim abrir outra planilha para o mesmo extrato não apaga o trabalho já feito na primeira.
 * Tudo é identificado por chaves de CONTEÚDO (não por número de linha), então sobrevive a uma planilha reexportada.
 */
export type EstadoSalvo = {
  versao: 1;
  arquivo: string;
  /** ids de grupos de sugestão que o usuário aceitou / recusou. */
  aceitas: string[];
  recusadas: string[];
  /** chaves das linhas da planilha que o usuário conferiu (entram no TXT) / ignorou. */
  conferidas: string[];
  ignoradas: string[];
  /** linhas de forma "fora do banco" (ex.: cartão) que o usuário marcou como passando pelo banco. */
  incluirNoBanco: string[];
  atualizadoEm: string;
};

export const estadoVazio = (arquivo: string): EstadoSalvo => ({ versao: 1, arquivo, aceitas: [], recusadas: [], conferidas: [], ignoradas: [], incluirNoBanco: [], atualizadoEm: "" });

const lista = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 2000))] : []);
const ehObjeto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Lê um estado vindo do banco sem confiar nele: qualquer coisa fora do formato vira lista vazia. */
export function lerEstado(json: unknown, arquivo: string): EstadoSalvo {
  if (!ehObjeto(json)) return estadoVazio(arquivo);
  return { versao: 1, arquivo, aceitas: lista(json["aceitas"]), recusadas: lista(json["recusadas"]), conferidas: lista(json["conferidas"]), ignoradas: lista(json["ignoradas"]), incluirNoBanco: lista(json["incluirNoBanco"]), atualizadoEm: typeof json["atualizadoEm"] === "string" ? json["atualizadoEm"] : "" };
}

/** Estado salvo para um arquivo dentro do mapa { arquivo → estado } guardado no extrato. */
export const estadoDoArquivo = (mapa: unknown, arquivo: string): EstadoSalvo => lerEstado(ehObjeto(mapa) ? mapa[arquivo] : undefined, arquivo);

/** { id → true } → lista ordenada de chaves; ids sem chave ou desmarcados ficam de fora. */
export function paraChaves(marcas: Record<string, boolean | undefined>, chaves: Record<string, string>): string[] {
  return [...new Set(Object.entries(marcas).filter(([id, v]) => v && chaves[id]).map(([id]) => chaves[id]!))].sort();
}
/** lista de chaves → { id → true } para as linhas que existem na planilha atual. */
export function deChaves(salvas: string[], chaves: Record<string, string>): Record<string, boolean> {
  const set = new Set(salvas);
  return Object.fromEntries(Object.entries(chaves).filter(([, k]) => set.has(k)).map(([id]) => [id, true]));
}
/** Compara ignorando `atualizadoEm` (para não regravar sem mudança). */
export function mesmoEstado(a: EstadoSalvo, b: EstadoSalvo): boolean {
  const norm = (e: EstadoSalvo) => JSON.stringify([e.arquivo, [...e.aceitas].sort(), [...e.recusadas].sort(), [...e.conferidas].sort(), [...e.ignoradas].sort(), [...e.incluirNoBanco].sort()]);
  return norm(a) === norm(b);
}
