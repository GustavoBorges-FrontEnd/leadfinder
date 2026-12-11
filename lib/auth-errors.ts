import type { AuthError } from "@supabase/supabase-js";

/** Traduz os erros do Supabase Auth para mensagens claras em português. */
export function translateAuthError(error: AuthError | Error | null | undefined): string {
  if (!error) return "Ocorreu um erro inesperado. Tente novamente.";
  const code = "code" in error ? (error as AuthError).code : undefined;
  const msg = error.message?.toLowerCase() ?? "";

  if (code === "invalid_credentials" || msg.includes("invalid login credentials"))
    return "E-mail ou senha incorretos.";
  if (code === "email_not_confirmed" || msg.includes("email not confirmed"))
    return "Seu e-mail ainda não foi confirmado. Verifique sua caixa de entrada.";
  if (code === "user_already_exists" || msg.includes("already registered"))
    return "Já existe uma conta com este e-mail.";
  if (code === "weak_password" || msg.includes("password should"))
    return "Senha fraca. Use pelo menos 8 caracteres com letras e números.";
  if (code === "same_password" || msg.includes("should be different"))
    return "A nova senha deve ser diferente da atual.";
  if (code === "over_email_send_rate_limit" || code === "over_request_rate_limit" || msg.includes("rate limit"))
    return "Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.";
  if (code === "otp_expired" || msg.includes("expired"))
    return "Este link expirou. Solicite um novo.";
  if (code === "user_banned") return "Esta conta está bloqueada. Fale com o suporte.";
  if (code === "session_not_found" || code === "session_expired")
    return "Sua sessão expirou. Entre novamente.";

  return "Não foi possível concluir a operação. Tente novamente.";
}
