import "server-only";
import type ExcelJS from "exceljs";

/** Converte um instante para "horário de parede" de São Paulo — o Excel não guarda fuso. */
export function toSaoPauloWallClock(d: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  return new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute, +parts.second));
}

/** Célula de CSV (separador ;) com proteção contra injeção de fórmula ao abrir no Excel. */
export function csvCell(v: unknown) {
  const s = v instanceof Date ? v.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : String(v ?? "");
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[";\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(headers: string[], rows: unknown[][]) {
  return "﻿" + [headers.map(csvCell).join(";"), ...rows.map((r) => r.map(csvCell).join(";"))].join("\r\n");
}

export const NAVY = "FF0A1735";

/** Formatação padrão LeadFinder: cabeçalho azul-escuro, linhas zebradas, filtros e cabeçalho congelado. */
export function styleTable(ws: ExcelJS.Worksheet, columnCount: number) {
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
      cell.border = { bottom: { style: "thin", color: { argb: "FFE2E7F0" } } };
      cell.alignment = { vertical: "top", wrapText: true };
      if (n % 2 === 0) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF6F8FC" } };
    });
  });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columnCount } };
  ws.views = [{ state: "frozen", ySplit: 1 }];
}
