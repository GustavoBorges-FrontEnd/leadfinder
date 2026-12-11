import type { Metadata } from "next";
import { Alert } from "@/components/ui/alert";
import { PlansEditor, type AdminPlan } from "@/components/admin/plans-editor";
import { adminPageClient } from "@/lib/admin";

export const metadata: Metadata = { title: "Planos" };

export default async function AdminPlansPage() {
  const ctx = await adminPageClient();
  if (!ctx) return null;
  const { data, error } = await ctx.admin
    .from("plans")
    .select("id, name, description, price_cents, monthly_search_limit, advanced_filters, search_history, full_crm, whatsapp_enabled, advanced_reports, active, stripe_price_id")
    .order("sort_order");
  if (error) return <Alert variant="error">Não foi possível carregar os planos.</Alert>;
  return <PlansEditor plans={(data ?? []) as AdminPlan[]} />;
}
