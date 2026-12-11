import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 px-6 text-center">
      <Logo />
      <div className="space-y-2">
        <p className="font-display text-6xl font-bold text-primary">404</p>
        <h1 className="text-xl font-bold">Página não encontrada</h1>
        <p className="text-sm text-muted-foreground">O endereço que você acessou não existe ou foi movido.</p>
      </div>
      <Button asChild>
        <Link href="/dashboard">Ir para o dashboard</Link>
      </Button>
    </div>
  );
}
