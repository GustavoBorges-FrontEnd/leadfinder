import type { Metadata } from "next";
import Link from "next/link";
import { AuthHeader } from "@/components/auth/auth-header";
import { Alert } from "@/components/ui/alert";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Entrar" };

const MESSAGES: Record<string, string> = {
  link_invalido: "O link de confirmação é inválido ou expirou. Entre para solicitar um novo.",
  bloqueado: "Esta conta está bloqueada. Entre em contato com o suporte.",
  sessao: "Sua sessão expirou. Entre novamente.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; erro?: string; conta?: string }>;
}) {
  const { next, erro, conta } = await searchParams;

  return (
    <>
      <AuthHeader title="Bem-vindo de volta" description="Entre para continuar sua prospecção." />
      {erro && MESSAGES[erro] && <Alert variant="error">{MESSAGES[erro]}</Alert>}
      {conta === "excluida" && <Alert variant="success">Sua conta e seus dados foram excluídos.</Alert>}
      <LoginForm next={next} />
      <p className="text-center text-sm text-muted-foreground">
        Ainda não tem conta?{" "}
        <Link href="/cadastro" className="font-semibold text-primary hover:underline">
          Criar conta
        </Link>
      </p>
    </>
  );
}
