import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthHeader } from "@/components/auth/auth-header";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { ResetPasswordForm } from "./reset-form";

export const metadata: Metadata = { title: "Nova senha" };

export default async function ResetPasswordPage() {
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    // Só chega aqui com a sessão temporária criada pelo link do e-mail.
    if (!user) redirect("/recuperar-senha?erro=link_invalido");
  }

  return (
    <>
      <AuthHeader title="Crie uma nova senha" description="Escolha uma senha forte que você não use em outros serviços." />
      <ResetPasswordForm />
    </>
  );
}
