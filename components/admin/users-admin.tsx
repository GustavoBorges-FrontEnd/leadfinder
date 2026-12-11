"use client";

import { useEffect, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Loader2, Lock, Search, ShieldCheck, ShieldOff, Unlock, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge, Select, Textarea } from "@/components/ui/controls";
import { setBlockedAction, setManualPlanAction, setRoleAction } from "@/app/(app)/admin/actions";
import { cn, initials, numberFormat } from "@/lib/utils";

export type AdminUser = {
  id: string;
  email: string;
  full_name: string | null;
  company_name: string | null;
  role: "user" | "admin";
  is_blocked: boolean;
  blocked_reason: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  plan_id: string | null;
  subscription_status: string | null;
  subscription_provider: string | null;
  searches_month: number;
  leads_count: number;
  contacts_count: number;
  total_count: number;
};

type Props = {
  users: AdminUser[];
  total: number;
  page: number;
  pageSize: number;
  q: string;
  filter: string;
  plans: { id: string; name: string }[];
  currentUserId: string;
};

const date = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: "America/Sao_Paulo" }) : "Nunca";

export function UsersAdmin({ users, total, page, pageSize, q, filter, plans, currentUserId }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [search, setSearch] = useState(q);
  const [openId, setOpenId] = useState<string | null>(null);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const planName = (id: string | null) => plans.find((p) => p.id === id)?.name ?? null;

  function go(next: { q?: string; filtro?: string; pagina?: number }) {
    const sp = new URLSearchParams();
    const merged = { q, filtro: filter, pagina: 1, ...next };
    if (merged.q) sp.set("q", merged.q);
    if (merged.filtro && merged.filtro !== "todos") sp.set("filtro", merged.filtro);
    if (merged.pagina > 1) sp.set("pagina", String(merged.pagina));
    router.push(sp.toString() ? `${pathname}?${sp}` : pathname, { scroll: false });
  }

  const open = users.find((u) => u.id === openId) ?? null;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <form
          className="relative flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            go({ q: search.trim() });
          }}
        >
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por e-mail, nome ou empresa" className="pl-9" aria-label="Buscar usuários" />
        </form>
        <div className="inline-flex rounded-lg border bg-card p-1" role="group" aria-label="Filtro">
          {[
            ["todos", "Todos"],
            ["bloqueados", "Bloqueados"],
            ["admins", "Administradores"],
          ].map(([v, l]) => (
            <button
              key={v}
              type="button"
              onClick={() => go({ filtro: v })}
              aria-pressed={filter === v}
              className={cn("rounded-md px-3 py-1.5 text-xs font-semibold", filter === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[900px] text-sm">
          <thead>
            <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              <th className="px-4 py-3 font-medium">Usuário</th>
              <th className="px-2 py-3 font-medium">Plano</th>
              <th className="px-2 py-3 text-right font-medium">Pesquisas no mês</th>
              <th className="px-2 py-3 text-right font-medium">Leads</th>
              <th className="px-2 py-3 text-right font-medium">Contatos</th>
              <th className="px-2 py-3 font-medium">Último acesso</th>
              <th className="px-2 py-3 font-medium">Cadastro</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {users.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-12 text-center text-muted-foreground">
                  Nenhum usuário encontrado.
                </td>
              </tr>
            )}
            {users.map((u) => (
              <tr key={u.id} className="border-b last:border-0 hover:bg-muted/30">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">{initials(u.full_name, u.email)}</span>
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 truncate font-semibold">
                        {u.full_name || "Sem nome"}
                        {u.role === "admin" && <Badge tone="primary">Admin</Badge>}
                        {u.is_blocked && <Badge tone="warning">Bloqueado</Badge>}
                        {u.id === currentUserId && <Badge>Você</Badge>}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                    </div>
                  </div>
                </td>
                <td className="px-2 py-3">
                  {u.plan_id ? (
                    <span>
                      {planName(u.plan_id)} <span className="text-xs text-muted-foreground">{u.subscription_provider === "manual" ? "(manual)" : ""}</span>
                    </span>
                  ) : (
                    <span className="text-muted-foreground">Padrão</span>
                  )}
                </td>
                <td className="px-2 py-3 text-right tabular-nums">{numberFormat.format(u.searches_month)}</td>
                <td className="px-2 py-3 text-right tabular-nums">{numberFormat.format(u.leads_count)}</td>
                <td className="px-2 py-3 text-right tabular-nums">{numberFormat.format(u.contacts_count)}</td>
                <td className="px-2 py-3 tabular-nums text-muted-foreground">{date(u.last_sign_in_at)}</td>
                <td className="px-2 py-3 tabular-nums text-muted-foreground">{date(u.created_at)}</td>
                <td className="px-4 py-3 text-right">
                  <Button variant="ghost" size="sm" onClick={() => setOpenId(u.id)}>
                    Gerenciar
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <nav className="flex items-center justify-between" aria-label="Paginação">
          <p className="text-sm tabular-nums text-muted-foreground">
            {numberFormat.format(total)} usuários · página {page} de {totalPages}
          </p>
          <div className="flex gap-1">
            <Button variant="outline" size="icon" disabled={page <= 1} onClick={() => go({ pagina: page - 1 })} aria-label="Página anterior">
              <ChevronLeft />
            </Button>
            <Button variant="outline" size="icon" disabled={page >= totalPages} onClick={() => go({ pagina: page + 1 })} aria-label="Próxima página">
              <ChevronRight />
            </Button>
          </div>
        </nav>
      )}

      {open && <ManageUser user={open} plans={plans} isSelf={open.id === currentUserId} onClose={() => setOpenId(null)} onDone={() => router.refresh()} />}
    </div>
  );
}

function ManageUser({
  user,
  plans,
  isSelf,
  onClose,
  onDone,
}: {
  user: AdminUser;
  plans: { id: string; name: string }[];
  isSelf: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const [reason, setReason] = useState(user.blocked_reason ?? "");
  const [plan, setPlan] = useState(user.subscription_provider === "manual" ? user.plan_id ?? "" : "");
  const [pending, startTransition] = useTransition();
  const paid = Boolean(user.plan_id && user.subscription_provider && user.subscription_provider !== "manual");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function run(fn: () => Promise<{ ok: true; message?: string } | { ok: false; error: string }>) {
    startTransition(async () => {
      const r = await fn();
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.message ?? "Feito.");
      onDone();
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="manage-title">
      <div className="absolute inset-0 bg-navy-950/50 backdrop-blur-sm" onClick={onClose} aria-hidden />
      <aside className="relative flex h-full w-full max-w-md flex-col bg-background shadow-2xl animate-in slide-in-from-right duration-300">
        <header className="flex items-start gap-3 border-b bg-card px-6 py-5">
          <div className="min-w-0 flex-1">
            <h2 id="manage-title" className="truncate text-lg font-bold">{user.full_name || "Sem nome"}</h2>
            <p className="truncate text-sm text-muted-foreground">{user.email}</p>
            {user.company_name && <p className="truncate text-xs text-muted-foreground">{user.company_name}</p>}
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Fechar">
            <X />
          </Button>
        </header>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
          <dl className="grid grid-cols-3 gap-3 text-center">
            {[
              ["Pesquisas/mês", user.searches_month],
              ["Leads", user.leads_count],
              ["Contatos", user.contacts_count],
            ].map(([l, v]) => (
              <div key={l} className="rounded-lg border bg-card p-3">
                <dt className="text-xs text-muted-foreground">{l}</dt>
                <dd className="font-display text-xl font-bold tabular-nums">{numberFormat.format(Number(v))}</dd>
              </div>
            ))}
          </dl>

          {/* Plano */}
          <section className="space-y-2">
            <h3 className="font-sans text-sm font-semibold">Plano</h3>
            {paid ? (
              <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
                Assinatura paga ativa ({plans.find((p) => p.id === user.plan_id)?.name}). Alterações devem ser feitas pelo gateway de pagamento.
              </p>
            ) : (
              <>
                <Label htmlFor="manual-plan" className="text-xs text-muted-foreground">
                  Plano manual (cortesia, parceria ou testes). “Padrão” remove o plano manual.
                </Label>
                <div className="flex gap-2">
                  <Select id="manual-plan" value={plan} onChange={(e) => setPlan(e.target.value)} disabled={pending}>
                    <option value="">Padrão da plataforma</option>
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </Select>
                  <Button onClick={() => run(() => setManualPlanAction(user.id, plan))} disabled={pending || plan === (user.subscription_provider === "manual" ? user.plan_id ?? "" : "")}>
                    Aplicar
                  </Button>
                </div>
              </>
            )}
          </section>

          {/* Permissão */}
          <section className="space-y-2">
            <h3 className="font-sans text-sm font-semibold">Permissão</h3>
            {user.role === "admin" ? (
              <Button variant="outline" onClick={() => run(() => setRoleAction(user.id, "user"))} disabled={pending || isSelf}>
                <ShieldOff /> Remover acesso de administrador
              </Button>
            ) : (
              <Button variant="outline" onClick={() => run(() => setRoleAction(user.id, "admin"))} disabled={pending}>
                <ShieldCheck /> Tornar administrador
              </Button>
            )}
            {isSelf && <p className="text-xs text-muted-foreground">Você não pode alterar a própria permissão nem bloquear a própria conta.</p>}
          </section>

          {/* Bloqueio */}
          <section className="space-y-2">
            <h3 className="font-sans text-sm font-semibold">Acesso à conta</h3>
            {user.is_blocked ? (
              <>
                <p className="rounded-lg border border-warning/40 bg-warning/5 p-3 text-sm">
                  <strong>Bloqueada.</strong> {user.blocked_reason ? `Motivo: ${user.blocked_reason}` : ""}
                </p>
                <Button onClick={() => run(() => setBlockedAction(user.id, false, ""))} disabled={pending}>
                  {pending ? <Loader2 className="animate-spin" /> : <Unlock />} Desbloquear conta
                </Button>
              </>
            ) : (
              <>
                <Label htmlFor="block-reason" className="text-xs text-muted-foreground">
                  Motivo (fica registrado na auditoria; não é mostrado ao usuário)
                </Label>
                <Textarea id="block-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={300} placeholder="Ex.: uso indevido, pagamento contestado" disabled={isSelf} />
                <Button variant="destructive" onClick={() => run(() => setBlockedAction(user.id, true, reason))} disabled={pending || isSelf || !reason.trim()}>
                  {pending ? <Loader2 className="animate-spin" /> : <Lock />} Bloquear conta
                </Button>
                <p className="text-xs text-muted-foreground">O usuário é desconectado e não consegue mais entrar até ser desbloqueado.</p>
              </>
            )}
          </section>
        </div>
      </aside>
    </div>
  );
}
