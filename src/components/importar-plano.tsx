import { useRef, useState } from "react";
import { toast } from "sonner";
import { FileSpreadsheet } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Escolha } from "@/components/contabilidade-select";
import { lerPlanilha } from "@/lib/extratos/conciliacao";

/** Importa o plano de contas (Excel) como fornecedores/clientes com sua conta contábil. */
export function ImportarPlano({ empresaId, onFim }: { empresaId: string; onFim: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [abas, setAbas] = useState<{ nome: string; linhas: unknown[][] }[]>([]);
  const [aba, setAba] = useState("0"); const [header, setHeader] = useState(1);
  const [cod, setCod] = useState(""); const [nome, setNome] = useState(""); const [busy, setBusy] = useState(false);
  const linhas = abas[Number(aba)]?.linhas ?? [];
  const cols = (linhas[header - 1] ?? []).map((v, i) => ({ value: String(i), label: `${i + 1} · ${String(v || "Sem título")}` }));
  async function importar() {
    if (!cod || !nome) { toast.error("Escolha as colunas de código e nome."); return; }
    const map = new Map<string, { empresa_id: string; nome: string; conta_contabil: string }>();
    let ignoradas = 0;
    for (const r of linhas.slice(header)) {
      const c = String(r[Number(cod)] ?? "").trim(), n = String(r[Number(nome)] ?? "").trim();
      if (!c && !n) continue;
      if (!/^\d+$/.test(c) || !n) { ignoradas++; continue; }
      map.set(n.toLowerCase(), { empresa_id: empresaId, nome: n, conta_contabil: c });
    }
    if (!map.size) { toast.error("Nenhuma conta válida (código numérico e nome) encontrada."); return; }
    setBusy(true);
    const rows = [...map.values()];
    for (let i = 0; i < rows.length; i += 500) {
      const r = await supabase.from("entidades_contabeis").upsert(rows.slice(i, i + 500), { onConflict: "empresa_id,nome" });
      if (r.error) { toast.error(r.error.message); setBusy(false); return; }
    }
    setBusy(false); setAbas([]); onFim();
    toast.success(`${rows.length} contas importadas.${ignoradas ? ` ${ignoradas} linha(s) ignoradas por código não numérico ou nome vazio.` : ""}`);
  }
  return (
    <div className="mt-4">
      <Button variant="outline" onClick={() => input.current?.click()}><FileSpreadsheet /> Importar plano de contas (Excel)</Button>
      <input ref={input} hidden type="file" accept=".xlsx,.xls,.csv" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { try { setAbas(await lerPlanilha(f)); setAba("0"); setHeader(1); setCod(""); setNome(""); } catch (x) { toast.error((x as Error).message); } } e.target.value = ""; }} />
      {abas.length > 0 && (
        <div className="mt-4 grid items-end gap-3 rounded-md border p-4 sm:grid-cols-2 lg:grid-cols-5">
          <Escolha label="Aba" value={aba} onChange={(v) => { setAba(v); setCod(""); setNome(""); }} options={abas.map((a, i) => ({ value: String(i), label: a.nome }))} />
          <label className="grid gap-1 text-sm">Linha do cabeçalho<Input type="number" min={1} value={header} onChange={(e) => setHeader(Math.max(1, Number(e.target.value)))} /></label>
          <Escolha label="Coluna do código (conta)" value={cod} onChange={setCod} options={[{ value: "", label: "Selecionar" }, ...cols]} />
          <Escolha label="Coluna do nome" value={nome} onChange={setNome} options={[{ value: "", label: "Selecionar" }, ...cols]} />
          <div className="flex gap-2"><Button disabled={busy} onClick={importar}>Importar</Button><Button variant="ghost" onClick={() => setAbas([])}>Cancelar</Button></div>
        </div>
      )}
    </div>
  );
}
