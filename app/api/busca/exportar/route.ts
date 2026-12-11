import { NextResponse, type NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/activity";
import { styleTable } from "@/lib/export";
import { OSM_ATTRIBUTION } from "@/lib/osm";
import { DEFAULT_MESSAGE, phoneKind, renderMessage, whatsappLink, type PlaceResult } from "@/lib/leads/shared";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Gera a planilha dos resultados de uma busca: empresa, telefone, link do WhatsApp e mensagem pronta.
 * Só aceita resultados do OpenStreetMap (licença ODbL permite exportar citando a fonte).
 * Dados do Google não podem ser exportados pelos termos do Google Maps Platform.
 */
const str = (max: number) => z.string().max(max).nullable().optional();
const placeSchema = z.object({
  id: z.string().regex(/^osm:(node|way|relation)\/\d+$/, "Só é possível exportar resultados do OpenStreetMap."),
  name: z.string().min(1).max(200),
  category: str(120),
  address: str(400),
  neighborhood: str(120),
  city: str(120),
  state: str(60),
  phone: str(60),
  phoneIntl: str(20),
  website: str(400),
  mapsUrl: str(300),
  distanceKm: z.number().nullable().optional(),
});
const bodySchema = z.object({
  segment: z.string().max(120).default(""),
  message: z.string().max(1000).default(DEFAULT_MESSAGE),
  places: z.array(placeSchema).min(1).max(1000),
});

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sessão expirada." }, { status: 401 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos." }, { status: 400 });
  const { segment, message, places } = parsed.data;

  const wb = new ExcelJS.Workbook();
  wb.creator = "LeadFinder";
  wb.created = new Date();
  const ws = wb.addWorksheet("Empresas");
  ws.columns = [
    { header: "Empresa", key: "name", width: 32 },
    { header: "Categoria", key: "category", width: 20 },
    { header: "Telefone", key: "phone", width: 18 },
    { header: "Tipo", key: "kind", width: 9 },
    { header: "WhatsApp", key: "wa", width: 16 },
    { header: "Mensagem", key: "message", width: 60 },
    { header: "Endereço", key: "address", width: 40 },
    { header: "Bairro", key: "neighborhood", width: 18 },
    { header: "Cidade", key: "city", width: 18 },
    { header: "Site", key: "website", width: 30 },
    { header: "Distância (km)", key: "distance", width: 14 },
    { header: "Ver no mapa", key: "map", width: 14 },
  ];

  for (const p of places) {
    const place = { ...p, lat: null, lng: null, rating: null, reviews: null } as PlaceResult;
    const text = renderMessage(message, place, segment);
    const wa = p.phoneIntl ? whatsappLink(p.phoneIntl, text, "app") : null;
    const kind = phoneKind(p.phoneIntl ?? null);
    const row = ws.addRow({
      name: p.name,
      category: p.category ?? "",
      phone: p.phone ?? "",
      kind: kind === "mobile" ? "Celular" : kind === "landline" ? "Fixo" : p.phone ? "—" : "",
      wa: wa ? "Abrir conversa" : "",
      message: wa ? text : "",
      address: p.address ?? "",
      neighborhood: p.neighborhood ?? "",
      city: p.city ?? "",
      website: p.website ?? "",
      distance: p.distanceKm ?? "",
      map: p.mapsUrl ? "Abrir" : "",
    });
    if (wa) row.getCell("wa").value = { text: "Abrir conversa", hyperlink: wa };
    if (p.website) row.getCell("website").value = { text: p.website.replace(/^https?:\/\//, ""), hyperlink: p.website };
    if (p.mapsUrl) row.getCell("map").value = { text: "Abrir", hyperlink: p.mapsUrl };
  }

  styleTable(ws, ws.columns.length);
  for (const key of ["wa", "website", "map"]) {
    ws.getColumn(key).eachCell((cell, n) => {
      if (n > 1 && cell.value) cell.font = { color: { argb: key === "wa" ? "FF178A2E" : "FF1D5FEF" }, underline: true, bold: key === "wa" };
    });
  }

  const src = wb.addWorksheet("Fonte");
  src.getColumn(1).width = 90;
  src.addRow(["Dados de estabelecimentos: " + OSM_ATTRIBUTION]).font = { bold: true };
  src.addRow(["https://www.openstreetmap.org/copyright"]);
  src.addRow([`Gerado pelo LeadFinder em ${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}.`]);
  src.addRow(["Respeite a LGPD: contate com moderação, ofereça a opção de não receber mensagens e atenda pedidos de exclusão."]);

  await logActivity(user.id, "export_search_results", { rows: places.length });
  const buffer = await wb.xlsx.writeBuffer();
  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(buffer as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="leadfinder-empresas-${stamp}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
