import type { Metadata } from "next";
import Link from "next/link";
import { MailCheck } from "lucide-react";
import { AuthHeader } from "@/components/auth/auth-header";
import { ResendForm } from "./resend-form";

export const metadata: Metadata = { title: "Confirme seu e-mail" };

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  const { email } = await searchParams;

  return (
    <>
      <div className="flex size-12 items-center justify-center rounded-xl bg-accent text-primary">
        <MailCheck className="size-6" />
      </div>
      <AuthHeader
        title="Confirme seu e-mail"
        description={
          <>
            Enviamos um link de confirmação para{" "}
            {email ? <strong className="text-foreground">{email}</strong> : "o e-mail informado"}. Clique nele para
            ativar sua conta.
          </>
        }
      />
      <ul className="space-y-1.5 rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">
        <li>• O e-mail pode levar alguns minutos para chegar.</li>
        <li>• Confira as pastas de spam e promoções.</li>
        <li>• O link expira em 24 horas.</li>
      </ul>
      <ResendForm defaultEmail={email ?? ""} />
      <p className="text-center text-sm text-muted-foreground">
        Já confirmou?{" "}
        <Link href="/login" className="font-semibold text-primary hover:underline">
          Entrar
        </Link>
      </p>
    </>
  );
}
