"use client";

import { Lock, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox, Select } from "@/components/ui/controls";
import { BR_STATES, COUNTRIES, SEGMENTS, type SearchFilters, type SegmentValue } from "@/lib/leads/shared";

export type SearchFormValues = {
  segment: SegmentValue;
  customSegment: string;
  country: string;
  state: string;
  city: string;
  neighborhood: string;
  radiusKm: string;
  filters: Omit<SearchFilters, "minReviews" | "maxReviews" | "minRating"> & {
    minReviews: string;
    maxReviews: string;
    minRating: string;
  };
};

export const initialFormValues: SearchFormValues = {
  segment: "restaurantes",
  customSegment: "",
  country: "BR",
  state: "",
  city: "",
  neighborhood: "",
  radiusKm: "",
  filters: {
    withPhone: true,
    withWebsite: false,
    withoutWebsite: false,
    withAddress: false,
    withReviews: false,
    minReviews: "",
    maxReviews: "",
    minRating: "",
  },
};

type Props = {
  values: SearchFormValues;
  onChange: (v: SearchFormValues) => void;
  onSubmit: () => void;
  disabled: boolean;
  advancedAllowed: boolean;
  /** Avaliações só existem no Google; no OpenStreetMap o bloco some. */
  showRatings: boolean;
  limitReached: boolean;
  planName: string;
};

export function SearchForm({ values, onChange, onSubmit, disabled, advancedAllowed, showRatings, limitReached, planName }: Props) {
  const set = <K extends keyof SearchFormValues>(key: K, value: SearchFormValues[K]) => onChange({ ...values, [key]: value });
  const setFilter = <K extends keyof SearchFormValues["filters"]>(key: K, value: SearchFormValues["filters"][K]) =>
    onChange({ ...values, filters: { ...values.filters, [key]: value } });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="space-y-6"
    >
      {/* Segmento */}
      <fieldset className="space-y-3" disabled={disabled}>
        <legend className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">1 · Segmento</legend>
        <Select aria-label="Segmento" value={values.segment} onChange={(e) => set("segment", e.target.value as SegmentValue)}>
          {SEGMENTS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </Select>
        {values.segment === "outro" && (
          <Input
            placeholder="Ex.: pet shops, padarias, contabilidade"
            value={values.customSegment}
            onChange={(e) => set("customSegment", e.target.value)}
            maxLength={80}
            required
            aria-label="Segmento personalizado"
          />
        )}
      </fieldset>

      {/* Localização */}
      <fieldset className="space-y-3" disabled={disabled}>
        <legend className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">2 · Localização</legend>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="country">País</Label>
            <Select id="country" value={values.country} onChange={(e) => onChange({ ...values, country: e.target.value, state: "" })}>
              {COUNTRIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="state">Estado</Label>
            {values.country === "BR" ? (
              <Select id="state" value={values.state} onChange={(e) => set("state", e.target.value)}>
                <option value="">Todos</option>
                {BR_STATES.map((uf) => (
                  <option key={uf} value={uf}>
                    {uf}
                  </option>
                ))}
              </Select>
            ) : (
              <Input id="state" value={values.state} onChange={(e) => set("state", e.target.value)} maxLength={60} />
            )}
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="city">Cidade *</Label>
          <Input id="city" placeholder="Ex.: Teresópolis" value={values.city} onChange={(e) => set("city", e.target.value)} required minLength={2} maxLength={80} />
        </div>
        <div className="grid grid-cols-[1fr_110px] gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="neighborhood">Bairro</Label>
            <Input id="neighborhood" placeholder="Opcional" value={values.neighborhood} onChange={(e) => set("neighborhood", e.target.value)} maxLength={80} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="radius">Raio (km)</Label>
            <Input id="radius" type="number" min={1} max={50} step={1} placeholder="—" value={values.radiusKm} onChange={(e) => set("radiusKm", e.target.value)} />
          </div>
        </div>
      </fieldset>

      {/* Filtros */}
      <fieldset className="space-y-3" disabled={disabled}>
        <legend className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">3 · Filtros</legend>
        <div className="grid gap-2.5">
          <Checkbox label="Com telefone" checked={values.filters.withPhone} onChange={(e) => setFilter("withPhone", e.target.checked)} />
          <Checkbox label="Com endereço" checked={values.filters.withAddress} onChange={(e) => setFilter("withAddress", e.target.checked)} />
          <Checkbox
            label="Com site"
            checked={values.filters.withWebsite}
            onChange={(e) => onChange({ ...values, filters: { ...values.filters, withWebsite: e.target.checked, withoutWebsite: e.target.checked ? false : values.filters.withoutWebsite } })}
          />
          <Checkbox
            label="Sem site cadastrado"
            checked={values.filters.withoutWebsite}
            onChange={(e) => onChange({ ...values, filters: { ...values.filters, withoutWebsite: e.target.checked, withWebsite: e.target.checked ? false : values.filters.withWebsite } })}
          />
        </div>

        {showRatings && (
        <div className="space-y-3 rounded-lg border border-dashed p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            {!advancedAllowed && <Lock className="size-3.5" />}
            Avaliações no Google {!advancedAllowed && `· indisponível no plano ${planName}`}
          </p>
          <Checkbox
            label="Somente com avaliações"
            disabled={!advancedAllowed}
            checked={values.filters.withReviews}
            onChange={(e) => setFilter("withReviews", e.target.checked)}
          />
          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1">
              <Label htmlFor="minReviews" className="text-xs">Mín. aval.</Label>
              <Input id="minReviews" type="number" min={0} disabled={!advancedAllowed} value={values.filters.minReviews} onChange={(e) => setFilter("minReviews", e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="maxReviews" className="text-xs">Máx. aval.</Label>
              <Input id="maxReviews" type="number" min={0} disabled={!advancedAllowed} value={values.filters.maxReviews} onChange={(e) => setFilter("maxReviews", e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="minRating" className="text-xs">Nota mín.</Label>
              <Input id="minRating" type="number" min={0} max={5} step={0.5} disabled={!advancedAllowed} value={values.filters.minRating} onChange={(e) => setFilter("minRating", e.target.value)} />
            </div>
          </div>
        </div>
        )}
      </fieldset>

      <Button type="submit" size="lg" className="w-full" disabled={disabled || limitReached}>
        <Search /> {limitReached ? "Limite mensal atingido" : "Pesquisar empresas"}
      </Button>
    </form>
  );
}
