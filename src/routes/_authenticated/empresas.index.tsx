import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Building2, Plus, ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/_authenticated/empresas/")({
  head: () => ({
    meta: [
      { title: "Empresas — Razão" },
      { name: "description", content: "Empresas e seus extratos bancários convertidos." },
      { property: "og:title", content: "Empresas — Razão" },
      { property: "og:description", content: "Empresas e seus extratos bancários convertidos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Empresas,
});

function Empresas() {
  const qc = useQueryClient();
  const [nome, setNome] = useState("");
  const [cnpj, setCnpj] = useState("");
  const { data, isLoading } = useQuery({
    queryKey: ["empresas"],
    queryFn: async () => {
      const { data, error } = await supabase.from("empresas").select("id, nome, cnpj, extratos(count)").order("nome");
      if (error) throw error;
      return data;
    },
  });
  const criar = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("empresas").insert({ nome: nome.trim(), cnpj: cnpj.trim() || null });
      if (error) throw error;
    },
    onSuccess: () => {
      setNome("");
      setCnpj("");
      qc.invalidateQueries({ queryKey: ["empresas"] });
      toast.success("Empresa cadastrada");
    },
    onError: (e) => toast.error((e as Error).message),
  });

  return (
    <div>
      <h1 className="text-3xl">Empresas</h1>
      <p className="mt-1 text-muted-foreground">Escolha a empresa para converter e analisar os extratos.</p>

      <form
        className="mt-6 flex flex-wrap gap-2 rounded-lg border bg-card p-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (nome.trim()) criar.mutate();
        }}
      >
        <Input placeholder="Nome da empresa" value={nome} onChange={(e) => setNome(e.target.value)} className="max-w-sm" />
        <Input placeholder="CNPJ (opcional)" value={cnpj} onChange={(e) => setCnpj(e.target.value)} className="max-w-56" />
        <Button type="submit" disabled={criar.isPending || !nome.trim()}>
          <Plus className="h-4 w-4" /> Cadastrar empresa
        </Button>
      </form>

      <div className="mt-6 divide-y rounded-lg border bg-card">
        {isLoading && <p className="p-6 text-sm text-muted-foreground">Carregando…</p>}
        {data?.length === 0 && <p className="p-6 text-sm text-muted-foreground">Nenhuma empresa cadastrada ainda.</p>}
        {data?.map((e) => (
          <Link key={e.id} to="/empresas/$empresaId" params={{ empresaId: e.id }} className="flex items-center gap-3 p-4 hover:bg-muted">
            <Building2 className="h-5 w-5 text-primary" />
            <div className="flex-1">
              <div className="font-medium">{e.nome}</div>
              {e.cnpj && <div className="num text-xs text-muted-foreground">{e.cnpj}</div>}
            </div>
            <span className="text-sm text-muted-foreground">{(e.extratos as unknown as { count: number }[])[0]?.count ?? 0} extratos</span>
            <ChevronRight className="h-4 w-4 text-muted-foreground" />
          </Link>
        ))}
      </div>
    </div>
  );
}
