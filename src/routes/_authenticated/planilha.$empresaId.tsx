import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { ChevronLeft, FileSpreadsheet, Download, Save, AlertTriangle, CheckCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Escolha } from "@/components/contabilidade-select";
import { cadastrosQuery } from "@/lib/extratos/cadastros";
import { lerPlanilha, gerarTxtLancamentos, CAMPOS_HISTORICO, type Partida } from "@/lib/extratos/conciliacao";
import { lerLinhas, novidades, lancamentos, LAYOUT_PADRAO, type Layout, type ContasEmpresa } from "@/lib/extratos/planilha";
import { brl, dataBR } from "@/lib/extratos/format";
import { PainelConferencia, ChipConferencia } from "@/components/painel-conferencia";
import { useConferencia } from "@/lib/extratos/use-conferencia";

export const Route = createFileRoute("/_authenticated/planilha/$empresaId")({
  head: () => ({ meta: [{ title: "Planilha financeira → TXT — Razão" }, { name: "description", content: "Importe a planilha de pagamentos ou recebimentos do cliente, confira as linhas e gere o TXT contábil." }, { property: "og:title", content: "Planilha financeira → TXT — Razão" }, { property: "og:description", content: "Da planilha do cliente ao arquivo de importação contábil." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: PlanilhaPage,
});

const CAMPOS: [keyof Layout, string, boolean][] = [["data", "Data do pagamento", true], ["valor", "Valor pago (total)", true], ["fornecedor", "Fornecedor / cliente", true], ["categoria", "Categoria / classificação", true], ["documento", "Documento fiscal", false], ["historico", "Histórico", false], ["juros", "Juros", false], ["desconto", "Desconto", false], ["colunaForma", "Forma de pagamento (BAN, CAR…)", false]];

/** "1081 100,00 + 359 10,00" — mostra cada partida; conta ausente aparece como "?". */
const partidas = (ps: Partida[]) => ps.map((p) => `${p.conta || "?"}${ps.length > 1 ? ` ${brl(p.valor)}` : ""}`).join(" + ");

function PlanilhaPage() {
  const { empresaId } = Route.useParams();
  const qc = useQueryClient();
  const cad = useQuery(cadastrosQuery(empresaId));
  const emp = useQuery({ queryKey: ["empresa", empresaId], queryFn: async () => { const r = await supabase.from("empresas").select("*").eq("id", empresaId).single(); if (r.error) throw r.error; return r.data; } });
  const [abas, setAbas] = useState<{ nome: string; linhas: unknown[][] }[]>([]);
  const [arquivo, setArquivo] = useState("");
  const [lay, setLay] = useState<Layout | null>(null);
  const [conf, setConf] = useState<Record<string, boolean>>({});
  const [ign, setIgn] = useState<Record<string, boolean>>({});
  const [novo, setNovo] = useState<Record<string, string>>({});
  const [usarForn, setUsarForn] = useState<Record<string, boolean>>({});
  const [ce, setCe] = useState<ContasEmpresa | null>(null);
  const layout: Layout = useMemo(() => lay ?? { ...LAYOUT_PADRAO, ...((emp.data?.layout_planilha as Partial<Layout>) ?? {}) }, [lay, emp.data]);
  const contasEmp: ContasEmpresa = ce ?? { conta_juros_pagos: emp.data?.conta_juros_pagos ?? "", conta_descontos_obtidos: emp.data?.conta_descontos_obtidos ?? "", conta_juros_recebidos: emp.data?.conta_juros_recebidos ?? "", conta_descontos_concedidos: emp.data?.conta_descontos_concedidos ?? "" };
  const set = (p: Partial<Layout>) => setLay({ ...layout, ...p });
  const aba = abas.find((a) => a.nome === layout.aba) ?? abas[0];
  const cab = (aba?.linhas[layout.cabecalho] ?? []).map((v, i) => ({ value: String(i), label: `${String.fromCharCode(65 + (i % 26))} · ${String(v || "(sem título)")}` }));
  const prontos = !!aba && !!layout.data && !!layout.valor;
  const linhas = useMemo(() => (prontos && aba ? lerLinhas(aba.linhas, layout) : []), [prontos, aba, layout]);
  const regras = cad.data?.regras ?? [], ents = cad.data?.entidades ?? [];
  const nov = useMemo(() => novidades(linhas, regras, ents), [linhas, regras, ents]);
  const ativas = linhas.filter((l) => !ign[l.id]);
  const conferencia = useConferencia({ empresaId, arquivo, todas: linhas, layout, conf, setConf, ign, setIgn });
  const calc = useMemo(() => Object.fromEntries(ativas.map((l) => [l.id, lancamentos(l, layout, regras, ents, contasEmp)])), [ativas, layout, regras, ents, contasEmp]);
  const dias = [...new Set(ativas.map((l) => l.data))].sort();
  const conferidas = ativas.filter((l) => conf[l.id]);
  const comJuros = ativas.some((l) => l.juros > 0 || l.desconto > 0);

  async function abrir(f: File) { try { const a = await lerPlanilha(f); setAbas(a); setArquivo(f.name); setConf({}); setIgn({}); if (!a.some((x) => x.nome === layout.aba)) set({ aba: a[0]?.nome ?? "" }); } catch { toast.error("Não foi possível ler esta planilha."); } }
  async function salvarLayout() { const r = await supabase.from("empresas").update({ layout_planilha: layout as never, ...contasEmp }).eq("id", empresaId); if (r.error) toast.error(r.error.message); else { toast.success("Posições salvas para esta empresa"); qc.invalidateQueries({ queryKey: ["empresa", empresaId] }); } }
  async function cadastrarCategoria(k: string, categoria: string, natureza: string) {
    const usar = !!usarForn[k], conta = (novo[k] ?? "").trim();
    if (!usar && !/^\d+$/.test(conta)) { toast.error("Informe a conta contábil (só números) ou marque 'usar conta do fornecedor'."); return; }
    const r = await supabase.from("regras_contabeis").upsert({ empresa_id: empresaId, classificacao: categoria, natureza, usar_entidade: usar, conta_contrapartida: usar ? "" : conta }, { onConflict: "empresa_id,classificacao,natureza" });
    if (r.error) toast.error(r.error.message); else qc.invalidateQueries({ queryKey: ["cadastros-contabeis", empresaId] });
  }
  async function cadastrarFornecedor(nome: string) {
    const conta = (novo[`f|${nome}`] ?? "").trim();
    if (!/^\d+$/.test(conta)) { toast.error("Informe a conta contábil (só números)."); return; }
    const r = await supabase.from("entidades_contabeis").upsert({ empresa_id: empresaId, nome, conta_contabil: conta }, { onConflict: "empresa_id,nome" });
    if (r.error) toast.error(r.error.message); else qc.invalidateQueries({ queryKey: ["cadastros-contabeis", empresaId] });
  }
  function baixar() {
    if (nov.categorias.length || nov.fornecedores.length) { toast.error("Cadastre as categorias e fornecedores novos antes de gerar o TXT."); return; }
    if (!conferidas.length) { toast.error("Confira ao menos uma linha."); return; }
    const pend = conferidas.filter((l) => l.erro || calc[l.id]!.falta.length);
    if (pend.length) { toast.error(`${pend.length} linha(s) conferida(s) com pendência — veja as marcadas em vermelho.`); return; }
    if (conferencia.extratoId && conferencia.resultado) {
      const semConfirmar = conferidas.filter((l) => { const st = conferencia.status[l.id]; return st && (st.estado === "sem-extrato" || st.estado === "recusada" || st.estado === "sugerida"); });
      if (semConfirmar.length) toast.warning(`${semConfirmar.length} linha(s) do TXT não foram confirmadas no extrato (veja "Faltam no extrato" e as sugestões).`);
    }
    try {
      const bytes = gerarTxtLancamentos(conferidas.map((l) => calc[l.id]!.lancamento));
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "text/plain" }));
      const a = document.createElement("a"); a.href = url; a.download = `Importar_${arquivo.replace(/\.[^.]+$/, "")}.txt`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
      if (conferidas.length < ativas.length) toast.warning(`${ativas.length - conferidas.length} linha(s) não conferida(s) ficaram fora do TXT.`);
    } catch (e) { toast.error((e as Error).message); }
  }

  return <div>
    <Link to="/empresas/$empresaId" params={{ empresaId }} className="flex items-center gap-1 text-sm text-muted-foreground"><ChevronLeft className="size-4" />{emp.data?.nome || "Empresa"}</Link>
    <h1 className="mt-2 text-3xl">Planilha financeira → TXT</h1>
    <p className="mt-1 text-muted-foreground">Envie a planilha de pagamentos e/ou recebimentos do cliente. Cada aba pode ser lida separadamente.</p>

    <label className="mt-6 flex cursor-pointer items-center gap-3 border border-dashed p-5 hover:bg-muted"><FileSpreadsheet className="size-6" /><span>{arquivo || "Escolher planilha (.xls, .xlsx)"}</span><input aria-label="Planilha do cliente" type="file" accept=".xls,.xlsx,.csv" className="sr-only" onChange={(e) => e.target.files?.[0] && abrir(e.target.files[0])} /></label>

    {aba && <section className="mt-6 border-y py-5">
      <h2 className="text-xl">1. Onde estão os dados nesta planilha</h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Escolha label="Aba" value={aba.nome} onChange={(v) => set({ aba: v })} options={abas.map((a) => ({ value: a.nome, label: a.nome }))} />
        <label className="grid gap-1 text-sm">Linha do cabeçalho<Input type="number" min={1} value={layout.cabecalho + 1} onChange={(e) => set({ cabecalho: Math.max(0, Number(e.target.value) - 1) })} /></label>
        <Escolha label="A planilha contém" value={layout.modo} onChange={(v) => set({ modo: v as Layout["modo"] })} options={[{ value: "pagamento", label: "Só pagamentos" }, { value: "recebimento", label: "Só recebimentos" }, { value: "sinal", label: "Ambos (negativo = pagamento)" }, { value: "coluna", label: "Ambos (indicado numa coluna)" }]} />
        <Escolha label="Conta contábil do banco" value={layout.contaBanco} onChange={(v) => set({ contaBanco: v })} options={[{ value: "", label: "Escolha…" }, ...(cad.data?.bancos ?? []).map((b) => ({ value: b.conta_contabil, label: `${b.banco} ${b.conta} · ${b.conta_contabil}` }))]} />
        {layout.modo === "coluna" && <><Escolha label="Coluna do tipo" value={layout.colunaTipo} onChange={(v) => set({ colunaTipo: v })} options={[{ value: "", label: "—" }, ...cab]} /><label className="grid gap-1 text-sm">Texto que indica recebimento<Input value={layout.textoRecebimento} onChange={(e) => set({ textoRecebimento: e.target.value })} /></label></>}
        {CAMPOS.map(([k, label, obr]) => <Escolha key={k} label={label + (obr ? " *" : "")} value={String(layout[k])} onChange={(v) => set({ [k]: v })} options={[{ value: "", label: "— não tem —" }, ...cab]} />)}
      </div>
      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <label className="grid gap-1 text-sm">Histórico quando tem documento<Input value={layout.modeloComDoc} onChange={(e) => set({ modeloComDoc: e.target.value })} /></label>
        <label className="grid gap-1 text-sm">Histórico quando não tem documento<Input value={layout.modeloSemDoc} onChange={(e) => set({ modeloSemDoc: e.target.value })} /></label>
      </div>
      <label className="mt-3 grid max-w-md gap-1 text-sm">Formas de pagamento que não passam pelo banco, separadas por vírgula (ex.: CAR)<Input value={layout.formasForaDoBanco} placeholder="CAR" onChange={(e) => set({ formasForaDoBanco: e.target.value })} /></label>
      <p className="mt-1 text-xs text-muted-foreground">Campos: {Object.entries(CAMPOS_HISTORICO).map(([k, v]) => `{${k}} = ${v}`).join(" · ")}</p>
      {!layout.contaBanco && <p className="mt-2 text-sm text-destructive">Sem conta do banco? <Link to="/contas/$empresaId" params={{ empresaId }} className="underline">Cadastre em Contas e classificações</Link>.</p>}
      {comJuros && <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{([["conta_juros_pagos", "Conta juros pagos"], ["conta_descontos_obtidos", "Conta descontos obtidos"], ["conta_juros_recebidos", "Conta juros recebidos"], ["conta_descontos_concedidos", "Conta descontos concedidos"]] as const).map(([k, l]) => <label key={k} className="grid gap-1 text-sm">{l}<Input inputMode="numeric" value={contasEmp[k]} onChange={(e) => setCe({ ...contasEmp, [k]: e.target.value.trim() })} /></label>)}</div>}
      <Button className="mt-4" variant="outline" onClick={salvarLayout}><Save />Salvar posições para esta empresa</Button>
    </section>}

    {prontos && (nov.categorias.length > 0 || nov.fornecedores.length > 0) && <section className="mt-6 border border-destructive/50 p-5" role="alert">
      <h2 className="flex items-center gap-2 text-xl"><AlertTriangle className="size-5 text-destructive" />2. Cadastros novos encontrados</h2>
      <p className="text-sm text-muted-foreground">O TXT fica bloqueado até cadastrar. Categoria: escolha uma conta própria (impostos, taxas…) ou "usar conta do fornecedor".</p>
      {nov.categorias.map((c) => { const k = `${c.categoria}|${c.natureza}`; return <div key={k} className="mt-3 flex flex-wrap items-center gap-2"><span className="min-w-56 flex-1 font-medium">{c.categoria} <span className="text-xs text-muted-foreground">({c.natureza})</span></span><label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={!!usarForn[k]} onChange={(e) => setUsarForn({ ...usarForn, [k]: e.target.checked })} />usar conta do fornecedor</label>{!usarForn[k] && <Input aria-label={`Conta de ${c.categoria}`} className="w-32" inputMode="numeric" placeholder="Conta" value={novo[k] ?? ""} onChange={(e) => setNovo({ ...novo, [k]: e.target.value })} />}<Button size="sm" onClick={() => cadastrarCategoria(k, c.categoria, c.natureza)}>Cadastrar</Button></div>; })}
      {nov.fornecedores.map((f) => <div key={f} className="mt-3 flex flex-wrap items-center gap-2"><span className="min-w-56 flex-1 font-medium">{f} <span className="text-xs text-muted-foreground">(fornecedor/cliente)</span></span><Input aria-label={`Conta de ${f}`} className="w-32" inputMode="numeric" placeholder="Conta" value={novo[`f|${f}`] ?? ""} onChange={(e) => setNovo({ ...novo, [`f|${f}`]: e.target.value })} /><Button size="sm" onClick={() => cadastrarFornecedor(f)}>Cadastrar</Button></div>)}
    </section>}

    {prontos && <section className="mt-6">
      <PainelConferencia c={conferencia} />
      <div className="mt-8 flex flex-wrap items-center gap-3"><h2 className="flex-1 text-xl">4. Conferência das linhas ({conferidas.length}/{ativas.length} conferidas)</h2>
        <Button variant="outline" onClick={() => setConf(Object.fromEntries(ativas.map((l) => [l.id, true])))}><CheckCheck />Conferir todas</Button>
        <Button onClick={baixar}><Download />Gerar TXT</Button></div>
      {dias.map((d) => { const doDia = ativas.filter((l) => l.data === d); return <div key={d} className="mt-4 border">
        <div className="flex items-center gap-3 bg-muted px-3 py-2 text-sm"><strong className="flex-1">{d ? dataBR(d) : "Sem data"}</strong><span>{doDia.length} linhas · {brl(doDia.reduce((s, l) => s + (l.valor ?? 0), 0))}</span><Button size="sm" variant="ghost" onClick={() => setConf({ ...conf, ...Object.fromEntries(doDia.map((l) => [l.id, true])) })}>Conferir dia</Button></div>
        {doDia.map((l) => { const c = calc[l.id]!; const pend = [l.erro, ...c.falta.map((f) => `falta ${f}`)].filter(Boolean).join("; "); return <div key={l.id} className="flex items-start gap-3 border-t px-3 py-2 text-sm">
          <input type="checkbox" aria-label={`Conferir linha ${l.linha}`} className="mt-1" checked={!!conf[l.id]} onChange={(e) => setConf({ ...conf, [l.id]: e.target.checked })} />
          <div className="min-w-0 flex-1"><p className="break-words">{c.lancamento.historico}</p><p className="text-xs text-muted-foreground">Linha {l.linha} · {l.categoria} · {l.natureza} · D {partidas(c.lancamento.debitos)} / C {partidas(c.lancamento.creditos)}{l.juros > 0 && ` · juros ${brl(l.juros)}`}{l.desconto > 0 && ` · desconto ${brl(l.desconto)}`}</p>{pend && <p className="text-xs text-destructive">{pend}</p>}</div>
          <ChipConferencia s={conferencia.status[l.id]} />
          <span className="tabular-nums">{brl(l.valor)}</span>
          <Button size="sm" variant="ghost" onClick={() => setIgn({ ...ign, [l.id]: true })}>Ignorar</Button>
        </div>; })}
      </div>; })}
      {Object.values(ign).some(Boolean) && <Button className="mt-3" variant="ghost" onClick={() => setIgn({})}>Mostrar linhas ignoradas</Button>}
    </section>}
  </div>;
}
