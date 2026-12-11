import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { TemplatesManager, type Template } from "@/components/templates/templates-manager";
import { Alert } from "@/components/ui/alert";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Modelos de mensagem" };

export default async function TemplatesPage() {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("message_templates")
    .select("id, name, body, updated_at")
    .order("updated_at", { ascending: false });

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Modelos de mensagem"
        description="Textos de prospecção para usar no WhatsApp. As variáveis são trocadas pelos dados de cada empresa."
      />
      {error && <Alert variant="error">Não foi possível carregar os modelos.</Alert>}
      <TemplatesManager templates={(data ?? []) as Template[]} />
    </div>
  );
}
