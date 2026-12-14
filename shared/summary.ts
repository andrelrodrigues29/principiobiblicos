import type { AttendanceSummary, Metric, SummaryKpi } from "./types";
import { weekdayOf, addDays } from "./dates";

export type Grouping = "day" | "week" | "month";

export interface SummaryRecord {
  id: number;
  service_date: string;
  start_time: string;
  service_type_id: number;
  service_type_name: string;
  service_type_color: string;
  event_name: string | null;
  values: Record<string, number>;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Público total do culto = soma das métricas marcadas como "soma no total". */
export function recordTotal(values: Record<string, number>, metrics: Pick<Metric, "key" | "include_in_total">[]): number {
  return metrics.reduce((acc, m) => acc + (m.include_in_total ? (values[m.key] ?? 0) : 0), 0);
}

/** Início do agrupamento: semana começa na segunda-feira (o domingo fecha a semana). */
export function bucketOf(isoDate: string, grouping: Grouping): string {
  if (grouping === "day") return isoDate;
  if (grouping === "month") return isoDate.slice(0, 7);
  const wd = weekdayOf(isoDate); // 0 = domingo
  const diff = wd === 0 ? -6 : 1 - wd;
  return addDays(isoDate, diff);
}

function kpi(
  key: string,
  label: string,
  category: SummaryKpi["category"],
  current: SummaryRecord[],
  previous: SummaryRecord[] | null,
  pick: (r: SummaryRecord) => number | undefined,
): SummaryKpi {
  const vals = current.map(pick).filter((v): v is number => v !== undefined);
  const prevVals = previous?.map(pick).filter((v): v is number => v !== undefined) ?? [];
  const total = vals.reduce((a, b) => a + b, 0);
  return {
    key,
    label,
    category,
    counted: vals.length,
    total,
    average: vals.length ? round1(total / vals.length) : 0,
    previousAverage: previous && prevVals.length ? round1(prevVals.reduce((a, b) => a + b, 0) / prevVals.length) : null,
  };
}

/**
 * Monta os indicadores do painel. Médias consideram apenas os cultos em que a métrica
 * foi de fato contada (valor ausente ≠ zero).
 */
export function buildSummary(
  records: SummaryRecord[],
  previous: SummaryRecord[] | null,
  metrics: Metric[],
  period: { from: string; to: string },
  grouping: Grouping,
): AttendanceSummary {
  const totalOf = (r: SummaryRecord) => recordTotal(r.values, metrics);
  const activeMetrics = metrics.filter((m) => m.active).sort((a, b) => a.sort_order - b.sort_order);

  const series = new Map<string, { total: number; services: number }>();
  const byType = new Map<number, { id: number; name: string; color: string; services: number; total: number }>();
  const bySlot = new Map<string, { weekday: number; start_time: string; services: number; total: number; max: number }>();

  for (const r of records) {
    const t = totalOf(r);
    const b = bucketOf(r.service_date, grouping);
    const s = series.get(b) ?? { total: 0, services: 0 };
    s.total += t;
    s.services += 1;
    series.set(b, s);

    const ty = byType.get(r.service_type_id) ?? {
      id: r.service_type_id,
      name: r.service_type_name,
      color: r.service_type_color,
      services: 0,
      total: 0,
    };
    ty.services += 1;
    ty.total += t;
    byType.set(r.service_type_id, ty);

    const wd = weekdayOf(r.service_date);
    const key = `${wd}|${r.start_time}`;
    const sl = bySlot.get(key) ?? { weekday: wd, start_time: r.start_time, services: 0, total: 0, max: 0 };
    sl.services += 1;
    sl.total += t;
    sl.max = Math.max(sl.max, t);
    bySlot.set(key, sl);
  }

  return {
    period,
    recordCount: records.length,
    totalKpi: kpi("total", "Público total", "total", records, previous, totalOf),
    kpis: activeMetrics.map((m) => kpi(m.key, m.label, m.category, records, previous, (r) => r.values[m.key])),
    series: [...series.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([bucket, s]) => ({ bucket, total: s.total, services: s.services, average: round1(s.total / s.services) })),
    byServiceType: [...byType.values()]
      .map((t) => ({ ...t, average: round1(t.total / t.services) }))
      .sort((a, b) => b.average - a.average),
    bySlot: [...bySlot.values()]
      .map((s) => ({ weekday: s.weekday, start_time: s.start_time, services: s.services, max: s.max, average: round1(s.total / s.services) }))
      .sort((a, b) => a.weekday - b.weekday || a.start_time.localeCompare(b.start_time)),
    topServices: records
      .map((r) => ({
        id: r.id,
        service_date: r.service_date,
        start_time: r.start_time,
        name: r.event_name || r.service_type_name,
        total: totalOf(r),
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 5),
  };
}
