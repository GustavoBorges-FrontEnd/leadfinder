import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AuthHeader } from "@/components/auth/auth-header";
import { Alert } from "@/components/ui/alert";
import { ForgotPasswordForm } from "./forgot-form";

export const metadata: Metadata = { title: "Recuperar senha" };

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const { erro } = await searchParams;
  return (
    <>
      <Link href="/login" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Voltar para o login
      </Link>
      <AuthHeader
        title="Recuperar senha"
        description="Informe o e-mail da sua conta e enviaremos um link para criar uma nova senha."
      />
      {erro === "link_invalido" && (
        <Alert variant="error">O link de redefinição é inválido ou expirou. Solicite um novo abaixo.</Alert>
      )}
      <ForgotPasswordForm />
    </>
  );
}
