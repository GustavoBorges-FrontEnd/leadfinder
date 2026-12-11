import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth";
import { initials } from "@/lib/utils";
import Link from "next/link";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChangePasswordForm, DeleteAccountForm, ProfileForm } from "./profile-forms";

export const metadata: Metadata = { title: "Meu perfil" };

export default async function ProfilePage() {
  const { user, profile } = await requireUser();
  const email = profile?.email ?? user.email ?? "";
  const memberSince = new Date(profile?.created_at ?? user.created_at).toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
  });

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <PageHeader title="Meu perfil" description="Gerencie seus dados pessoais e a segurança da conta." />

      <Card className="overflow-hidden">
        <div className="h-20 bg-navy-900 bg-map-grid" />
        <CardContent className="-mt-10 flex flex-col gap-4 sm:flex-row sm:items-end">
          <div className="flex size-20 items-center justify-center rounded-2xl border-4 border-card bg-primary text-2xl font-bold text-primary-foreground">
            {initials(profile?.full_name, email)}
          </div>
          <div className="pb-1">
            <p className="text-lg font-semibold">{profile?.full_name || "Sem nome"}</p>
            <p className="text-sm text-muted-foreground">
              {email} · membro desde {memberSince}
            </p>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Dados pessoais</CardTitle>
            <CardDescription>Essas informações aparecem na sua conta.</CardDescription>
          </CardHeader>
          <CardContent>
            <ProfileForm
              email={email}
              initial={{
                fullName: profile?.full_name ?? "",
                companyName: profile?.company_name ?? "",
                phone: profile?.phone ?? "",
              }}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Alterar senha</CardTitle>
            <CardDescription>Por segurança, confirme sua senha atual.</CardDescription>
          </CardHeader>
          <CardContent>
            <ChangePasswordForm />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Seus dados (LGPD)</CardTitle>
          <CardDescription>
            Baixe uma cópia de tudo o que está guardado na sua conta ou exclua a conta e todos os dados. Saiba mais na{" "}
            <Link href="/privacidade" className="text-primary hover:underline">Política de Privacidade</Link>.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <Button asChild variant="outline">
            <a href="/api/conta/dados" download>
              <Download /> Baixar meus dados
            </a>
          </Button>
          <div className="sm:max-w-md sm:flex-1">
            <DeleteAccountForm />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
