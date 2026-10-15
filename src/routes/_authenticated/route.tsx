import { createFileRoute, Link, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { FileSpreadsheet, LogOut, Building2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth", search: { next: location.href } });
    return { user: data.user };
  },
  component: Layout,
});

function Layout() {
  const { user } = Route.useRouteContext();
  const navigate = useNavigate();
  return (
    <div className="min-h-screen">
      <header className="border-b border-sidebar-border bg-sidebar text-sidebar-foreground">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-6 px-6">
          <Link to="/empresas" className="flex items-center gap-2 font-serif text-lg">
            <FileSpreadsheet className="h-5 w-5 text-sidebar-primary" />
            Razão
          </Link>
          <nav className="flex gap-4 text-sm">
            <Link to="/empresas" className="flex items-center gap-1.5 opacity-80 hover:opacity-100" activeProps={{ className: "opacity-100 text-sidebar-primary" }}>
              <Building2 className="h-4 w-4" /> Empresas
            </Link>
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="opacity-70">{user.email}</span>
            <button
              onClick={async () => {
                await supabase.auth.signOut();
                navigate({ to: "/auth", search: { next: undefined }, replace: true });
              }}
              className="flex items-center gap-1 opacity-80 hover:opacity-100"
            >
              <LogOut className="h-4 w-4" /> Sair
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-6 py-8">
        <Outlet />
      </main>
    </div>
  );
}
