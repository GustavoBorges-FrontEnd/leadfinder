import "server-only";
import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";

/**
 * Cliente com a service role key — IGNORA o RLS.
 * Use somente no servidor, em operações que o próprio usuário não pode fazer
 * diretamente (registrar consumo de plano, gravar assinaturas vindas do Stripe,
 * receber webhooks do WhatsApp, ações do painel administrativo).
 */
export function createAdminClient() {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!publicEnv.supabaseUrl || !serviceKey) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY não configurada.");
  }
  return createClient(publicEnv.supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
