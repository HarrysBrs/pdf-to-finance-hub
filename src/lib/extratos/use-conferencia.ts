import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { chavesLinhas, conferir, extratoSemPar, mesPredominante, resumo, statusPlanilha, type Decisoes, type MovExtrato } from "./conferencia";
import { carregarExtrato, estadoSalvoDe, listarExtratos, salvarEstado } from "./conferencia-api";
import { deChaves, mesmoEstado, paraChaves, type EstadoSalvo } from "./conferencia-estado";
import { foraDoBanco, type Layout, type LinhaFin } from "./planilha";

type Marcas = Record<string, boolean>;
export type Salvamento = { estado: "ocioso" | "salvando" | "salvo" | "erro"; em?: Date; erro?: string };
type Entrada = { empresaId: string; arquivo: string; todas: LinhaFin[]; layout: Layout; conf: Marcas; setConf: (m: Marcas) => void; ign: Marcas; setIgn: (m: Marcas) => void };

/**
 * Conferência da planilha contra um extrato da empresa: escolhe o extrato, roda o motor, guarda as decisões do usuário
 * (aceitar/recusar sugestões, linhas conferidas/ignoradas) e salva sozinho, por arquivo de planilha.
 */
export function useConferencia({ empresaId, arquivo, todas, layout, conf, setConf, ign, setIgn }: Entrada) {
  const [extratoId, setExtratoId] = useState("");
  const [decisoes, setDecisoes] = useState<Decisoes>({ aceitas: [], recusadas: [] });
  const [incluir, setIncluir] = useState<Marcas>({});
  const [pronto, setPronto] = useState(false);
  const [salvamento, setSalvamento] = useState<Salvamento>({ estado: "ocioso" });
  const restauradoPara = useRef(""), ultimo = useRef<EstadoSalvo | null>(null);

  const extratos = useQuery({ queryKey: ["conf-extratos", empresaId], queryFn: () => listarExtratos(empresaId) });
  const dados = useQuery({ queryKey: ["conf-extrato", extratoId], queryFn: () => carregarExtrato(extratoId), enabled: !!extratoId, staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false });

  const chaves = useMemo(() => chavesLinhas(todas), [todas]);
  const paraConferir = useMemo(() => todas.filter((l) => !ign[l.id] && (!foraDoBanco(l, layout) || incluir[l.id])), [todas, ign, layout, incluir]);
  /** Linhas de forma que normalmente não passa pelo banco (ex.: cartão), todas — inclusive as que o usuário marcou como "passa pelo banco". */
  const foraTodas = useMemo(() => todas.filter((l) => !ign[l.id] && foraDoBanco(l, layout)), [todas, ign, layout]);
  const movimentos: MovExtrato[] | undefined = dados.data?.movimentos;
  const resultado = useMemo(() => (movimentos ? conferir(paraConferir, movimentos, { chaves }) : null), [paraConferir, movimentos, chaves]);
  const status = useMemo(() => (resultado ? statusPlanilha(resultado, decisoes) : {}), [resultado, decisoes]);
  const totais = useMemo(() => (resultado && movimentos ? resumo(resultado, paraConferir, movimentos, decisoes) : null), [resultado, movimentos, paraConferir, decisoes]);
  const semPar = useMemo(() => (resultado ? extratoSemPar(resultado, decisoes) : { ids: [], internos: [] }), [resultado, decisoes]);
  const linhaPorId = useMemo(() => new Map(todas.map((l) => [l.id, l])), [todas]);
  const movPorId = useMemo(() => new Map((movimentos ?? []).map((m) => [m.id, m])), [movimentos]);

  // Sugere o extrato do mês predominante na planilha (só quando há exatamente um extrato desse mês).
  useEffect(() => {
    if (extratoId || !extratos.data?.length || !todas.length) return;
    const mes = mesPredominante(todas.filter((l) => !ign[l.id]));
    const candidatos = extratos.data.filter((e) => e.competencia === mes);
    if (mes && candidatos.length === 1) setExtratoId(candidatos[0]!.id);
  }, [extratoId, extratos.data, todas, ign]);

  // Restaura o que já foi decidido para este extrato + este arquivo (uma vez por combinação).
  useEffect(() => {
    if (!extratoId || !arquivo || !dados.data || !todas.length) return;
    const k = `${extratoId}|${arquivo}`;
    if (restauradoPara.current === k) return;
    restauradoPara.current = k;
    const e = estadoSalvoDe(dados.data.mapa, arquivo);
    setDecisoes({ aceitas: e.aceitas, recusadas: e.recusadas });
    setIncluir(deChaves(e.incluirNoBanco, chaves));
    if (e.conferidas.length) setConf(deChaves(e.conferidas, chaves));
    if (e.ignoradas.length) setIgn(deChaves(e.ignoradas, chaves));
    ultimo.current = e;
    setPronto(true);
  }, [extratoId, arquivo, dados.data, todas, chaves, setConf, setIgn]);

  // Salva sozinho (com atraso) sempre que algo muda, e só depois de restaurar o que já existia.
  useEffect(() => {
    if (!pronto || !extratoId || !arquivo) return;
    const novo: EstadoSalvo = { versao: 1, arquivo, aceitas: decisoes.aceitas, recusadas: decisoes.recusadas, conferidas: paraChaves(conf, chaves), ignoradas: paraChaves(ign, chaves), incluirNoBanco: paraChaves(incluir, chaves), atualizadoEm: "" };
    if (ultimo.current && mesmoEstado(ultimo.current, novo)) return;
    const t = setTimeout(async () => {
      setSalvamento({ estado: "salvando" });
      try {
        const gravado = { ...novo, atualizadoEm: new Date().toISOString() };
        await salvarEstado(extratoId, gravado);
        ultimo.current = gravado;
        setSalvamento({ estado: "salvo", em: new Date() });
      } catch (err) {
        setSalvamento({ estado: "erro", erro: (err as Error).message });
      }
    }, 1200);
    return () => clearTimeout(t);
  }, [pronto, extratoId, arquivo, decisoes, incluir, conf, ign, chaves]);

  const escolher = useCallback((id: string) => {
    restauradoPara.current = "";
    ultimo.current = null;
    setPronto(false);
    setDecisoes({ aceitas: [], recusadas: [] });
    setIncluir({});
    setSalvamento({ estado: "ocioso" });
    setExtratoId(id);
  }, []);

  const sem = (xs: string[], id: string) => xs.filter((x) => x !== id);
  const aceitar = useCallback((id: string) => setDecisoes((d) => ({ aceitas: [...new Set([...d.aceitas, id])], recusadas: sem(d.recusadas, id) })), []);
  const recusar = useCallback((id: string) => setDecisoes((d) => ({ aceitas: sem(d.aceitas, id), recusadas: [...new Set([...d.recusadas, id])] })), []);
  const desfazer = useCallback((id: string) => setDecisoes((d) => ({ aceitas: sem(d.aceitas, id), recusadas: sem(d.recusadas, id) })), []);
  const pendentes = useMemo(() => (resultado ? resultado.grupos.filter((g) => !g.auto && !decisoes.aceitas.includes(g.id) && !decisoes.recusadas.includes(g.id)) : []), [resultado, decisoes]);
  const aceitarTodas = useCallback(() => setDecisoes((d) => ({ aceitas: [...new Set([...d.aceitas, ...pendentes.map((g) => g.id)])], recusadas: d.recusadas })), [pendentes]);
  /** Marca como conferidas (entram no TXT) as linhas já casadas com o extrato, automática ou por aceite. */
  const marcarConferidas = useCallback(() => {
    const ids = Object.entries(status).filter(([, s]) => s.estado === "conferida" || s.estado === "aceita").map(([id]) => id);
    setConf({ ...conf, ...Object.fromEntries(ids.map((id) => [id, true])) });
    return ids.length;
  }, [status, conf, setConf]);
  const alternarIncluir = useCallback((id: string) => setIncluir((m) => ({ ...m, [id]: !m[id] })), []);

  return { extratos: extratos.data ?? [], carregandoExtratos: extratos.isLoading, extratoId, escolher, carregando: dados.isFetching && !dados.data, erro: (dados.error ?? extratos.error) as Error | null, resultado, status, totais, semPar, pendentes, decisoes, aceitar, recusar, desfazer, aceitarTodas, marcarConferidas, foraTodas, incluir, alternarIncluir, linhaPorId, movPorId, salvamento };
}
export type ConferenciaUI = ReturnType<typeof useConferencia>;
