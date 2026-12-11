"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Megaphone, Menu, X } from "lucide-react";
import { SidebarContent } from "@/components/layout/sidebar";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Props = { user: { name: string | null; email: string }; isAdmin: boolean; announcement: string; children: React.ReactNode };

export function AppShell({ user, isAdmin, announcement, children }: Props) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  // Fecha o menu móvel ao trocar de página e trava o scroll enquanto estiver aberto.
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <div className="min-h-screen lg:pl-64">
      {/* Sidebar fixa (desktop) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">
        <SidebarContent user={user} isAdmin={isAdmin} />
      </aside>

      {/* Drawer (tablet / celular) */}
      <div
        className={cn("fixed inset-0 z-40 bg-navy-950/60 backdrop-blur-sm transition-opacity lg:hidden", open ? "opacity-100" : "pointer-events-none opacity-0")}
        onClick={() => setOpen(false)}
        aria-hidden
      />
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] transition-transform duration-300 lg:hidden",
          open ? "translate-x-0" : "-translate-x-full",
        )}
        aria-hidden={!open}
      >
        <SidebarContent user={user} isAdmin={isAdmin} onNavigate={() => setOpen(false)} />
        <button
          onClick={() => setOpen(false)}
          className="absolute right-3 top-4 flex size-8 items-center justify-center rounded-md text-sidebar-muted hover:text-white"
          aria-label="Fechar menu"
        >
          <X className="size-5" />
        </button>
      </aside>

      <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur sm:px-6 lg:px-8">
        <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setOpen(true)} aria-label="Abrir menu">
          <Menu />
        </Button>
        <Logo className="lg:hidden" />
        <div className="ml-auto flex items-center gap-1">
          <ThemeToggle />
        </div>
      </header>

      {announcement.trim() && (
        <div role="status" className="flex items-start gap-2.5 border-b bg-accent px-4 py-2.5 text-sm text-accent-foreground sm:px-6 lg:px-8">
          <Megaphone className="mt-0.5 size-4 shrink-0" />
          <p className="whitespace-pre-line">{announcement}</p>
        </div>
      )}

      <main className="px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
    </div>
  );
}
