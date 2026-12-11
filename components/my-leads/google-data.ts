"use client";

import { useEffect, useState } from "react";

/*
 * Dados do Google para exibir os leads salvos. Ficam só na memória desta aba
 * (somem ao recarregar) — nada é gravado no banco nem no navegador, conforme os
 * termos do Google Maps Platform. A memória evita consultar de novo a mesma empresa
 * enquanto a pessoa navega entre páginas, o que poupa a cota gratuita.
 */

export type GoogleBasic = {
  name: string;
  category: string | null;
  address: string | null;
  neighborhood: string | null;
  city: string | null;
  state: string | null;
  mapsUrl: string | null;
  closed: boolean;
};
export type GoogleContact = { phone: string | null; phoneIntl: string | null; website: string | null; rating: number | null; reviews: number | null };

type Entry<T> = { status: "ok"; data: T } | { status: "missing" };

const basicCache = new Map<string, Entry<GoogleBasic>>();
const contactCache = new Map<string, Entry<GoogleContact>>();

async function call(kind: "basic" | "contact", leadIds: string[]) {
  const res = await fetch("/api/leads/google", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind, leadIds }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? "Não foi possível carregar os dados agora. Tente novamente mais tarde.");
  return json.items as { leadId: string; found: boolean; data: (GoogleBasic & GoogleContact) | null }[];
}

/** Nome, categoria e endereço dos leads visíveis. */
export function useGoogleBasic(leadIds: string[]) {
  const key = leadIds.join(",");
  const [, force] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const missing = leadIds.filter((id) => !basicCache.has(id));
    if (missing.length === 0) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    call("basic", missing.slice(0, 20))
      .then((items) => {
        for (const it of items) basicCache.set(it.leadId, it.found && it.data ? { status: "ok", data: it.data } : { status: "missing" });
        // Leads sem Place ID (manuais) ou não devolvidos: marcados como ausentes para não repetir a consulta.
        for (const id of missing) if (!basicCache.has(id)) basicCache.set(id, { status: "missing" });
      })
      .catch((e: Error) => !cancelled && setError(e.message))
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
          force((n) => n + 1);
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return { get: (id: string) => basicCache.get(id), loading, error };
}

/** Telefone, site e avaliações de UM lead (consulta mais cara — só ao abrir o lead). */
export function useGoogleContact(leadId: string | null, enabled: boolean) {
  const [, force] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!leadId || !enabled || contactCache.has(leadId)) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    call("contact", [leadId])
      .then((items) => {
        const it = items[0];
        contactCache.set(leadId, it?.found && it.data ? { status: "ok", data: it.data } : { status: "missing" });
      })
      .catch((e: Error) => !cancelled && setError(e.message))
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
          force((n) => n + 1);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [leadId, enabled]);

  return { entry: leadId ? contactCache.get(leadId) : undefined, loading, error };
}
