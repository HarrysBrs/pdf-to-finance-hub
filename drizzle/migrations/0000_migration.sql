create table public.empresas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  cnpj text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.empresas to authenticated;
grant all on public.empresas to service_role;
alter table public.empresas enable row level security;
create policy "equipe acessa empresas" on public.empresas for all to authenticated using (true) with check (true);

create table public.extratos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  banco text not null,
  agencia text,
  conta text,
  titular text,
  competencia text not null,
  periodo_inicio date,
  periodo_fim date,
  saldo_inicial numeric(16,2),
  saldo_final numeric(16,2),
  arquivo_nome text,
  avisos jsonb not null default '[]'::jsonb,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index on public.extratos (empresa_id, competencia);
grant select, insert, update, delete on public.extratos to authenticated;
grant all on public.extratos to service_role;
alter table public.extratos enable row level security;
create policy "equipe acessa extratos" on public.extratos for all to authenticated using (true) with check (true);

create table public.lancamentos (
  id uuid primary key default gen_random_uuid(),
  extrato_id uuid not null references public.extratos(id) on delete cascade,
  ordem int not null,
  data date,
  historico text not null default '',
  documento text not null default '',
  credito numeric(16,2),
  debito numeric(16,2),
  saldo numeric(16,2),
  aplicacao_automatica boolean not null default false,
  duvida text,
  conferido boolean not null default false,
  pagina int,
  updated_at timestamptz not null default now()
);
create index on public.lancamentos (extrato_id, ordem);
grant select, insert, update, delete on public.lancamentos to authenticated;
grant all on public.lancamentos to service_role;
alter table public.lancamentos enable row level security;
create policy "equipe acessa lancamentos" on public.lancamentos for all to authenticated using (true) with check (true);