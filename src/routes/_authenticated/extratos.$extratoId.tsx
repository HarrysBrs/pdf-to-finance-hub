import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, ChevronLeft, Download, Trash2, Check } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { brl, competenciaLabel, dataBR, parseValor } from "@/lib/extratos/format";
import { baixarExcel } from "@/lib/extratos/excel";
import { cn } from "@/lib/utils";
import { ExtratoFerramentas } from "@/components/extrato-ferramentas";

export const Route = createFileRoute("/_authenticated/extratos/$extratoId")({
  head: () => ({
    meta: [
      { title: "Revisão do extrato — Razão" },
      { name: "description", content: "Revise os lançamentos, tire as dúvidas e baixe o Excel." },
      { property: "og:title", content: "Revisão do extrato — Razão" },
      { property: "og:description", content: "Revise os lançamentos, tire as dúvidas e baixe o Excel." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ExtratoPage,
});

type Lanc = {
  id: string;
  ordem: number;
  data: string | null;
  historico: string;
  documento: string;
  credito: number | null;
  debito: number | null;
  saldo: number | null;
  aplicacao_automatica: boolean;
  duvida: string | null;
  conferido: boolean;
  pagina: number | null;
};

const c = (n: number | null) => Math.round((n ?? 0) * 100);

function ExtratoPage() {
  const { extratoId } = Route.useParams();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [filtro, setFiltro] = useState<"todos" | "duvidas">("todos");
  const [dia, setDia] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ["extrato", extratoId],
    queryFn: async () => {
      const { data: ext, error } = await supabase.from("extratos").select("*, empresas(nome)").eq("id", extratoId).single();
      if (error) throw error;
      const lanc: Lanc[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error: e2 } = await supabase.from("lancamentos").select("*").eq("extrato_id", extratoId).order("ordem").range(from, from + 999);
        if (e2) throw e2;
        lanc.push(...(data as Lanc[]));
        if (data.length < 1000) break;
      }
      return { ext, lanc };
    },
  });

  const calc = useMemo(() => {
    if (!q.data) return null;
    const { ext, lanc } = q.data;
    let s = c(ext.saldo_inicial);
    const corre = new Map<string, number>();
    for (const l of lanc) {
      if (!l.aplicacao_automatica) s += c(l.credito) - c(l.debito);
      corre.set(l.id, s);
    }
    const dias = new Map<string, { cred: number; deb: number; n: number; saldo: number }>();
    for (const l of lanc) {
      const k = l.data ?? "sem data";
      const d = dias.get(k) ?? { cred: 0, deb: 0, n: 0, saldo: 0 };
      if (!l.aplicacao_automatica) {
        d.cred += c(l.credito);
        d.deb += c(l.debito);
      }
      d.n++;
      d.saldo = corre.get(l.id)!;
      dias.set(k, d);
    }
    return {
      corre,
      dias,
      final: s,
      fechou: ext.saldo_final !== null && c(ext.saldo_final) === s,
      abertas: lanc.filter((l) => l.duvida && !l.conferido).length,
    };
  }, [q.data]);

  async function salvar(id: string, patch: Partial<Lanc>) {
    const { error } = await supabase.from("lancamentos").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    qc.setQueryData(["extrato", extratoId], (old: typeof q.data) =>
      old ? { ...old, lanc: old.lanc.map((l) => (l.id === id ? { ...l, ...patch } : l)) } : old,
    );
  }

  async function excluir() {
    if (!confirm("Excluir este extrato convertido e todos os lançamentos?")) return;
    const empresaId = q.data!.ext.empresa_id;
    const { error } = await supabase.from("extratos").delete().eq("id", extratoId);
    if (error) {
      toast.error(error.message);
      return;
    }
    qc.invalidateQueries({ queryKey: ["extratos", empresaId] });
    navigate({ to: "/empresas/$empresaId", params: { empresaId } });
  }

  if (q.isLoading || !q.data || !calc) return <p className="text-muted-foreground">Carregando…</p>;
  const { ext, lanc } = q.data;
  const avisos = (ext.avisos as string[]) ?? [];
  const visiveis = lanc.filter((l) => (filtro === "todos" || (l.duvida && !l.conferido)) && (!dia || (l.data ?? "sem data") === dia));
  const empresaNome = (ext.empresas as { nome: string } | null)?.nome ?? "";

  return (
    <div>
      <Link to="/empresas/$empresaId" params={{ empresaId: ext.empresa_id }} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="h-4 w-4" /> {empresaNome}
      </Link>
      <div className="mt-2 flex flex-wrap items-end gap-4">
        <div className="flex-1">
          <h1 className="text-3xl">
            {ext.banco} · <span className="capitalize">{competenciaLabel(ext.competencia)}</span>
          </h1>
          <p className="num text-sm text-muted-foreground">
            ag {ext.agencia} · cc {ext.conta} · {ext.titular} · {dataBR(ext.periodo_inicio)} a {dataBR(ext.periodo_fim)}
          </p>
        </div>
        <Button variant="outline" onClick={excluir}>
          <Trash2 className="h-4 w-4" /> Excluir
        </Button>
        <Button variant="outline" asChild>
          <Link to="/conciliacao/$extratoId" params={{ extratoId }}>Conciliar / TXT</Link>
        </Button>
        <Button
          onClick={() => {
            if (calc.abertas || !calc.fechou)
              toast.warning(`Atenção: ${calc.abertas} dúvida(s) em aberto${calc.fechou ? "" : " e o saldo não fecha"}. Baixando mesmo assim.`);
            baixarExcel(
              { banco: ext.banco, conta: ext.conta ?? "", empresa: empresaNome, competencia: ext.competencia, saldoInicial: ext.saldo_inicial, saldoFinal: ext.saldo_final },
              lanc,
            );
          }}
        >
          <Download className="h-4 w-4" /> Baixar Excel
        </Button>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-4">
        <Kpi label="Saldo inicial (extrato)" valor={brl(ext.saldo_inicial)} />
        <Kpi label="Saldo final (extrato)" valor={brl(ext.saldo_final)} />
        <Kpi label="Saldo final (calculado)" valor={brl(calc.final / 100)} />
        <div className={cn("rounded-lg border p-4", calc.fechou ? "bg-card" : "bg-doubt")}>
          <div className="text-xs text-muted-foreground">Conferência</div>
          {calc.fechou ? (
            <div className="mt-1 flex items-center gap-1.5 font-medium text-ok">
              <CheckCircle2 className="h-4 w-4" /> Saldo fecha
            </div>
          ) : (
            <div className="mt-1 flex items-center gap-1.5 font-medium text-doubt-foreground">
              <AlertTriangle className="h-4 w-4" /> Diferença {brl((calc.final - c(ext.saldo_final)) / 100)}
            </div>
          )}
          <div className="mt-1 text-xs text-muted-foreground">{calc.abertas} dúvida(s) em aberto</div>
        </div>
      </div>

      <ExtratoFerramentas extratoId={extratoId} lanc={lanc} onMudou={() => q.refetch()} />

      {avisos.length > 0 && (
        <ul className="mt-4 space-y-1 rounded-lg border bg-card p-4 text-sm text-muted-foreground">
          {avisos.map((a, i) => (
            <li key={i}>• {a}</li>
          ))}
        </ul>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[240px_1fr]">
        <aside className="h-fit rounded-lg border bg-card">
          <div className="border-b p-3 text-sm font-medium">Análise por dia</div>
          <button onClick={() => setDia(null)} className={cn("block w-full px-3 py-2 text-left text-sm hover:bg-muted", !dia && "bg-accent")}>
            Todos os dias
          </button>
          {[...calc.dias.entries()].map(([d, v]) => (
            <button key={d} onClick={() => setDia(d)} className={cn("block w-full border-t px-3 py-2 text-left hover:bg-muted", dia === d && "bg-accent")}>
              <div className="flex justify-between text-sm">
                <span className="num">{d === "sem data" ? d : dataBR(d)}</span>
                <span className="text-xs text-muted-foreground">{v.n}</span>
              </div>
              <div className="num flex justify-between text-xs">
                <span className="text-credit">+{brl(v.cred / 100)}</span>
                <span className="text-debit">−{brl(v.deb / 100)}</span>
              </div>
            </button>
          ))}
        </aside>

        <div className="min-w-0">
          <div className="mb-3 flex gap-2">
            <Button size="sm" variant={filtro === "todos" ? "default" : "outline"} onClick={() => setFiltro("todos")}>
              Todos ({lanc.length})
            </Button>
            <Button size="sm" variant={filtro === "duvidas" ? "default" : "outline"} onClick={() => setFiltro("duvidas")}>
              <AlertTriangle className="h-3.5 w-3.5" /> Dúvidas ({calc.abertas})
            </Button>
          </div>
          <div className="overflow-x-auto rounded-lg border bg-card">
            <table className="w-full text-sm">
              <thead className="bg-ledger text-left text-xs text-muted-foreground">
                <tr>
                  <th className="p-2">Data</th>
                  <th className="p-2">Histórico</th>
                  <th className="p-2">Documento</th>
                  <th className="p-2 text-right">Crédito</th>
                  <th className="p-2 text-right">Débito</th>
                  <th className="p-2 text-right">Saldo extrato</th>
                  <th className="p-2 text-right">Saldo calc.</th>
                  <th className="p-2"></th>
                </tr>
              </thead>
              <tbody>
                {visiveis.map((l) => {
                  const duv = l.duvida && !l.conferido;
                  return (
                    <Fragment key={l.id}>
                      <tr key={l.id} className={cn("border-t align-top", duv && "bg-doubt", l.aplicacao_automatica && "text-muted-foreground")}>
                        <td className="p-1">
                          <Campo valor={l.data ?? ""} tipo="date" onSalvar={(v) => salvar(l.id, { data: v || null })} />
                        </td>
                        <td className="min-w-72 p-1">
                          <Campo valor={l.historico} onSalvar={(v) => salvar(l.id, { historico: v })} />
                          {l.aplicacao_automatica && <div className="px-1 text-xs">aplicação automática · fora da conferência</div>}
                        </td>
                        <td className="p-1">
                          <Campo valor={l.documento} mono onSalvar={(v) => salvar(l.id, { documento: v })} />
                        </td>
                        <td className="p-1 text-credit">
                          <CampoValor valor={l.credito} onSalvar={(v) => salvar(l.id, { credito: v })} />
                        </td>
                        <td className="p-1 text-debit">
                          <CampoValor valor={l.debito} onSalvar={(v) => salvar(l.id, { debito: v })} />
                        </td>
                        <td className="num p-2 text-right">{brl(l.saldo)}</td>
                        <td className="num p-2 text-right text-muted-foreground">{brl(calc.corre.get(l.id)! / 100)}</td>
                        <td className="p-1">
                          {l.duvida && (
                            <Button
                              size="sm"
                              variant={l.conferido ? "ghost" : "outline"}
                              title={l.conferido ? "Desmarcar conferido" : "Marcar como conferido"}
                              onClick={() => salvar(l.id, { conferido: !l.conferido })}
                            >
                              <Check className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </td>
                      </tr>
                      {duv && (
                        <tr key={l.id + "-d"} className="bg-doubt">
                          <td colSpan={8} className="px-3 pb-2 text-xs text-doubt-foreground">
                            <AlertTriangle className="mr-1 inline h-3 w-3" />
                            {l.duvida} — confira na página {l.pagina} do PDF, ajuste se necessário e marque como conferido.
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
            {visiveis.length === 0 && <p className="p-6 text-sm text-muted-foreground">Nenhum lançamento neste filtro.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

function Kpi({ label, valor }: { label: string; valor: string }) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="num mt-1 text-lg">{valor || "—"}</div>
    </div>
  );
}

function Campo({ valor, onSalvar, tipo = "text", mono }: { valor: string; onSalvar: (v: string) => void; tipo?: string; mono?: boolean }) {
  return (
    <input
      key={valor}
      type={tipo}
      defaultValue={valor}
      onBlur={(e) => e.target.value !== valor && onSalvar(e.target.value)}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      className={cn("w-full rounded bg-transparent px-1 py-1 hover:bg-background focus:bg-background focus:outline-none focus:ring-1 focus:ring-ring", mono && "num text-xs")}
    />
  );
}

function CampoValor({ valor, onSalvar }: { valor: number | null; onSalvar: (v: number | null) => void }) {
  const txt = brl(valor);
  return (
    <input
      key={txt}
      defaultValue={txt}
      onBlur={(e) => {
        if (e.target.value === txt) return;
        const n = parseValor(e.target.value);
        if (n !== null && (isNaN(n) || n < 0)) {
          toast.error("Valor inválido. Use o formato 1.234,56");
          e.target.value = txt;
          return;
        }
        onSalvar(n);
      }}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      className="num w-28 rounded bg-transparent px-1 py-1 text-right hover:bg-background focus:bg-background focus:outline-none focus:ring-1 focus:ring-ring"
    />
  );
}
