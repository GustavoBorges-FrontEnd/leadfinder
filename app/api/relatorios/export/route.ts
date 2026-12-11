import { NextResponse, type NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { createClient } from "@/lib/supabase/server";
import { getUserPlan } from "@/lib/plans";
import { logActivity } from "@/lib/activity";
import { csvCell, toSaoPauloWallClock } from "@/lib/export";
import { DEFAULT_COLUMNS, REPORT_COLUMNS, sinceDate, type ReportColumnKey, type ReportRow } from "@/lib/reports";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_ROWS = 10_000;

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sessão expirada." }, { status: 401 });

  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const plan = await getUserPlan(user.id).catch(() => null);
    if (plan && !plan.search_history) {
      return NextResponse.json({ error: `O histórico de pesquisas não está disponível no plano ${plan.name}.` }, { status: 403 });
    }
  }

  const params = request.nextUrl.searchParams;
  const format = params.get("formato") === "csv" ? "csv" : "xlsx";
  const period = params.get("periodo") ?? "30";
  const requested = (params.get("colunas") ?? "").split(",").filter(Boolean);
  const keys = (requested.length ? requested : DEFAULT_COLUMNS).filter((k): k is ReportColumnKey =>
    REPORT_COLUMNS.some((c) => c.key === k),
  );
  if (keys.length === 0) return NextResponse.json({ error: "Escolha ao menos uma coluna." }, { status: 400 });
  const columns = REPORT_COLUMNS.filter((c) => keys.includes(c.key));

  let query = supabase
    .from("search_report")
    .select("id, created_at, segment, country, state, city, neighborhood, radius_km, filters, status, results_count, contacts_count")
    .order("created_at", { ascending: false })
    .limit(MAX_ROWS);
  const since = sinceDate(period);
  if (since) query = query.gte("created_at", since);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: "Não foi possível gerar o relatório." }, { status: 500 });
  const rows = (data ?? []) as ReportRow[];

  const stamp = new Date().toISOString().slice(0, 10);
  await logActivity(user.id, "export", { format, rows: rows.length, columns: keys });

  if (format === "csv") {
    const lines = [columns.map((c) => csvCell(c.label)).join(";"), ...rows.map((r) => columns.map((c) => csvCell(c.value(r))).join(";"))];
    return new NextResponse("﻿" + lines.join("\r\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="leadfinder-pesquisas-${stamp}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  // ---------------- Excel
  const wb = new ExcelJS.Workbook();
  wb.creator = "LeadFinder";
  wb.created = new Date();

  const NAVY = "FF0A1735";
  const BORDER = { style: "thin" as const, color: { argb: "FFE2E7F0" } };

  const ws = wb.addWorksheet("Pesquisas", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = columns.map((c) => ({ header: c.label, key: c.key, width: c.width }));
  for (const r of rows) {
    ws.addRow(
      Object.fromEntries(
        columns.map((c) => {
          const v = c.value(r);
          return [c.key, v instanceof Date ? toSaoPauloWallClock(v) : v];
        }),
      ),
    );
  }

  const header = ws.getRow(1);
  header.height = 22;
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
    cell.alignment = { vertical: "middle" };
  });
  ws.eachRow((row, n) => {
    if (n === 1) return;
    row.eachCell((cell) => {
      cell.border = { bottom: BORDER };
      if (n % 2 === 0) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF6F8FC" } };
    });
  });
  columns.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    if (c.key === "data") col.numFmt = "dd/mm/yyyy hh:mm";
    if (c.key === "encontrados" || c.key === "contatos") col.numFmt = "#,##0";
  });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };

  // Aba de resumo
  const ok = rows.filter((r) => r.status !== "failed");
  const totalFound = ok.reduce((s, r) => s + r.results_count, 0);
  const totalContacts = ok.reduce((s, r) => s + r.contacts_count, 0);
  const group = (key: (r: ReportRow) => string) => {
    const m = new Map<string, { found: number; contacts: number; searches: number }>();
    for (const r of ok) {
      const k = key(r);
      const g = m.get(k) ?? { found: 0, contacts: 0, searches: 0 };
      g.found += r.results_count;
      g.contacts += r.contacts_count;
      g.searches += 1;
      m.set(k, g);
    }
    return [...m].sort((a, b) => b[1].found - a[1].found);
  };

  const sum = wb.addWorksheet("Resumo");
  sum.columns = [{ width: 34 }, { width: 14 }, { width: 18 }, { width: 18 }];
  const title = sum.addRow(["Relatório de prospecção — LeadFinder"]);
  title.font = { bold: true, size: 14, color: { argb: NAVY } };
  sum.addRow([`Gerado em ${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`]).font = { color: { argb: "FF5B6475" } };
  sum.addRow([]);
  for (const [label, value] of [
    ["Pesquisas realizadas", ok.length],
    ["Leads encontrados", totalFound],
    ["Contatos realizados", totalContacts],
    ["Taxa de contato", totalFound ? totalContacts / totalFound : 0],
  ] as const) {
    const row = sum.addRow([label, value]);
    row.getCell(1).font = { bold: true };
    if (label === "Taxa de contato") row.getCell(2).numFmt = "0.0%";
  }

  const table = (heading: string, data: [string, { found: number; contacts: number; searches: number }][]) => {
    sum.addRow([]);
    const h = sum.addRow([heading, "Pesquisas", "Leads encontrados", "Contatos"]);
    h.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
    });
    for (const [k, g] of data) sum.addRow([k, g.searches, g.found, g.contacts]);
  };
  table("Segmento", group((r) => r.segment));
  table("Região", group((r) => [r.city, r.state].filter(Boolean).join(" – ") || "Sem cidade"));

  const buffer = await wb.xlsx.writeBuffer();
  return new NextResponse(buffer as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="leadfinder-pesquisas-${stamp}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
