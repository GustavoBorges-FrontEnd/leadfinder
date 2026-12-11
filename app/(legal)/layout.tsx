import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { LEGAL } from "@/lib/legal";

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="border-b bg-card">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-6">
          <Link href="/" aria-label="LeadFinder — início">
            <Logo />
          </Link>
          <ThemeToggle />
        </div>
      </header>
      {LEGAL.DRAFT && (
        <div className="border-b border-warning/40 bg-warning/10 px-6 py-2.5 text-center text-sm text-foreground">
          Rascunho — preencha os dados da empresa em <code>lib/legal.ts</code> e peça a revisão de um advogado antes de publicar.
        </div>
      )}
      <main className="mx-auto max-w-3xl px-6 py-10">
        <article className="space-y-5 text-[15px] leading-relaxed text-foreground/90 [&_h1]:text-3xl [&_h1]:font-bold [&_h2]:mt-8 [&_h2]:text-xl [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_li]:pl-1 [&_ul]:space-y-1.5">
          {children}
        </article>
        <nav className="mt-12 flex gap-4 border-t pt-6 text-sm text-muted-foreground" aria-label="Documentos legais">
          <Link href="/termos" className="hover:text-foreground">Termos de Uso</Link>
          <Link href="/privacidade" className="hover:text-foreground">Política de Privacidade</Link>
        </nav>
      </main>
    </div>
  );
}
