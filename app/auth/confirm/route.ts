import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/utils";

/**
 * Destino dos links enviados por e-mail (confirmação de cadastro, recuperação de senha, troca de e-mail).
 * Aceita os dois formatos do Supabase:
 *   - token_hash + type  (recomendado para SSR — ver templates de e-mail no README)
 *   - code               (fluxo PKCE padrão)
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"), type === "recovery" ? "/redefinir-senha" : "/dashboard");

  const supabase = await createClient();
  let ok = false;

  if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    ok = !error;
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    ok = !error;
  }

  if (ok) {
    const destination = type === "signup" || type === "email" ? `${next}${next.includes("?") ? "&" : "?"}verificado=1` : next;
    return NextResponse.redirect(new URL(destination, origin));
  }

  const failTarget = type === "recovery" || next === "/redefinir-senha" ? "/recuperar-senha" : "/login";
  return NextResponse.redirect(new URL(`${failTarget}?erro=link_invalido`, origin));
}
