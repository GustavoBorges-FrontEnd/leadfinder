import { NextResponse, type NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getUserPlan } from "@/lib/plans";
import { logActivity } from "@/lib/activity";
import { styleTable, toCsv, toSaoPauloWallClock } from "@/lib/export";
import { DEFAULT_LEAD_EXPORT, LEAD_COLUMNS, LEAD_EXPORT_COLUMNS, parseFilters, type LeadExportKey, type LeadRow } from "@/lib/leads/crm";
import { leadsQuery } from "@/lib/leads/query";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_ROWS = 10_000;

/**
 * Exporta Meus Leads em Excel/CSV: todos, filtrados ou selecionados.
 * Só entram dados do próprio usuário (status, contatos que ele digitou, observações, datas)
 * e o link do Google Maps montado a partir do Place ID — nenhum conteúdo do Google.
 */
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sessão expirada." }, { status: 401 });

  const sp = Object.fromEntries(request.nextUrl.searchParams);
  const format = sp.formato === "csv" ? "csv" : "xlsx";
  const scope = sp.escopo === "selecionados" || sp.escopo === "filtrados" ? sp.escopo : "todos";

  const fullCrm = process.env.SUPABASE_SERVICE_ROLE_KEY ? ((await getUserPlan(user.id).catch(() => null))?.full_crm ?? true) : true;
  const valid = new Set<string>([...LEAD_EXPORT_COLUMNS.map((c) => c.key), ...(fullCrm ? ["observacoes"] : [])]);
  const keys = ((sp.colunas ?? "").split(",").filter(Boolean).length ? sp.colunas.split(",") : DEFAULT_LEAD_EXPORT).filter((k): k is LeadExportKey => valid.has(k));
  if (keys.length === 0) return NextResponse.json({ error: "Escolha ao menos uma coluna." }, { status: 400 });

  let ids: string[] = [];
  if (scope === "selecionados") {
    const parsedIds = z.array(z.string().uuid()).min(1).max(5000).safeParse((sp.ids ?? "").split(",").filter(Boolean));
    if (!parsedIds.success) return NextResponse.json({ error: "Seleção inválida." }, { status: 400 });
    ids = parsedIds.data;
  }
  const query =
    scope === "selecionados"
      ? supabase.from("leads").select(LEAD_COLUMNS).in("id", ids).order("found_at", { ascending: false })
      : leadsQuery(supabase, scope === "filtrados" ? parseFilters(sp) : parseFilters({ ordem: sp.ordem }));
  const { data, error } = await query.limit(MAX_ROWS);
  if (error) return NextResponse.json({ error: "Não foi possível gerar a exportação." }, { status: 500 });
  const rows = (data ?? []) as LeadRow[];

  // Observações (concatenadas, mais recentes primeiro)
  const notesByLead = new Map<string, string[]>();
  if (keys.includes("observacoes") && rows.length) {
    const { data: notes } = await supabase
      .from("lead_notes")
      .select("lead_id, content, created_at")
      .in("lead_id", rows.map((r) => r.id).slice(0, 2000))
      .order("created_at", { ascending: false });
    for (const n of notes ?? []) {
      const list = notesByLead.get(n.lead_id) ?? [];
      list.push(`${new Date(n.created_at).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}: ${n.content}`);
      notesByLead.set(n.lead_id, list);
    }
  }

  const columns = keys.map((k) =>
    k === "observacoes"
      ? { key: k, label: "Observações", width: 50, value: (r: LeadRow) => (notesByLead.get(r.id) ?? []).join("\n") }
      : LEAD_EXPORT_COLUMNS.find((c) => c.key === k)!,
  );

  await logActivity(user.id, "export_leads", { format, scope, rows: rows.length, columns: keys });
  const stamp = new Date().toISOString().slice(0, 10);

  if (format === "csv") {
    const body = toCsv(
      columns.map((c) => c.label),
      rows.map((r) => columns.map((c) => (c.value as (r: LeadRow) => unknown)(r))),
    );
    return new NextResponse(body, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="leadfinder-meus-leads-${stamp}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const wb = new ExcelJS.Workbook();
  wb.creator = "LeadFinder";
  wb.created = new Date();
  const ws = wb.addWorksheet("Meus Leads");
  ws.columns = columns.map((c) => ({ header: c.label, key: c.key, width: c.width }));

  const mapsIdx = columns.findIndex((c) => c.key === "maps");
  for (const r of rows) {
    const row = ws.addRow(
      Object.fromEntries(
        columns.map((c) => {
          const v = (c.value as (r: LeadRow) => unknown)(r);
          return [c.key, v instanceof Date ? toSaoPauloWallClock(v) : v];
        }),
      ),
    );
    // Link clicável para o Google Maps
    if (mapsIdx >= 0) {
      const cell = row.getCell(mapsIdx + 1);
      const url = String(cell.value ?? "");
      if (url) {
        cell.value = { text: "Abrir no Maps", hyperlink: url };
        cell.font = { color: { argb: "FF1D5FEF" }, underline: true };
      }
    }
  }

  columns.forEach((c, i) => {
    if (c.key === "ultimo_contato" || c.key === "salvo_em") ws.getColumn(i + 1).numFmt = "dd/mm/yyyy hh:mm";
  });
  styleTable(ws, columns.length);
  // Mantém o link azul depois do estilo zebrado
  if (mapsIdx >= 0) {
    ws.getColumn(mapsIdx + 1).eachCell((cell, n) => {
      if (n > 1 && cell.value) cell.font = { color: { argb: "FF1D5FEF" }, underline: true };
    });
  }

  const buffer = await wb.xlsx.writeBuffer();
  return new NextResponse(buffer as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="leadfinder-meus-leads-${stamp}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
