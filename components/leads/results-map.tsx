"use client";

import { useEffect, useRef, useState } from "react";
import { MapPinOff } from "lucide-react";
import type { PlaceResult } from "@/lib/leads/shared";

/** Carrega a Maps JavaScript API uma única vez por página. */
let loader: Promise<void> | null = null;
function loadMaps(key: string) {
  if (typeof window === "undefined") return Promise.reject();
  if (typeof google !== "undefined" && google.maps?.Map) return Promise.resolve();
  if (!loader) {
    loader = new Promise<void>((resolve, reject) => {
      const cbName = "__leadfinderMapsReady";
      (window as unknown as Record<string, () => void>)[cbName] = () => resolve();
      const s = document.createElement("script");
      s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&language=pt-BR&loading=async&callback=${cbName}`;
      s.async = true;
      s.onerror = () => {
        loader = null;
        reject(new Error("Falha ao carregar o Google Maps."));
      };
      document.head.appendChild(s);
    });
  }
  return loader;
}

const pin = (active: boolean): google.maps.Symbol => ({
  path: "M12 2C7.6 2 4 5.5 4 9.9c0 5.6 6.8 11.1 7.4 11.6.4.3.9.3 1.2 0 .6-.5 7.4-6 7.4-11.6C20 5.5 16.4 2 12 2Z",
  fillColor: active ? "#06B6D4" : "#2563EB",
  fillOpacity: 1,
  strokeColor: "#FFFFFF",
  strokeWeight: 2,
  scale: active ? 1.7 : 1.3,
  anchor: new google.maps.Point(12, 22),
});

type Props = {
  apiKey: string;
  places: PlaceResult[];
  selectedId: string | null;
  onSelect: (id: string) => void;
};

export function ResultsMap({ apiKey, places, selectedId, onSelect }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<google.maps.Map | null>(null);
  const markers = useRef(new Map<string, google.maps.Marker>());
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!apiKey) return;
    let cancelled = false;
    loadMaps(apiKey)
      .then(() => {
        if (cancelled || !el.current || map.current) return;
        map.current = new google.maps.Map(el.current, {
          center: { lat: -14.235, lng: -51.925 },
          zoom: 4,
          disableDefaultUI: true,
          zoomControl: true,
          fullscreenControl: true,
          clickableIcons: false,
        });
        setReady(true);
      })
      .catch((e: Error) => setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [apiKey]);

  // Sincroniza os marcadores com a lista de resultados.
  useEffect(() => {
    if (!ready || !map.current) return;
    const current = markers.current;
    const ids = new Set(places.map((p) => p.id));

    for (const [id, m] of current) {
      if (!ids.has(id)) {
        m.setMap(null);
        current.delete(id);
      }
    }

    const bounds = new google.maps.LatLngBounds();
    let any = false;
    for (const p of places) {
      if (p.lat == null || p.lng == null) continue;
      any = true;
      bounds.extend({ lat: p.lat, lng: p.lng });
      if (!current.has(p.id)) {
        const m = new google.maps.Marker({
          map: map.current,
          position: { lat: p.lat, lng: p.lng },
          title: p.name,
          icon: pin(false),
        });
        m.addListener("click", () => onSelect(p.id));
        current.set(p.id, m);
      }
    }
    if (any) {
      map.current.fitBounds(bounds, 48);
      const z = map.current.getZoom();
      if (z && z > 16) map.current.setZoom(16);
    }
    // onSelect é estável o suficiente; evitamos recriar marcadores a cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [places, ready]);

  // Destaca o selecionado.
  useEffect(() => {
    if (!ready) return;
    for (const [id, m] of markers.current) {
      const active = id === selectedId;
      m.setIcon(pin(active));
      m.setZIndex(active ? 999 : undefined);
      if (active && map.current) map.current.panTo(m.getPosition()!);
    }
  }, [selectedId, ready]);

  if (!apiKey || error) {
    return (
      <div className="flex h-full min-h-[280px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed bg-muted/40 p-6 text-center text-sm text-muted-foreground">
        <MapPinOff className="size-6" />
        <p className="font-medium text-foreground">{error ?? "Mapa não configurado"}</p>
        {!error && (
          <p>
            Adicione <code className="rounded bg-muted px-1">NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY</code> para ver os
            estabelecimentos no mapa.
          </p>
        )}
      </div>
    );
  }

  return <div ref={el} className="h-full min-h-[280px] w-full overflow-hidden rounded-xl border bg-muted" aria-label="Mapa dos resultados" />;
}
