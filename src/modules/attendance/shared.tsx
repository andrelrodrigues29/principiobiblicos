import { useMemo } from "react";
import { api } from "@/core/api";
import { useAsync } from "@/core/hooks";
import { Select } from "@/core/ui";
import { addDays, formatDateBR, todayIso } from "@shared/dates";
import type { Metric, Schedule, ServiceType } from "@shared/types";

export interface AttendanceOptions {
  serviceTypes: ServiceType[];
  schedules: Schedule[];
  metrics: Metric[];
}

export function useAttendanceOptions(campusId: number | undefined) {
  return useAsync<AttendanceOptions | null>(
    () => (campusId ? api.get<AttendanceOptions>("/attendance/options", { campus_id: campusId }) : Promise.resolve(null)),
    [campusId],
  );
}

export const PERIODS = [
  { id: "30d", label: "Últimos 30 dias" },
  { id: "90d", label: "Últimos 3 meses" },
  { id: "180d", label: "Últimos 6 meses" },
  { id: "365d", label: "Últimos 12 meses" },
  { id: "ytd", label: "Este ano" },
  { id: "lastyear", label: "Ano passado" },
  { id: "custom", label: "Personalizado" },
] as const;
export type PeriodId = (typeof PERIODS)[number]["id"];

export function resolvePeriod(id: PeriodId, custom: { from: string; to: string }): { from: string; to: string } {
  const today = todayIso();
  const year = today.slice(0, 4);
  switch (id) {
    case "30d": return { from: addDays(today, -29), to: today };
    case "90d": return { from: addDays(today, -89), to: today };
    case "180d": return { from: addDays(today, -179), to: today };
    case "365d": return { from: addDays(today, -364), to: today };
    case "ytd": return { from: `${year}-01-01`, to: today };
    case "lastyear": return { from: `${Number(year) - 1}-01-01`, to: `${Number(year) - 1}-12-31` };
    case "custom": return custom;
  }
}

export function PeriodFilter({
  period,
  onPeriod,
  custom,
  onCustom,
}: {
  period: PeriodId;
  onPeriod: (p: PeriodId) => void;
  custom: { from: string; to: string };
  onCustom: (c: { from: string; to: string }) => void;
}) {
  return (
    <>
      <Select aria-label="Período" value={period} onChange={(e) => onPeriod(e.target.value as PeriodId)} className="w-auto">
        {PERIODS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
      </Select>
      {period === "custom" && (
        <>
          <input type="date" aria-label="Data inicial" value={custom.from} onChange={(e) => onCustom({ ...custom, from: e.target.value })}
            className="rounded-lg border-0 px-3 py-2 text-sm shadow-sm ring-1 ring-slate-300" />
          <input type="date" aria-label="Data final" value={custom.to} onChange={(e) => onCustom({ ...custom, to: e.target.value })}
            className="rounded-lg border-0 px-3 py-2 text-sm shadow-sm ring-1 ring-slate-300" />
        </>
      )}
    </>
  );
}

export function ServiceTypeFilter({ types, value, onChange }: { types: ServiceType[]; value: string; onChange: (v: string) => void }) {
  return (
    <Select aria-label="Culto" value={value} onChange={(e) => onChange(e.target.value)} className="w-auto">
      <option value="">Todos os cultos</option>
      {types.map((t) => (
        <option key={t.id} value={t.id}>{t.name}{t.active ? "" : " (inativo)"}</option>
      ))}
    </Select>
  );
}

export function useSortedMetrics(metrics: Metric[] | undefined, onlyActive = true) {
  return useMemo(
    () => (metrics ?? []).filter((m) => !onlyActive || m.active).sort((a, b) => a.sort_order - b.sort_order),
    [metrics, onlyActive],
  );
}

/** Paleta categórica validada (segura para daltonismo), na ordem de uso. */
export const PALETTE = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];

/** Rótulo do agrupamento dos gráficos (dia / semana / mês). */
export const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

export function bucketLabel(bucket: string, group: string, long = false) {
  if (group === "month") {
    const [y, m] = bucket.split("-");
    return long ? `${MONTHS[Number(m) - 1]}/${y}` : `${MONTHS[Number(m) - 1]}/${y.slice(2)}`;
  }
  const [, m, d] = bucket.split("-");
  if (group === "week") return long ? `Semana de ${formatDateBR(bucket)}` : `${d}/${m}`;
  return long ? formatDateBR(bucket) : `${d}/${m}`;
}
