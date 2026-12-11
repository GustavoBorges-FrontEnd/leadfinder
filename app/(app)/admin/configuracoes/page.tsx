import type { Metadata } from "next";
import { SettingsForm } from "@/components/admin/settings-form";
import { adminPageClient } from "@/lib/admin";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Configurações" };

export default async function AdminSettingsPage() {
  const ctx = await adminPageClient();
  if (!ctx) return null;
  const [settings, plansRes] = await Promise.all([getSettings(), ctx.admin.from("plans").select("id, name").order("sort_order")]);
  return <SettingsForm initial={settings} plans={(plansRes.data ?? []) as { id: string; name: string }[]} />;
}
