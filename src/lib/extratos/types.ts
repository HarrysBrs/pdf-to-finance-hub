export type Cell = { text: string; x: number; x2: number };
export type Line = { page: number; y: number; cells: Cell[]; text: string };

export type Transacao = {
  data: string; // ISO yyyy-mm-dd
  historico: string;
  documento: string;
  credito: number | null;
  debito: number | null;
  saldo: number | null; // saldo impresso no extrato, quando existir
  aplicacaoAutomatica?: boolean; // movimento interno de aplicação automática (Itaú)
  duvida?: string | null; // motivo da dúvida, se houver
  pagina: number;
};

export type ResultadoExtrato = {
  banco: string;
  agencia: string;
  conta: string;
  titular: string;
  periodoInicio: string | null;
  periodoFim: string | null;
  saldoInicial: number | null;
  saldoFinal: number | null;
  transacoes: Transacao[];
  avisos: string[];
};

export type Parser = {
  id: string;
  nome: string;
  detectar: (lines: Line[]) => boolean;
  ler: (lines: Line[]) => ResultadoExtrato;
};
