import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { AdminTabs } from "@/components/admin/admin-tabs";
import { Alert } from "@/components/ui/alert";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: { default: "Administração", template: "%s · Administração · LeadFinder" } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // Redireciona quem não é admin. Cada ação ainda verifica de novo no servidor (lib/admin.ts).
  await requireAdmin();
  const ready = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader title="Administração" description="Gestão da plataforma: usuários, assinaturas, planos, uso das APIs e configurações." />
      <AdminTabs />
      {ready ? (
        children
      ) : (
        <Alert variant="warning" title="Service role não configurada">
          O painel administrativo precisa de <code className="rounded bg-muted px-1">SUPABASE_SERVICE_ROLE_KEY</code> no servidor.
        </Alert>
      )}
    </div>
  );
}
