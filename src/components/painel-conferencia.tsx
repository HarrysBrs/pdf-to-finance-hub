import { toast } from "sonner";
import { AlertTriangle, CheckCheck, Check, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Escolha } from "@/components/contabilidade-select";
import { movimento } from "@/lib/extratos/conciliacao";
import type { StatusLinha, TipoGrupo } from "@/lib/extratos/conferencia";
import type { ConferenciaUI } from "@/lib/extratos/use-conferencia";
import { brl, competenciaLabel, dataBR } from "@/lib/extratos/format";

const ROTULO_TIPO: Record<TipoGrupo, string> = { exata: "Conferida", soma: "Soma de lançamentos", desmembrada: "Lançamento desmembrado", data: "Data diferente", valor: "Valor diferente" };

/** Situação de uma linha da planilha diante do extrato, para a coluna da tabela. */
export function ChipConferencia({ s }: { s: StatusLinha | undefined }) {
  if (!s) return null;
  if (s.estado === "conferida") return <Badge variant="secondary" title={s.grupo?.motivo}>No extrato</Badge>;
  if (s.estado === "aceita") return <Badge variant="secondary" title={s.grupo?.motivo}>No extrato (aceita)</Badge>;
  if (s.estado === "sugerida") return <Badge variant="outline" title={s.grupo?.motivo}>Sugestão: {ROTULO_TIPO[s.grupo!.tipo].toLowerCase()}</Badge>;
  return <Badge variant="destructive">{s.estado === "recusada" ? "Sugestão recusada" : "Não está no extrato"}</Badge>;
}

const Cartao = ({ titulo, qtd, valor, aviso }: { titulo: string; qtd: number; valor: number; aviso?: boolean }) => (
  <div className={`rounded-md border p-3 ${aviso && qtd > 0 ? "border-destructive/50" : ""}`}>
    <p className="text-xs uppercase tracking-wide text-muted-foreground">{titulo}</p>
    <p className="mt-1 text-2xl font-medium">{qtd}</p>
    <p className="text-sm text-muted-foreground">{brl(valor)}</p>
  </div>
);

export function PainelConferencia({ c }: { c: ConferenciaUI }) {
  const valorMov = (id: string) => { const m = c.movPorId.get(id); return m ? movimento(m).valor : 0; };
  const sinalMov = (id: string) => { const m = c.movPorId.get(id); return m && m.debito ? "D" : "C"; };
  const faltam = Object.entries(c.status).filter(([, s]) => s.estado === "sem-extrato" || s.estado === "recusada").map(([id]) => c.linhaPorId.get(id)!).filter(Boolean);
  const decididas = c.resultado?.grupos.filter((g) => !g.auto && (c.decisoes.aceitas.includes(g.id) || c.decisoes.recusadas.includes(g.id))) ?? [];

  const Linha = (id: string) => { const l = c.linhaPorId.get(id); return l ? <p key={id}>{dataBR(l.data)} · {l.fornecedor || "(sem fornecedor)"} · {brl(l.valor)}</p> : null; };
  const Mov = (id: string) => { const m = c.movPorId.get(id); return m ? <p key={id}>{dataBR(m.data)} · {m.historico} · {brl(valorMov(id))} {sinalMov(id)}</p> : null; };

  return (
    <section className="mt-8 rounded-lg border bg-card p-5">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-xl">3. Conferência com o extrato</h2>
        <span className="ml-auto text-xs text-muted-foreground">
          {c.salvamento.estado === "salvando" && "Salvando…"}
          {c.salvamento.estado === "salvo" && c.salvamento.em && `Salvo às ${c.salvamento.em.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`}
          {c.salvamento.estado === "erro" && <span className="text-destructive">Não foi possível salvar: {c.salvamento.erro}</span>}
        </span>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">Compara a planilha com o extrato. Data, valor e natureza iguais são conferidos sozinhos quando não há duplicidade, dúvida ou nome divergente; o restante exige sua revisão.</p>

      <div className="mt-4 max-w-md">
        <Escolha label="Extrato para conferir" value={c.extratoId} onChange={c.escolher} options={[{ value: "", label: c.carregandoExtratos ? "Carregando…" : c.extratos.length ? "— escolha —" : "Nenhum extrato nesta empresa" }, ...c.extratos.map((e) => ({ value: e.id, label: `${e.banco} · ${competenciaLabel(e.competencia)}${e.conta ? ` · ${e.conta}` : ""}` }))]} />
      </div>

      {!c.extratoId && !c.carregandoExtratos && c.extratos.length > 0 && <p className="mt-3 text-sm text-muted-foreground">Escolha o extrato do mês para ver o que bate, o que falta e o que veio a mais.</p>}
      {c.carregando && <p className="mt-3 text-sm text-muted-foreground">Carregando o extrato…</p>}
      {c.erro && <p className="mt-3 text-sm text-destructive">Não foi possível carregar: {c.erro.message}</p>}

      {c.totais && c.resultado && (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Cartao titulo="Conferidas no extrato" qtd={c.totais.conferidas.qtd} valor={c.totais.conferidas.valor} />
            <Cartao titulo="Sugestões a decidir" qtd={c.totais.sugeridas.qtd} valor={c.totais.sugeridas.valor} />
            <Cartao titulo="Faltam no extrato" qtd={c.totais.soPlanilha.qtd} valor={c.totais.soPlanilha.valor} aviso />
            <Cartao titulo="Só no extrato" qtd={c.totais.soExtrato.qtd} valor={c.totais.soExtrato.valor} aviso />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => toast.success(`${c.marcarConferidas()} linha(s) marcadas como conferidas.`)}>
              <CheckCheck className="h-4 w-4" /> Marcar como conferidas as linhas que bateram
            </Button>
            {c.pendentes.length > 0 && (
              <Button size="sm" variant="outline" onClick={() => { if (window.confirm(`Aceitar as ${c.pendentes.length} sugestões? Confira antes se estão corretas.`)) c.aceitarTodas(); }}>
                Aceitar todas as sugestões ({c.pendentes.length})
              </Button>
            )}
          </div>

          {c.pendentes.length > 0 && (
            <div className="mt-6">
              <h3 className="text-base font-medium">Sugestões para você decidir</h3>
              <div className="mt-2 space-y-3">
                {c.pendentes.map((g) => (
                  <div key={g.id} className="rounded-md border p-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="text-sm"><Badge variant="outline" className="mr-2">{ROTULO_TIPO[g.tipo]}</Badge>{g.motivo}</div>
                      <div className="flex gap-2">
                        <Button size="sm" onClick={() => c.aceitar(g.id)}><Check className="h-4 w-4" /> Aceitar</Button>
                        <Button size="sm" variant="outline" onClick={() => c.recusar(g.id)}><X className="h-4 w-4" /> Recusar</Button>
                      </div>
                    </div>
                    <div className="mt-2 grid gap-3 text-sm md:grid-cols-2">
                      <div><p className="text-xs uppercase text-muted-foreground">Planilha</p>{g.planilha.map(Linha)}</div>
                      <div><p className="text-xs uppercase text-muted-foreground">Extrato</p>{g.extrato.map(Mov)}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {faltam.length > 0 && (
            <div className="mt-6">
              <h3 className="flex items-center gap-2 text-base font-medium"><AlertTriangle className="h-4 w-4 text-destructive" /> Estão na planilha, mas não no extrato ({faltam.length})</h3>
              <p className="text-xs text-muted-foreground">Pagamento não feito pelo banco desta conta, data muito diferente ou valor errado na planilha. Confira antes de gerar o TXT.</p>
              <div className="mt-2 space-y-1 rounded-md border p-3 text-sm">{faltam.map((l) => <p key={l.id}>{dataBR(l.data)} · {l.fornecedor || "(sem fornecedor)"} · {brl(l.valor)}{l.natureza === "recebimento" ? " (recebimento)" : ""}</p>)}</div>
            </div>
          )}

          {c.semPar.ids.length > 0 && (
            <div className="mt-6">
              <h3 className="flex items-center gap-2 text-base font-medium"><AlertTriangle className="h-4 w-4 text-destructive" /> Estão no extrato, mas não na planilha ({c.semPar.ids.length})</h3>
              <p className="text-xs text-muted-foreground">Tarifas, impostos, transferências e recebimentos que o cliente não listou. Se faltou lançar algo, é aqui que aparece.</p>
              <div className="mt-2 max-h-80 space-y-1 overflow-auto rounded-md border p-3 text-sm">{c.semPar.ids.map(Mov)}</div>
            </div>
          )}

          {c.semPar.internos.length > 0 && (
            <details className="mt-4 text-sm">
              <summary className="cursor-pointer text-muted-foreground">{c.semPar.internos.length} movimento(s) de aplicação/resgate automático ({brl(c.totais.internos.valor)}) — ignorados na comparação</summary>
              <div className="mt-2 max-h-60 space-y-1 overflow-auto rounded-md border p-3">{c.semPar.internos.map(Mov)}</div>
            </details>
          )}

          {decididas.length > 0 && (
            <details className="mt-4 text-sm">
              <summary className="cursor-pointer text-muted-foreground">Sugestões já decididas ({decididas.length})</summary>
              <div className="mt-2 space-y-2">
                {decididas.map((g) => (
                  <div key={g.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2">
                    <span><Badge variant={c.decisoes.aceitas.includes(g.id) ? "secondary" : "destructive"} className="mr-2">{c.decisoes.aceitas.includes(g.id) ? "Aceita" : "Recusada"}</Badge>{g.motivo}</span>
                    <Button size="sm" variant="ghost" onClick={() => c.desfazer(g.id)}><Undo2 className="h-4 w-4" /> Desfazer</Button>
                  </div>
                ))}
              </div>
            </details>
          )}
        </>
      )}

      {c.foraTodas.length > 0 && c.extratoId && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer text-muted-foreground">{c.foraTodas.length} linha(s) de forma de pagamento que não passa pelo banco (ex.: cartão) — fora da comparação, salvo as que você marcar</summary>
          <div className="mt-2 space-y-1 rounded-md border p-3">
            {c.foraTodas.map((l) => (
              <div key={l.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>{dataBR(l.data)} · {l.fornecedor} · {brl(l.valor)} <span className="text-muted-foreground">({l.forma})</span></span>
                <Button size="sm" variant="ghost" onClick={() => c.alternarIncluir(l.id)}>{c.incluir[l.id] ? "Não passa pelo banco" : "Passa pelo banco"}</Button>
              </div>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}
