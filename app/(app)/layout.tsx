import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { isSupabaseConfigured } from "@/lib/env";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!isSupabaseConfigured()) redirect("/login");
  const { user, profile } = await requireUser();
  const { announcement } = await getSettings();

  return (
    <AppShell
      user={{ name: profile?.full_name ?? null, email: profile?.email ?? user.email ?? "" }}
      isAdmin={profile?.role === "admin"}
      announcement={announcement}
    >
      {children}
    </AppShell>
  );
}
