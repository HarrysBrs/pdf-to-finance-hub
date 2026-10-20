import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ChevronLeft, Plus, Trash2, Landmark, Users, ListFilter } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Escolha } from "@/components/contabilidade-select";
import { cadastrosQuery } from "@/lib/extratos/cadastros";
import { ImportarPlano } from "@/components/importar-plano";
import type { Natureza } from "@/lib/extratos/conciliacao";

export const Route = createFileRoute("/_authenticated/contas/$empresaId")({
  head: () => ({ meta: [{ title: "Contas e classificações — Razão" }, { name:"description", content:"Cadastre as contas bancárias, fornecedores, clientes e classificações da empresa para a importação contábil." }, { property:"og:title",content:"Contas e classificações — Razão" }, { property:"og:description",content:"Contas contábeis por empresa, classificação e fornecedor ou cliente." }, { property:"og:type",content:"website" }, { name:"twitter:card",content:"summary" }] }),
  component: ContasPage,
});
function ContasPage() {
  const { empresaId } = Route.useParams();
  const qc = useQueryClient();
  const q = useQuery(cadastrosQuery(empresaId));
  const empresa = useQuery({ queryKey:["empresa",empresaId],queryFn:async()=>{const r=await supabase.from("empresas").select("*").eq("id",empresaId).single();if(r.error)throw r.error;return r.data;} });
  const [tab,setTab] = useState("bancos");
  const [nome,setNome] = useState(""); const [conta,setConta] = useState(""); const [contabil,setContabil] = useState("");
  const [natureza,setNatureza] = useState<Natureza>("pagamento"); const [usar,setUsar] = useState(false); const [busy,setBusy]=useState(false);
  async function adicionar(e: React.FormEvent) {
    e.preventDefault(); if(!nome.trim())return;
    if(!(tab === "regras" && usar) && !/^\d+$/.test(contabil.trim())) { toast.error("Informe uma conta contábil numérica.");return; }
    setBusy(true);
    const comum={empresa_id:empresaId};
    const r = tab === "bancos" ? await supabase.from("contas_bancarias").upsert({...comum,banco:nome.trim(),conta:conta.trim(),conta_contabil:contabil.trim()},{onConflict:"empresa_id,banco,conta"}) : tab === "entidades" ? await supabase.from("entidades_contabeis").upsert({...comum,nome:nome.trim(),conta_contabil:contabil.trim()},{onConflict:"empresa_id,nome"}) : await supabase.from("regras_contabeis").upsert({...comum,classificacao:nome.trim(),natureza,usar_entidade:usar,conta_contrapartida:usar?"":contabil.trim()},{onConflict:"empresa_id,classificacao,natureza"});
    setBusy(false);if(r.error){toast.error(r.error.message);return;} setNome("");setConta("");setContabil("");qc.invalidateQueries({queryKey:["cadastros-contabeis",empresaId]});toast.success("Cadastro salvo");
  }
  async function remover(id:string) {
    if(!confirm("Excluir este cadastro?"))return;
    const table=tab === "bancos"?"contas_bancarias":tab === "entidades"?"entidades_contabeis":"regras_contabeis";
    const r=await supabase.from(table).delete().eq("id",id).eq("empresa_id",empresaId);if(r.error)toast.error(r.error.message);else qc.invalidateQueries({queryKey:["cadastros-contabeis",empresaId]});
  }
  const lista = tab === "bancos" ? (q.data?.bancos??[]).map(b=>({id:b.id,nome:`${b.banco} · ${b.conta||"todas as contas"}`,descricao:b.conta_contabil})) : tab === "entidades" ? (q.data?.entidades??[]).map(e=>({id:e.id,nome:e.nome,descricao:e.conta_contabil})) : (q.data?.regras??[]).map(r=>({id:r.id,nome:r.classificacao,descricao:`${r.natureza} · ${r.usar_entidade?"Conta do fornecedor/cliente":r.conta_contrapartida}`}));
  return <div><Link to="/empresas/$empresaId" params={{empresaId}} className="flex items-center gap-1 text-sm text-muted-foreground"><ChevronLeft className="size-4"/>{empresa.data?.nome||"Empresa"}</Link><h1 className="mt-2 text-3xl">Contas e classificações</h1>
    <div className="mt-6 flex flex-wrap gap-2">{[{id:"bancos",label:"Bancos",icon:Landmark},{id:"entidades",label:"Fornecedores e clientes",icon:Users},{id:"regras",label:"Classificações",icon:ListFilter}].map(t=><Button key={t.id} variant={tab===t.id?"default":"outline"} onClick={()=>{setTab(t.id);setNome("");setContabil("");}}><t.icon/>{t.label}</Button>)}</div>
    {tab==="entidades"&&<ImportarPlano empresaId={empresaId} onFim={()=>qc.invalidateQueries({queryKey:["cadastros-contabeis",empresaId]})}/>}
    <form onSubmit={adicionar} className="mt-6 grid items-end gap-3 border-y py-5 sm:grid-cols-2 lg:grid-cols-4">
      <label className="grid gap-1 text-sm">{tab==="bancos"?"Banco":tab==="entidades"?"Fornecedor / cliente":"Classificação"}<Input aria-label={tab==="bancos"?"Banco":tab==="entidades"?"Fornecedor / cliente":"Classificação"} value={nome} onChange={e=>setNome(e.target.value)} required /></label>
      {tab==="bancos"&&<label className="grid gap-1 text-sm">Conta bancária<Input aria-label="Conta bancária" value={conta} onChange={e=>setConta(e.target.value)}/></label>}
      {tab==="regras"&&<><Escolha label="Natureza" value={natureza} onChange={v=>setNatureza(v as Natureza)} options={[{value:"pagamento",label:"Pagamento"},{value:"recebimento",label:"Recebimento"}]}/><label className="flex h-9 items-center gap-2 text-sm"><input type="checkbox" checked={usar} onChange={e=>setUsar(e.target.checked)}/>Usar conta do fornecedor/cliente</label></>}
      {!(tab==="regras"&&usar)&&<label className="grid gap-1 text-sm">Conta contábil<Input aria-label="Conta contábil" inputMode="numeric" value={contabil} onChange={e=>setContabil(e.target.value)} required/></label>}
      <Button type="submit" disabled={busy}><Plus/>Salvar cadastro</Button>
    </form>
    {q.isError&&<p role="alert" className="mt-4 text-destructive">Não foi possível carregar os cadastros.</p>}
    <div className="mt-6 divide-y">{lista.map(l=><div key={l.id} className="flex items-center gap-3 py-4"><div className="min-w-0 flex-1"><p className="break-words font-medium">{l.nome}</p><p className="text-sm text-muted-foreground">{l.descricao}</p></div><Button variant="ghost" size="icon" title="Excluir cadastro" aria-label={`Excluir ${l.nome}`} onClick={()=>remover(l.id)}><Trash2/></Button></div>)}{!q.isLoading&&!lista.length&&<p className="text-muted-foreground">Nenhum cadastro nesta categoria.</p>}</div>
  </div>;
}