"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_MESSAGE } from "@/lib/leads/shared";

const templateSchema = z.object({
  name: z.string().trim().min(1, "Dê um nome ao modelo.").max(120, "Nome muito longo."),
  body: z.string().trim().min(1, "Escreva a mensagem.").max(1000, "A mensagem pode ter até 1.000 caracteres."),
});

const idSchema = z.string().uuid();

export type TemplateResult = { ok: boolean; error?: string; fieldErrors?: Record<string, string[] | undefined>; id?: string };

async function ctx() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

function done() {
  revalidatePath("/mensagens");
  revalidatePath("/encontrar-leads");
}

export async function saveTemplateAction(input: { id?: string | null; name: string; body: string }): Promise<TemplateResult> {
  const parsed = templateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: parsed.error.flatten().fieldErrors };
  const { supabase, user } = await ctx();
  if (!user) return { ok: false, error: "Sessão expirada." };

  if (input.id) {
    if (!idSchema.safeParse(input.id).success) return { ok: false, error: "Modelo inválido." };
    const { error } = await supabase.from("message_templates").update(parsed.data).eq("id", input.id);
    if (error) return { ok: false, error: "Não foi possível salvar." };
    done();
    return { ok: true, id: input.id };
  }

  const { data, error } = await supabase
    .from("message_templates")
    .insert({ ...parsed.data, user_id: user.id })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: "Não foi possível criar o modelo." };
  done();
  return { ok: true, id: data.id };
}

export async function duplicateTemplateAction(id: string): Promise<TemplateResult> {
  if (!idSchema.safeParse(id).success) return { ok: false, error: "Modelo inválido." };
  const { supabase, user } = await ctx();
  if (!user) return { ok: false, error: "Sessão expirada." };

  const { data: original } = await supabase.from("message_templates").select("name, body, category").eq("id", id).single();
  if (!original) return { ok: false, error: "Modelo não encontrado." };

  const { data, error } = await supabase
    .from("message_templates")
    .insert({ user_id: user.id, name: `${original.name} (cópia)`.slice(0, 120), body: original.body, category: original.category })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: "Não foi possível duplicar." };
  done();
  return { ok: true, id: data.id };
}

export async function deleteTemplateAction(id: string): Promise<TemplateResult> {
  if (!idSchema.safeParse(id).success) return { ok: false, error: "Modelo inválido." };
  const { supabase, user } = await ctx();
  if (!user) return { ok: false, error: "Sessão expirada." };
  const { error } = await supabase.from("message_templates").delete().eq("id", id);
  if (error) return { ok: false, error: "Não foi possível excluir." };
  done();
  return { ok: true };
}

export async function createDefaultTemplateAction(): Promise<TemplateResult> {
  return saveTemplateAction({ name: "Apresentação — presença digital", body: DEFAULT_MESSAGE });
}
