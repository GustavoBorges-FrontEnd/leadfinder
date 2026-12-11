import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { RadarPanel } from "@/components/brand/radar-panel";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { SupabaseSetupNotice } from "@/components/setup-notice";
import { isSupabaseConfigured } from "@/lib/env";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <RadarPanel />
      <main className="relative flex flex-col px-6 py-8 sm:px-10">
        <div className="flex items-center justify-between">
          <Logo className="lg:invisible" />
          <ThemeToggle />
        </div>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[400px] space-y-6 animate-fade-up">
            {!isSupabaseConfigured() && <SupabaseSetupNotice />}
            {children}
          </div>
        </div>
        <nav className="flex justify-center gap-4 text-xs text-muted-foreground" aria-label="Documentos legais">
          <Link href="/termos" className="hover:text-foreground">Termos de Uso</Link>
          <Link href="/privacidade" className="hover:text-foreground">Política de Privacidade</Link>
        </nav>
      </main>
    </div>
  );
}
