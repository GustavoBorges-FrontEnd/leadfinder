// Tipos de domínio do LeadFinder.
// Para tipos gerados a partir do banco: npx supabase gen types typescript --project-id <id> > types/database.ts

export type UserRole = "user" | "admin";

export type UserProfile = {
  id: string;
  email: string;
  full_name: string | null;
  company_name: string | null;
  phone: string | null;
  avatar_url: string | null;
  role: UserRole;
  is_blocked: boolean;
  created_at: string;
  whatsapp_number: string | null;
  whatsapp_open_mode: "app" | "web";
};

export const LEAD_STATUSES = [
  { value: "novo", label: "Novo lead" },
  { value: "pendente", label: "Pendente de contato" },
  { value: "contatado", label: "Contatado" },
  { value: "respondeu", label: "Respondeu" },
  { value: "interessado", label: "Interessado" },
  { value: "nao_interessado", label: "Não interessado" },
  { value: "convertido", label: "Cliente convertido" },
] as const;

export type LeadStatus = (typeof LEAD_STATUSES)[number]["value"];

export type DashboardStats = {
  leads_found: number;
  leads_saved: number;
  leads_contacted: number;
  leads_replied: number;
  leads_converted: number;
  searches_total: number;
};

export type SearchRow = {
  id: string;
  segment: string;
  city: string | null;
  state: string | null;
  neighborhood: string | null;
  status: "running" | "completed" | "failed";
  results_count: number;
  saved_count: number;
  created_at: string;
};
