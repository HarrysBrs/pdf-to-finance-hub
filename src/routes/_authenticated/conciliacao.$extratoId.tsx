import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { ChevronLeft, Upload, Save, Download, Check, AlertTriangle, Plus, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Escolha } from "@/components/contabilidade-select";
import { supabase } from "@/integrations/supabase/client";
import { cadastrosQuery } from "@/lib/extratos/cadastros";
import { brl, dataBR } from "@/lib/extratos/format";
import { cn } from "@/lib/utils";
import { lerPlanilha, mapear, conciliar, movimento, contas, gerarTxt, centavos, type BancoLinha, type ClienteLinha, type Decisao, type Sessao, type Mapa, type TxtLinha } from "@/lib/extratos/conciliacao";
import type { Json } from "@/integrations/supabase/types";

export const Route = createFileRoute("/_authenticated/conciliacao/$extratoId")({
  head: () => ({meta:[{title:"Conciliação e TXT Domínio — Razão"},{name:"description",content:"Concilie o extrato com a planilha do cliente por dia, revise diferenças e gere o TXT contábil."},{property:"og:title",content:"Conciliação e TXT Domínio — Razão"},{property:"og:description",content:"Conciliação diária com revisão manual e exportação contábil para Domínio."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary"}]}),
  component: ConciliacaoPage,
});
const vazio: Sessao = {arquivo:"",clientes:[],decisoes:{},extras:{},campos:["historico","entidade","documento"]};
const mapaVazio: Mapa = {data:"",valor:"",historico:"",classificacao:"",entidade:"",documento:""};
const labels: Record<keyof Mapa,string> = {data:"Data",valor:"Valor",historico:"Histórico",classificacao:"Classificação",entidade:"Fornecedor / cliente",documento:"Documento fiscal"};

function ConciliacaoPage() {
  const {extratoId}=Route.useParams(); const qc=useQueryClient(); const input=useRef<HTMLInputElement>(null);
  const [sessao,setSessao]=useState<Sessao|null>(null); const [dirty,setDirty]=useState(false); const [busy,setBusy]=useState(false);
  const [abas,setAbas]=useState<{nome:string;linhas:unknown[][]}[]>([]); const [aba,setAba]=useState("0"); const [header,setHeader]=useState(1); const [mapa,setMapa]=useState<Mapa>(mapaVazio); const [modo,setModo]=useState("pagamento"); const [arquivo,setArquivo]=useState("");
  const [dia,setDia]=useState(""); const [filtro,setFiltro]=useState("todos");
  const q=useQuery({queryKey:["conciliacao",extratoId],queryFn:async()=>{
    const ext=await supabase.from("extratos").select("*").eq("id",extratoId).single();if(ext.error)throw ext.error;
    const lanc: BancoLinha[]=[];for(let from=0;;from+=1000){const r=await supabase.from("lancamentos").select("id,data,credito,debito,historico,documento,duvida,conferido").eq("extrato_id",extratoId).order("ordem").range(from,from+999);if(r.error)throw r.error;lanc.push(...r.data);if(r.data.length<1000)break;}
    return {ext:ext.data,lanc};
  }});
  const empresaId=q.data?.ext.empresa_id??"";
  const cad=useQuery({...cadastrosQuery(empresaId),enabled:!!empresaId});
  const guardada=q.data?.ext.conciliacao as unknown as Partial<Sessao>|undefined;
  const s: Sessao=sessao??(guardada&&Array.isArray(guardada.clientes)?{...vazio,...guardada} as Sessao:vazio);
  function atualizar(next:Sessao){setSessao(next);setDirty(true);}
  function alterar(id:string,p:Partial<Decisao>){const old=s.decisoes[id];if(!old)return;atualizar({...s,decisoes:{...s.decisoes,[id]:{...old,...p}}});}
  async function salvar(){setBusy(true);try{const r=await supabase.from("extratos").update({conciliacao:s as unknown as Json}).eq("id",extratoId).select("id").single();if(r.error)throw r.error;setDirty(false);qc.invalidateQueries({queryKey:["conciliacao",extratoId]});toast.success("Conciliação salva");}catch(e){toast.error((e as Error).message);}finally{setBusy(false);}}
  async function enviar(file:File|undefined){if(!file)return;if(dirty&&!confirm("Há alterações não salvas. Abrir outra planilha?"))return;setBusy(true);try{const a=await lerPlanilha(file);if(!a.length)throw new Error("A planilha não contém abas.");setAbas(a);setAba("0");setHeader(1);setMapa(mapaVazio);setArquivo(file.name);}catch(e){toast.error((e as Error).message);}finally{setBusy(false);if(input.current)input.current.value="";}}
  function iniciar(){if(!q.data||!mapa.data||!mapa.valor){toast.error("Selecione as colunas de data e valor.");return;}if(s.clientes.length&&!confirm("Substituir a conciliação atual pela nova planilha?"))return;const linhas=abas[Number(aba)]?.linhas;if(!linhas)return;const clientes=mapear(linhas,header-1,mapa,modo as "pagamento"|"recebimento"|"sinal");if(!clientes.length){toast.error("Nenhum lançamento abaixo do cabeçalho.");return;}atualizar({arquivo,clientes,decisoes:conciliar(q.data.lanc,clientes),extras:{},campos:s.campos});setAbas([]);}
  if(q.isError)return <p role="alert" className="text-destructive">Não foi possível carregar o extrato.</p>;
  if(!q.data)return <p className="text-muted-foreground">Carregando…</p>;
  const {ext,lanc}=q.data;
  const contaBanco=cad.data?.bancos.find(b=>b.banco===ext.banco&&b.conta===(ext.conta??""))?.conta_contabil??cad.data?.bancos.find(b=>b.banco===ext.banco&&b.conta==="")?.conta_contabil??"";
  const usados=new Set(Object.values(s.decisoes).map(d=>d.clienteId).filter(Boolean));
  const extras=s.clientes.filter(c=>!usados.has(c.id));
  function resolver(b:BancoLinha,d:Decisao){
    const c=s.clientes.find(c=>c.id===d.clienteId); const m=movimento(b);const fonte=d.fonte==="cliente"&&c?c:null;
    const ac=contas(m.natureza,d.classificacao,d.entidade,contaBanco,cad.data?.regras??[],cad.data?.entidades??[]);
    const hist=s.campos.map(k=>k==="historico"?d.historico:k==="entidade"?d.entidade:k==="documento"?d.documento:d.classificacao).filter(Boolean).join(" · ");
    const linha:TxtLinha={data:fonte?.data??b.data??"",valor:fonte?.valor??m.valor,debito:d.debito||ac.debito,credito:d.credito||ac.credito,historico:hist};
    const erros=[!d.confirmado&&"Revisão pendente",!m.valido&&"Movimento bancário inválido",fonte?.erro,!linha.data&&"Data ausente",!/^\d+$/.test(linha.debito)&&"Conta débito ausente",!/^\d+$/.test(linha.credito)&&"Conta crédito ausente",!hist.trim()&&"Histórico ausente"].filter(Boolean) as string[];
    return {linha,erros,c,m};
  }
  const entradas=lanc.map(b=>({b,d:s.decisoes[b.id]})).filter((e):e is {b:BancoLinha;d:Decisao}=>!!e.d);
  const pendentes=entradas.filter(e=>resolver(e.b,e.d).erros.length>0).length;
  const extrasPendentes=extras.filter(c=>!s.extras[c.id]).length;
  const dias=[...new Set([...lanc.map(b=>b.data??"sem data"),...s.clientes.map(c=>c.data||"sem data")])].sort();
  const visiveis=entradas.filter(e=>(!dia||(e.b.data??"sem data")===dia)&&(filtro!=="pendentes"||resolver(e.b,e.d).erros.length));
  function baixar(){try{
    if(!entradas.length)throw new Error("Inicie uma conciliação antes de baixar.");
    if(pendentes||extrasPendentes)throw new Error("Resolva todos os lançamentos e linhas sem correspondência antes de gerar o TXT.");
    if(extras.some(c=>s.extras[c.id]==="incluir"))throw new Error("Vincule as linhas incluídas a um lançamento manual antes de baixar.");
    const linhas=entradas.map(e=>resolver(e.b,e.d).linha);const bytes=gerarTxt(linhas);const url=URL.createObjectURL(new Blob([new Uint8Array(bytes).buffer],{type:"text/plain;charset=windows-1252"}));const a=document.createElement("a");a.href=url;a.download=`Domínio - ${ext.banco} - ${ext.competencia}.txt`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch(e){toast.error((e as Error).message);}}
  function usarExtrato(){if(s.clientes.length&&!confirm("Substituir a planilha atual pelos dados do extrato?"))return;atualizar({...vazio,arquivo:"Somente extrato",decisoes:conciliar(lanc,[])});}
  async function adicionarManual(c?:ClienteLinha){
    const data=c?.data||prompt("Data do lançamento (AAAA-MM-DD):")||"";
    const valor=c?.valor??Number((prompt("Valor (use vírgula para centavos):")||"").replace(",","."));
    const natureza=c?.natureza??(confirm("É um pagamento (saída do banco)?")?"pagamento":"recebimento");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(data)||!Number.isFinite(valor)||valor<=0){toast.error("Informe data e valor válidos.");return;}
    const historico=c?.historico||prompt("Histórico do lançamento:")||"";if(!historico.trim())return;
    const ordem=await supabase.from("lancamentos").select("ordem").eq("extrato_id",extratoId).order("ordem",{ascending:false}).limit(1);if(ordem.error){toast.error(ordem.error.message);return;}
    const r=await supabase.from("lancamentos").insert({extrato_id:extratoId,ordem:(ordem.data[0]?.ordem??0)+1,data,historico,documento:c?.documento??"",credito:natureza==="recebimento"?valor:null,debito:natureza==="pagamento"?valor:null,duvida:"Lançamento adicionado manualmente na conciliação",conferido:true}).select("id").single();
    if(r.error){toast.error(r.error.message);return;}
    atualizar({...s,decisoes:{...s.decisoes,[r.data.id]:{clienteId:c?.id,fonte:c?"cliente":"extrato",confirmado:false,classificacao:c?.classificacao??"",entidade:c?.entidade??"",documento:c?.documento??"",historico,debito:"",credito:""}}});qc.invalidateQueries({queryKey:["conciliacao",extratoId]});qc.invalidateQueries({queryKey:["extrato",extratoId]});toast.success("Lançamento manual adicionado; revise as contas e salve.");
  }
  return <div>
    <Link to="/extratos/$extratoId" params={{extratoId}} className="flex items-center gap-1 text-sm text-muted-foreground"><ChevronLeft className="size-4"/>{ext.banco} · {ext.competencia}</Link>
    <div className="mt-2 flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-3xl">Conciliação bancária</h1><p className="text-sm text-muted-foreground">{s.arquivo||"Nenhuma planilha anexada"}{dirty?" · alterações não salvas":""}</p></div><div className="flex flex-wrap gap-2"><Button variant="outline" asChild><Link to="/contas/$empresaId" params={{empresaId}}><Settings2/>Contas</Link></Button><Button variant="outline" disabled={busy||!dirty} onClick={salvar}><Save/>Salvar</Button><Button disabled={busy||!entradas.length} onClick={baixar}><Download/>Baixar TXT</Button></div></div>
    <div className="mt-6 flex flex-wrap gap-2 border-y py-4"><Button variant="outline" disabled={busy} onClick={()=>input.current?.click()}><Upload/>Anexar Excel do cliente</Button><Button variant="ghost" onClick={usarExtrato}>Usar somente o extrato</Button><Button variant="ghost" onClick={()=>adicionarManual()}><Plus/>Lançamento manual</Button><input ref={input} hidden type="file" accept=".xlsx,.xls,.csv" onChange={e=>enviar(e.target.files?.[0])}/></div>
    {abas.length>0&&<section className="mt-6 border-b pb-6"><h2 className="text-xl">Colunas da planilha</h2><div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Escolha label="Aba" value={aba} onChange={v=>{setAba(v);setMapa(mapaVazio);}} options={abas.map((a,i)=>({value:String(i),label:a.nome}))}/><label className="grid gap-1 text-sm">Linha do cabeçalho<Input aria-label="Linha do cabeçalho" type="number" min={1} max={abas[Number(aba)]?.linhas.length??1} value={header} onChange={e=>{setHeader(Math.max(1,Number(e.target.value)));setMapa(mapaVazio);}}/></label><Escolha label="Tipo dos valores" value={modo} onChange={setModo} options={[{value:"pagamento",label:"Pagamentos (valores positivos)"},{value:"recebimento",label:"Recebimentos (valores positivos)"},{value:"sinal",label:"Negativo = saída; positivo = entrada"}]}/></div><div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{(Object.keys(mapa) as (keyof Mapa)[]).map(k=><Escolha key={k} label={labels[k]} value={mapa[k]} onChange={v=>setMapa({...mapa,[k]:v})} options={[{value:"",label:k==="data"||k==="valor"?"Selecionar (obrigatório)":"Não informada"},...(abas[Number(aba)]?.linhas[header-1]??[]).map((v,i)=>({value:String(i),label:`${i+1} · ${String(v||"Sem título")}`}))]}/>)}</div><div className="mt-4 overflow-x-auto"><table className="w-full text-xs"><tbody>{abas[Number(aba)]?.linhas.slice(header-1,header+4).map((r,i)=><tr key={i} className={i===0?"bg-ledger font-medium":"border-b"}>{r.map((v,j)=><td key={j} className="max-w-72 p-2">{v instanceof Date?dataBR(v.toISOString().slice(0,10)):String(v??"")}</td>)}</tr>)}</tbody></table></div><div className="mt-4 flex gap-2"><Button onClick={iniciar}>Conciliar por data e valor</Button><Button variant="ghost" onClick={()=>setAbas([])}>Cancelar</Button></div></section>}
    {entradas.length>0&&<>
      <div className="mt-6 grid gap-4 border-b pb-5 sm:grid-cols-3"><div><p className="text-xs text-muted-foreground">Extrato</p><p className="num mt-1 text-xl">{entradas.length} lançamentos</p></div><div><p className="text-xs text-muted-foreground">Pendências para TXT</p><p className={cn("num mt-1 text-xl",pendentes?"text-doubt-foreground":"text-ok")}>{pendentes}</p></div><div><p className="text-xs text-muted-foreground">Planilha sem correspondência</p><p className="num mt-1 text-xl">{extras.length}</p></div></div>
      {!contaBanco&&<p role="alert" className="mt-4 flex gap-2 text-sm text-doubt-foreground"><AlertTriangle className="size-4 shrink-0"/>Conta contábil do banco não cadastrada.</p>}
      <div className="mt-5 flex flex-wrap items-end gap-4"><div className="min-w-44"><Escolha label="Dia" value={dia} onChange={setDia} options={[{value:"",label:"Todos os dias"},...dias.map(d=>({value:d,label:d==="sem data"?d:dataBR(d)}))]}/></div><div className="min-w-44"><Escolha label="Lançamentos" value={filtro} onChange={setFiltro} options={[{value:"todos",label:"Todos"},{value:"pendentes",label:"Somente pendentes"}]}/></div><fieldset className="flex flex-wrap gap-3 text-sm"><legend className="mb-1 text-xs text-muted-foreground">Informações no histórico do TXT</legend>{(["historico","entidade","documento","classificacao"] as const).map(k=><label key={k} className="flex items-center gap-1"><input type="checkbox" checked={s.campos.includes(k)} onChange={e=>atualizar({...s,campos:e.target.checked?[...s.campos,k]:s.campos.filter(x=>x!==k)})}/>{labels[k]}</label>)}</fieldset></div>
      {dia&&<ResumoDia dia={dia} banco={lanc} clientes={s.clientes}/>}
      <div className="mt-5 space-y-4">{visiveis.map(({b,d})=>{const r=resolver(b,d);const dif=r.c&&(r.c.data!==b.data||centavos(r.c.valor??0)!==centavos(r.m.valor)||r.c.natureza!==r.m.natureza);return <article key={b.id} className={cn("rounded-md border p-4",r.erros.length?"bg-doubt/40":"bg-card")}>
        <div className="flex flex-wrap items-center justify-between gap-2"><div><span className="num text-sm">{dataBR(b.data)||"Sem data"} · {r.m.natureza} · {brl(r.m.valor)}</span><p className="mt-1 break-words text-sm">{b.historico}</p></div><Button size="sm" variant={d.confirmado?"secondary":"outline"} onClick={()=>alterar(b.id,{confirmado:!d.confirmado})}><Check/>{d.confirmado?"Conferido":"Confirmar revisão"}</Button></div>
        {b.duvida&&!b.conferido&&<p className="mt-2 text-xs text-doubt-foreground">Dúvida no extrato: {b.duvida}</p>}
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><Escolha label={`Linha da planilha · ${b.id}`} value={d.clienteId??""} onChange={id=>{const c=s.clientes.find(c=>c.id===id);alterar(b.id,{clienteId:id||undefined,confirmado:false,fonte:c?"cliente":"extrato",historico:c?.historico??b.historico,classificacao:c?.classificacao??"",entidade:c?.entidade??"",documento:c?.documento??b.documento});}} options={[{value:"",label:"Sem correspondência · usar extrato"},...s.clientes.filter(c=>c.id===d.clienteId||!usados.has(c.id)).map(c=>({value:c.id,label:`Linha ${c.linha} · ${dataBR(c.data)||"Data inválida"} · ${brl(c.valor)} · ${c.entidade||c.historico}`}))]}/><Escolha label={`Data e valor do TXT · ${b.id}`} value={d.fonte} onChange={v=>alterar(b.id,{fonte:v as "cliente"|"extrato",confirmado:false})} options={[{value:"extrato",label:"Usar extrato"},...(r.c?[{value:"cliente",label:"Usar planilha"}]:[])]}/><label className="grid gap-1 text-sm">Classificação<Input aria-label={`Classificação ${b.id}`} list="classificacoes" value={d.classificacao} onChange={e=>alterar(b.id,{classificacao:e.target.value,confirmado:false,debito:"",credito:""})}/></label><label className="grid gap-1 text-sm">Fornecedor / cliente<Input aria-label={`Fornecedor ${b.id}`} list="entidades" value={d.entidade} onChange={e=>alterar(b.id,{entidade:e.target.value,confirmado:false,debito:"",credito:""})}/></label><label className="grid gap-1 text-sm">Documento fiscal<Input value={d.documento} onChange={e=>alterar(b.id,{documento:e.target.value,confirmado:false})}/></label><label className="grid gap-1 text-sm">Histórico<Input value={d.historico} onChange={e=>alterar(b.id,{historico:e.target.value,confirmado:false})}/></label><label className="grid gap-1 text-sm">Conta débito<Input aria-label={`Débito ${b.id}`} inputMode="numeric" placeholder={r.linha.debito||"Não definida"} value={d.debito} onChange={e=>alterar(b.id,{debito:e.target.value,confirmado:false})}/></label><label className="grid gap-1 text-sm">Conta crédito<Input aria-label={`Crédito ${b.id}`} inputMode="numeric" placeholder={r.linha.credito||"Não definida"} value={d.credito} onChange={e=>alterar(b.id,{credito:e.target.value,confirmado:false})}/></label></div>
        {dif&&<p className="mt-3 text-xs text-doubt-foreground">Data, valor ou natureza diferentes da planilha: {dataBR(r.c?.data)} · {brl(r.c?.valor)} · {r.c?.natureza}. Revise a origem escolhida antes de confirmar.</p>}
        {r.erros.length>0&&<p className="mt-3 text-xs text-doubt-foreground">{r.erros.join(" · ")}</p>}<p className="num mt-3 overflow-x-auto text-xs text-muted-foreground">TXT: {dataBR(r.linha.data)};{r.linha.debito||"?"};{r.linha.credito||"?"};{brl(r.linha.valor)};{r.linha.historico||"?"};1</p>
      </article>;})}{!visiveis.length&&<p className="text-muted-foreground">Nenhum lançamento neste filtro.</p>}</div>
      <datalist id="classificacoes">{cad.data?.regras.map(r=><option key={r.id} value={r.classificacao}/>)}</datalist><datalist id="entidades">{cad.data?.entidades.map(e=><option key={e.id} value={e.nome}/>)}</datalist>
      {extras.length>0&&<section className="mt-8 border-t pt-5"><h2 className="text-xl">Linhas da planilha sem correspondência</h2><div className="mt-3 divide-y">{extras.filter(c=>!dia||(c.data||"sem data")===dia).map(c=><div key={c.id} className="flex flex-wrap items-center gap-3 py-3"><div className="min-w-0 flex-1"><p className="text-sm">Linha {c.linha} · {dataBR(c.data)||"Data inválida"} · {brl(c.valor)} · {c.historico||c.entidade}</p><p className="text-xs text-doubt-foreground">{c.erro||"Não localizada no extrato"}{s.extras[c.id]==="ignorar"?" · exclusão confirmada":""}</p></div><Button variant="outline" size="sm" disabled={!!c.erro} onClick={()=>adicionarManual(c)}><Plus/>Incluir manualmente</Button><Button variant="ghost" size="sm" onClick={()=>atualizar({...s,extras:{...s.extras,[c.id]:s.extras[c.id]==="ignorar"?undefined as never:"ignorar"}})}>{s.extras[c.id]==="ignorar"?"Desfazer exclusão":"Não importar esta linha"}</Button></div>)}</div></section>}
    </>}
  </div>;
}
function ResumoDia({dia,banco,clientes}:{dia:string;banco:BancoLinha[];clientes:ClienteLinha[]}){
  const b=banco.filter(b=>(b.data??"sem data")===dia),c=clientes.filter(c=>(c.data||"sem data")===dia);
  const bc=b.reduce((n,b)=>n+centavos(b.credito??0),0),bd=b.reduce((n,b)=>n+centavos(b.debito??0),0),cc=c.filter(c=>c.natureza==="recebimento").reduce((n,c)=>n+centavos(c.valor??0),0),cd=c.filter(c=>c.natureza==="pagamento").reduce((n,c)=>n+centavos(c.valor??0),0);
  return <div className="mt-4 overflow-x-auto border-y py-3"><table className="w-full text-sm"><thead className="text-left text-muted-foreground"><tr><th>Origem</th><th>Entradas</th><th>Saídas</th><th>Linhas</th></tr></thead><tbody><tr><td>Extrato</td><td className="num">{brl(bc/100)}</td><td className="num">{brl(bd/100)}</td><td>{b.length}</td></tr><tr><td>Planilha</td><td className="num">{brl(cc/100)}</td><td className="num">{brl(cd/100)}</td><td>{c.length}</td></tr><tr className="text-doubt-foreground"><td>Diferença</td><td className="num">{brl((bc-cc)/100)}</td><td className="num">{brl((bd-cd)/100)}</td><td>{b.length-c.length}</td></tr></tbody></table></div>;
}