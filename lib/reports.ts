// Definições compartilhadas do relatório de pesquisas (servidor e navegador).

export const REPORT_PERIODS = [
  { value: "30", label: "Últimos 30 dias", days: 30 },
  { value: "90", label: "Últimos 90 dias", days: 90 },
  { value: "365", label: "Últimos 12 meses", days: 365 },
  { value: "todos", label: "Todo o período", days: null },
] as const;

export type ReportRow = {
  id: string;
  created_at: string;
  segment: string;
  country: string;
  state: string | null;
  city: string | null;
  neighborhood: string | null;
  radius_km: number | null;
  filters: Record<string, unknown> | null;
  status: "running" | "completed" | "failed";
  results_count: number;
  contacts_count: number;
};

const STATUS_LABEL: Record<ReportRow["status"], string> = {
  completed: "Concluída",
  running: "Interrompida",
  failed: "Falhou",
};

function describeFilters(f: Record<string, unknown> | null): string {
  if (!f) return "";
  const parts: string[] = [];
  if (f.withPhone) parts.push("com telefone");
  if (f.withAddress) parts.push("com endereço");
  if (f.withWebsite) parts.push("com site");
  if (f.withoutWebsite) parts.push("sem site");
  if (f.withReviews) parts.push("com avaliações");
  if (f.minReviews != null) parts.push(`mín. ${f.minReviews} aval.`);
  if (f.maxReviews != null) parts.push(`máx. ${f.maxReviews} aval.`);
  if (f.minRating != null) parts.push(`nota ≥ ${f.minRating}`);
  return parts.join(", ");
}

/** Colunas disponíveis na exportação — todas são dados do próprio usuário, nenhuma vem do Google. */
export const REPORT_COLUMNS = [
  { key: "data", label: "Data", width: 18, value: (r: ReportRow) => new Date(r.created_at) },
  { key: "segmento", label: "Segmento", width: 28, value: (r: ReportRow) => r.segment },
  { key: "cidade", label: "Cidade", width: 22, value: (r: ReportRow) => r.city ?? "" },
  { key: "bairro", label: "Bairro", width: 22, value: (r: ReportRow) => r.neighborhood ?? "" },
  { key: "estado", label: "Estado", width: 10, value: (r: ReportRow) => r.state ?? "" },
  { key: "pais", label: "País", width: 8, value: (r: ReportRow) => r.country },
  { key: "raio", label: "Raio (km)", width: 11, value: (r: ReportRow) => (r.radius_km != null ? Number(r.radius_km) : "") },
  { key: "filtros", label: "Filtros", width: 36, value: (r: ReportRow) => describeFilters(r.filters) },
  { key: "encontrados", label: "Leads encontrados", width: 18, value: (r: ReportRow) => r.results_count },
  { key: "contatos", label: "Contatos realizados", width: 20, value: (r: ReportRow) => r.contacts_count },
  { key: "status", label: "Status", width: 14, value: (r: ReportRow) => STATUS_LABEL[r.status] },
] as const;

export type ReportColumnKey = (typeof REPORT_COLUMNS)[number]["key"];

export const DEFAULT_COLUMNS: ReportColumnKey[] = ["data", "segmento", "cidade", "bairro", "estado", "encontrados", "contatos", "status"];

export function sinceDate(period: string): string | null {
  const p = REPORT_PERIODS.find((x) => x.value === period) ?? REPORT_PERIODS[0];
  if (!p.days) return null;
  return new Date(Date.now() - p.days * 86400000).toISOString();
}

export { STATUS_LABEL };
