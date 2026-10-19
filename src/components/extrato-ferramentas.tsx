import { useRef, useState } from "react";
import { toast } from "sonner";
import { FileCheck2, Plus, RefreshCw, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Escolha } from "@/components/contabilidade-select";
import { brl, dataBR, parseValor } from "@/lib/extratos/format";
import { lerOfx, compararOfx, type Ofx } from "@/lib/extratos/ofx";

type L = { id: string; ordem: number; data: string | null; historico: string; credito: number | null; debito: number | null };
type Novo = { data: string; historico: string; documento: string; credito: number | null; debito: number | null; duvida: string };

export function ExtratoFerramentas({ extratoId, lanc, onMudou }: { extratoId: string; lanc: L[]; onMudou: () => Promise<unknown> }) {
  const input = useRef<HTMLInputElement>(null);
  const [ofx, setOfx] = useState<(Ofx & { arquivo: string }) | null>(null);
  const [form, setForm] = useState<{ data: string; historico: string; documento: string; valor: string; tipo: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function inserir(n: Novo) {
    const ordem = Math.max(0, ...lanc.map((l) => l.ordem)) + 1;
    const r = await supabase.from("lancamentos").insert({ extrato_id: extratoId, ordem, ...n, saldo: null, conferido: false, pagina: null });
    if (r.error) throw r.error;
  }
  async function recalcular() {
    setBusy(true);
    try {
      const ord = [...lanc].sort((a, b) => (a.data ?? "9999").localeCompare(b.data ?? "9999") || a.ordem - b.ordem);
      for (let i = 0; i < ord.length; i++) {
        if (ord[i]!.ordem === i + 1) continue;
        const r = await supabase.from("lancamentos").update({ ordem: i + 1 }).eq("id", ord[i]!.id);
        if (r.error) throw r.error;
      }
      await onMudou();
      toast.success("Extrato recalculado com os lançamentos atuais.");
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  async function salvarManual(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    const v = parseValor(form.valor);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.data) || v === null || !Number.isFinite(v) || v <= 0 || !form.historico.trim()) { toast.error("Informe data, histórico e um valor maior que zero."); return; }
    setBusy(true);
    try {
      await inserir({ data: form.data, historico: form.historico.trim(), documento: form.documento.trim(), credito: form.tipo === "credito" ? v : null, debito: form.tipo === "debito" ? v : null, duvida: "Lançamento incluído manualmente" });
      setForm(null); await onMudou(); toast.success("Lançamento incluído. Clique em Recalcular para reordenar por data.");
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  async function abrirOfx(f?: File) {
    if (!f) return;
    try { setOfx({ ...lerOfx(new TextDecoder("windows-1252").decode(await f.arrayBuffer())), arquivo: f.name }); }
    catch (e) { toast.error((e as Error).message); }
    finally { if (input.current) input.current.value = ""; }
  }
  const cmp = ofx ? compararOfx(lanc, ofx.transacoes) : null;

  return (
    <div className="mt-6 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => input.current?.click()}><FileCheck2 /> Conferir com OFX do banco</Button>
        <Button variant="outline" size="sm" onClick={() => setForm({ data: lanc[0]?.data ?? "", historico: "", documento: "", valor: "", tipo: "debito" })}><Plus /> Incluir lançamento</Button>
        <Button variant="outline" size="sm" disabled={busy} onClick={recalcular}><RefreshCw /> Recalcular extrato</Button>
        <input ref={input} type="file" accept=".ofx" hidden onChange={(e) => abrirOfx(e.target.files?.[0])} />
      </div>
      {form && (
        <form onSubmit={salvarManual} className="mt-4 grid items-end gap-3 border-t pt-4 sm:grid-cols-2 lg:grid-cols-6">
          <label className="grid gap-1 text-sm">Data<Input type="date" value={form.data} onChange={(e) => setForm({ ...form, data: e.target.value })} /></label>
          <label className="grid gap-1 text-sm lg:col-span-2">Histórico<Input value={form.historico} onChange={(e) => setForm({ ...form, historico: e.target.value })} /></label>
          <label className="grid gap-1 text-sm">Documento<Input value={form.documento} onChange={(e) => setForm({ ...form, documento: e.target.value })} /></label>
          <label className="grid gap-1 text-sm">Valor<Input inputMode="decimal" placeholder="1.234,56" value={form.valor} onChange={(e) => setForm({ ...form, valor: e.target.value })} /></label>
          <Escolha label="Tipo" value={form.tipo} onChange={(t) => setForm({ ...form, tipo: t })} options={[{ value: "debito", label: "Débito (saída)" }, { value: "credito", label: "Crédito (entrada)" }]} />
          <div className="flex gap-2 lg:col-span-6"><Button type="submit" disabled={busy}>Salvar lançamento</Button><Button type="button" variant="ghost" onClick={() => setForm(null)}>Cancelar</Button></div>
        </form>
      )}
      {ofx && cmp && (
        <div className="mt-4 border-t pt-4 text-sm">
          <div className="flex items-start justify-between gap-2">
            <p>
              <span className="font-medium">{ofx.arquivo}</span> · {ofx.transacoes.length} lançamentos · {dataBR(ofx.inicio)} a {dataBR(ofx.fim)}
              {!cmp.soNoOfx.length && !cmp.soNoExtrato.length ? <span className="ml-2 text-ok">Tudo confere com o PDF.</span> : <span className="ml-2 text-doubt-foreground">{cmp.soNoOfx.length} só no OFX · {cmp.soNoExtrato.length} só no PDF</span>}
            </p>
            <Button variant="ghost" size="icon" aria-label="Fechar conferência" onClick={() => setOfx(null)}><X /></Button>
          </div>
          {cmp.soNoOfx.length > 0 && <><h3 className="mt-3 font-medium">Estão no OFX e faltam no extrato</h3><ul className="mt-1 divide-y">{cmp.soNoOfx.map((t, i) => (
            <li key={i} className="flex flex-wrap items-center gap-3 py-2">
              <span className="num">{dataBR(t.data)}</span><span className="flex-1">{t.nome} {t.memo !== t.nome && t.memo}</span><span className={`num ${t.valor < 0 ? "text-debit" : "text-credit"}`}>{brl(t.valor)}</span>
              <Button size="sm" variant="outline" disabled={busy} onClick={async () => { setBusy(true); try { await inserir({ data: t.data, historico: [t.nome, t.memo !== t.nome ? t.memo : ""].filter(Boolean).join(" "), documento: t.documento, credito: t.valor > 0 ? t.valor : null, debito: t.valor < 0 ? -t.valor : null, duvida: "Incluído a partir do OFX" }); await onMudou(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } }}><Plus /> Incluir no extrato</Button>
            </li>))}</ul></>}
          {cmp.soNoExtrato.length > 0 && <><h3 className="mt-3 font-medium">Estão no extrato e não aparecem no OFX</h3><ul className="mt-1 divide-y">{cmp.soNoExtrato.map((l) => (
            <li key={l.id} className="flex gap-3 py-2"><span className="num">{dataBR(l.data)}</span><span className="flex-1">{l.historico}</span><span className="num">{l.credito ? brl(l.credito) : `−${brl(l.debito)}`}</span></li>))}</ul></>}
        </div>
      )}
    </div>
  );
}
