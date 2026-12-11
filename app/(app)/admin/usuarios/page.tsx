import type { Metadata } from "next";
import { Alert } from "@/components/ui/alert";
import { UsersAdmin, type AdminUser } from "@/components/admin/users-admin";
import { adminPageClient } from "@/lib/admin";

export const metadata: Metadata = { title: "Usuários" };

const PAGE_SIZE = 25;
const FILTERS = ["todos", "bloqueados", "admins"] as const;

export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<{ q?: string; filtro?: string; pagina?: string }> }) {
  const ctx = await adminPageClient();
  if (!ctx) return null;
  const sp = await searchParams;
  const q = (sp.q ?? "").slice(0, 80).replace(/[%_]/g, " ");
  const filter = FILTERS.find((f) => f === sp.filtro) ?? "todos";
  const page = Math.max(1, Number(sp.pagina) || 1);

  const [usersRes, plansRes] = await Promise.all([
    ctx.admin.rpc("admin_users", { p_search: q || null, p_filter: filter, p_limit: PAGE_SIZE, p_offset: (page - 1) * PAGE_SIZE }),
    ctx.admin.from("plans").select("id, name").order("sort_order"),
  ]);
  if (usersRes.error) return <Alert variant="error">Não foi possível carregar os usuários. Verifique se a migration 4 foi aplicada.</Alert>;

  const users = (usersRes.data ?? []) as AdminUser[];
  const total = Number(users[0]?.total_count ?? 0);

  return (
    <UsersAdmin
      users={users}
      total={total}
      page={page}
      pageSize={PAGE_SIZE}
      q={q}
      filter={filter}
      plans={(plansRes.data ?? []) as { id: string; name: string }[]}
      currentUserId={ctx.userId}
    />
  );
}
