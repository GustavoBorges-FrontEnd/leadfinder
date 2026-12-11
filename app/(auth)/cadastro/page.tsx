import type { Metadata } from "next";
import Link from "next/link";
import { AuthHeader } from "@/components/auth/auth-header";
import { SignUpForm } from "./signup-form";
import { Alert } from "@/components/ui/alert";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Criar conta" };

export default async function SignUpPage() {
  const { signup_enabled } = await getSettings();
  return (
    <>
      <AuthHeader title="Crie sua conta" description="Comece a encontrar clientes na sua região em poucos minutos." />
      {signup_enabled ? (
        <SignUpForm />
      ) : (
        <Alert variant="info" title="Cadastros fechados">
          Novos cadastros estão fechados no momento. Tente novamente mais tarde.
        </Alert>
      )}
      <p className="text-center text-sm text-muted-foreground">
        Já tem conta?{" "}
        <Link href="/login" className="font-semibold text-primary hover:underline">
          Entrar
        </Link>
      </p>
    </>
  );
}
