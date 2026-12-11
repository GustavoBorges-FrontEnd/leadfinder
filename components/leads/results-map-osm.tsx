"use client";

import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import type { CircleMarker, Map as LeafletMap } from "leaflet";
import type { PlaceResult } from "@/lib/leads/shared";

/**
 * Mapa gratuito com Leaflet + tiles do OpenStreetMap (sem chave).
 * Os tiles públicos do OSM são para uso moderado; para muito tráfego, troque
 * NEXT_PUBLIC_MAP_TILES_URL por um provedor de tiles (ex.: MapTiler, Stadia) — ver README.
 */
const TILES = process.env.NEXT_PUBLIC_MAP_TILES_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';

const style = (active: boolean) => ({
  radius: active ? 10 : 7,
  color: "#ffffff",
  weight: 2,
  fillColor: active ? "#06B6D4" : "#2563EB",
  fillOpacity: 1,
});

type Props = { places: PlaceResult[]; selectedId: string | null; onSelect: (id: string) => void };

export function ResultsMapOsm({ places, selectedId, onSelect }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const markers = useRef(new Map<string, CircleMarker>());
  const L = useRef<typeof import("leaflet") | null>(null);
  const [ready, setReady] = useState(false);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  // Cria o mapa só no navegador (Leaflet não funciona no servidor).
  useEffect(() => {
    let cancelled = false;
    import("leaflet").then((mod) => {
      if (cancelled || !el.current || map.current) return;
      L.current = mod;
      map.current = mod.map(el.current, { zoomControl: true, attributionControl: true }).setView([-14.235, -51.925], 4);
      mod.tileLayer(TILES, { attribution: ATTRIBUTION, maxZoom: 19 }).addTo(map.current);
      setReady(true);
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      markers.current.clear();
    };
  }, []);

  useEffect(() => {
    const lf = L.current;
    if (!ready || !lf || !map.current) return;
    const current = markers.current;
    const ids = new Set(places.map((p) => p.id));
    for (const [id, m] of current) {
      if (!ids.has(id)) {
        m.remove();
        current.delete(id);
      }
    }
    const pts: [number, number][] = [];
    for (const p of places) {
      if (p.lat == null || p.lng == null) continue;
      pts.push([p.lat, p.lng]);
      if (!current.has(p.id)) {
        const m = lf.circleMarker([p.lat, p.lng], style(false)).addTo(map.current);
        m.bindTooltip(p.name);
        m.on("click", () => onSelectRef.current(p.id));
        current.set(p.id, m);
      }
    }
    if (pts.length) map.current.fitBounds(lf.latLngBounds(pts), { padding: [32, 32], maxZoom: 16 });
  }, [places, ready]);

  useEffect(() => {
    if (!ready || !map.current) return;
    for (const [id, m] of markers.current) {
      const active = id === selectedId;
      const st = style(active);
      m.setStyle(st);
      m.setRadius(st.radius);
      if (active) {
        m.bringToFront();
        map.current.panTo(m.getLatLng());
      }
    }
  }, [selectedId, ready]);

  return <div ref={el} className="relative z-0 h-full min-h-[280px] w-full overflow-hidden rounded-xl border bg-muted" aria-label="Mapa dos resultados" />;
}
