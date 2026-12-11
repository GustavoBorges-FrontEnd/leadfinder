import { Alert } from "@/components/ui/alert";

/** Exibido quando o Supabase ainda não foi configurado no .env.local. */
export function SupabaseSetupNotice() {
  return (
    <Alert variant="warning" title="Supabase não configurado">
      Preencha <code className="rounded bg-muted px-1">NEXT_PUBLIC_SUPABASE_URL</code> e{" "}
      <code className="rounded bg-muted px-1">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> no arquivo{" "}
      <code className="rounded bg-muted px-1">.env.local</code> e reinicie o servidor. O passo a passo está no README.
    </Alert>
  );
}
