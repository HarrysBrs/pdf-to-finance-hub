import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Upload, FileText, AlertTriangle, CheckCircle2, ChevronLeft, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { converterPdf } from "@/lib/extratos/pdf-browser";
import { brl, competenciaLabel } from "@/lib/extratos/format";

export const Route = createFileRoute("/_authenticated/empresas/$empresaId")({
  head: () => ({
    meta: [
      { title: "Extratos da empresa — Razão" },
      { name: "description", content: "Converta e organize os extratos bancários da empresa por mês." },
      { property: "og:title", content: "Extratos da empresa — Razão" },
      { property: "og:description", content: "Converta e organize os extratos bancários da empresa por mês." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: EmpresaPage,
});

const BANCOS = "Banco do Brasil, Banrisul, Itaú, Santander e Bradesco (com revisão)";

function EmpresaPage() {
  const { empresaId } = Route.useParams();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [processando, setProcessando] = useState<string | null>(null);

  const empresa = useQuery({
    queryKey: ["empresa", empresaId],
    queryFn: async () => {
      const { data, error } = await supabase.from("empresas").select("*").eq("id", empresaId).single();
      if (error) throw error;
      return data;
    },
  });
  const extratos = useQuery({
    queryKey: ["extratos", empresaId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("extratos")
        .select("id, banco, agencia, conta, competencia, saldo_inicial, saldo_final, arquivo_nome, created_at, lancamentos(duvida, conferido)")
        .eq("empresa_id", empresaId)
        .order("competencia", { ascending: false })
        .order("banco");
      if (error) throw error;
      return data;
    },
  });

  async function enviar(files: FileList | null) {
    if (!files?.length) return;
    let ultimo: string | null = null;
    for (const file of Array.from(files)) {
      setProcessando(file.name);
      try {
        const r = await converterPdf(file, (s) =>
          setProcessando(s === "ocr" ? `${file.name} (lendo por reconhecimento de imagem, pode levar até 1 minuto)` : file.name),
        );
        if ("erro" in r) {
          toast.error(
            r.erro === "sem-texto"
              ? `${file.name}: o PDF é uma imagem escaneada, sem texto para ler. Envie o extrato baixado direto do banco.`
              : `${file.name}: formato de banco não reconhecido. Hoje são lidos: ${BANCOS}.`,
            { duration: 10000 },
          );
          continue;
        }
        const x = r.resultado!;
        const competencia = (x.periodoInicio ?? x.transacoes[0]?.data ?? "").slice(0, 7);
        if (!competencia) {
          toast.error(`${file.name}: não foi possível identificar o mês do extrato.`);
          continue;
        }
        const { data: ext, error } = await supabase
          .from("extratos")
          .insert({
            empresa_id: empresaId,
            banco: x.banco,
            agencia: x.agencia,
            conta: x.conta,
            titular: x.titular,
            competencia,
            periodo_inicio: x.periodoInicio,
            periodo_fim: x.periodoFim,
            saldo_inicial: x.saldoInicial,
            saldo_final: x.saldoFinal,
            arquivo_nome: file.name,
            avisos: x.avisos,
          })
          .select("id")
          .single();
        if (error) throw error;
        const rows = x.transacoes.map((t, i) => ({
          extrato_id: ext.id,
          ordem: i + 1,
          data: t.data || null,
          historico: t.historico,
          documento: t.documento,
          credito: t.credito,
          debito: t.debito,
          saldo: t.saldo,
          aplicacao_automatica: !!t.aplicacaoAutomatica,
          duvida: t.duvida ?? null,
          pagina: t.pagina,
        }));
        for (let i = 0; i < rows.length; i += 500) {
          const { error: e2 } = await supabase.from("lancamentos").insert(rows.slice(i, i + 500));
          if (e2) throw e2;
        }
        const duvidas = rows.filter((r) => r.duvida).length;
        toast[x.fechou && !duvidas ? "success" : "warning"](
          `${x.banco} ${x.conta}: ${rows.length} lançamentos. ${x.fechou ? "Saldo conferido." : "Saldo NÃO fechou — revise."}${duvidas ? ` ${duvidas} dúvida(s).` : ""}`,
        );
        ultimo = ext.id;
      } catch (e) {
        toast.error(`${file.name}: ${(e as Error).message}`);
      }
    }
    setProcessando(null);
    if (input.current) input.current.value = "";
    qc.invalidateQueries({ queryKey: ["extratos", empresaId] });
    qc.invalidateQueries({ queryKey: ["empresas"] });
    if (ultimo && files.length === 1) navigate({ to: "/extratos/$extratoId", params: { extratoId: ultimo } });
  }

  const porMes = new Map<string, NonNullable<typeof extratos.data>>();
  for (const e of extratos.data ?? []) {
    if (!porMes.has(e.competencia)) porMes.set(e.competencia, []);
    porMes.get(e.competencia)!.push(e);
  }

  return (
    <div>
      <Link to="/empresas" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="h-4 w-4" /> Empresas
      </Link>
      <h1 className="mt-2 text-3xl">{empresa.data?.nome ?? "…"}</h1>
      {empresa.data?.cnpj && <p className="num text-sm text-muted-foreground">{empresa.data.cnpj}</p>}
      <Button variant="outline" className="mt-3" asChild>
        <Link to="/contas/$empresaId" params={{ empresaId }}>Contas e classificações</Link>
        </Button>
        <Button className="ml-2 mt-3" asChild>
          <Link to="/planilha/$empresaId" params={{ empresaId }}>Planilha → TXT</Link>
      </Button>

      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          enviar(e.dataTransfer.files);
        }}
        className="mt-6 flex flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed border-input bg-card p-10 text-center"
      >
        {processando ? (
          <>
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm">Lendo {processando}…</p>
          </>
        ) : (
          <>
            <Upload className="h-8 w-8 text-primary" />
            <p className="font-medium">Arraste os extratos em PDF aqui</p>
            <p className="text-sm text-muted-foreground">Bancos suportados: {BANCOS}. O mês é identificado pelo próprio extrato.</p>
            <Button onClick={() => input.current?.click()}>Escolher arquivos</Button>
          </>
        )}
        <input ref={input} type="file" accept="application/pdf" multiple hidden onChange={(e) => enviar(e.target.files)} />
      </div>

      <div className="mt-8 space-y-8">
        {[...porMes.entries()].map(([mes, lista]) => (
          <section key={mes}>
            <h2 className="mb-3 text-xl capitalize">{competenciaLabel(mes)}</h2>
            <div className="divide-y rounded-lg border bg-card">
              {lista.map((e) => {
                const lanc = e.lancamentos as { duvida: string | null; conferido: boolean }[];
                const abertas = lanc.filter((l) => l.duvida && !l.conferido).length;
                return (
                  <Link key={e.id} to="/extratos/$extratoId" params={{ extratoId: e.id }} className="flex items-center gap-4 p-4 hover:bg-muted">
                    <FileText className="h-5 w-5 text-primary" />
                    <div className="flex-1">
                      <div className="font-medium">
                        {e.banco} <span className="num text-sm text-muted-foreground">ag {e.agencia} · cc {e.conta}</span>
                      </div>
                      <div className="text-xs text-muted-foreground">{e.arquivo_nome} · {lanc.length} lançamentos</div>
                    </div>
                    <div className="num text-right text-sm">
                      <div className="text-muted-foreground">Inicial {brl(e.saldo_inicial)}</div>
                      <div>Final {brl(e.saldo_final)}</div>
                    </div>
                    {abertas ? (
                      <span className="flex items-center gap-1 rounded bg-doubt px-2 py-1 text-xs text-doubt-foreground">
                        <AlertTriangle className="h-3.5 w-3.5" /> {abertas} dúvida(s)
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-xs text-ok">
                        <CheckCircle2 className="h-3.5 w-3.5" /> sem dúvidas
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </section>
        ))}
        {extratos.data?.length === 0 && <p className="text-sm text-muted-foreground">Nenhum extrato convertido para esta empresa.</p>}
      </div>
    </div>
  );
}
