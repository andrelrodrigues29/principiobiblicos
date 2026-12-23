import { describe, expect, it } from "vitest";
import { buildSummary, bucketOf, recordTotal, type SummaryRecord } from "../shared/summary";
import type { Metric } from "../shared/types";

const m = (key: string, include: boolean, sort: number): Metric => ({
  id: sort, key, label: key, description: null, category: "pessoas", include_in_total: include, required: false, sort_order: sort, active: true,
});
const metrics = [m("pessoas_templo", true, 1), m("voluntarios", true, 2), m("visitantes", false, 3)];

const rec = (id: number, date: string, time: string, values: Record<string, number>, type = 1): SummaryRecord => ({
  id, service_date: date, start_time: time, service_type_id: type, service_type_name: `T${type}`, service_type_color: "#000", event_name: null, values,
});

describe("indicadores", () => {
  it("público total soma só as métricas marcadas", () => {
    expect(recordTotal({ pessoas_templo: 100, voluntarios: 20, visitantes: 5 }, metrics)).toBe(120);
  });

  it("semana começa na segunda e o domingo fecha a semana", () => {
    expect(bucketOf("2026-12-13", "week")).toBe("2026-12-07"); // domingo
    expect(bucketOf("2026-12-09", "week")).toBe("2026-12-07"); // quarta
    expect(bucketOf("2026-12-14", "week")).toBe("2026-12-14"); // segunda
    expect(bucketOf("2026-12-14", "month")).toBe("2026-12");
  });

  it("média ignora cultos em que a métrica não foi contada", () => {
    const s = buildSummary(
      [rec(1, "2026-12-06", "10:00", { pessoas_templo: 100, visitantes: 10 }), rec(2, "2026-12-09", "20:00", { pessoas_templo: 50 })],
      null, metrics, { from: "2026-12-01", to: "2026-12-31" }, "week",
    );
    expect(s.kpis.find((k) => k.key === "visitantes")!.average).toBe(10);
    expect(s.totalKpi.average).toBe(75);
    expect(s.totalKpi.previousAverage).toBeNull();
    expect(s.series).toEqual([
      { bucket: "2026-11-30", total: 100, services: 1, average: 100 },
      { bucket: "2026-12-07", total: 50, services: 1, average: 50 },
    ]);
    expect(s.bySlot.map((x) => x.weekday)).toEqual([0, 3]);
    expect(s.topServices[0].id).toBe(1);
  });

  it("compara com o período anterior", () => {
    const s = buildSummary(
      [rec(1, "2026-12-06", "10:00", { pessoas_templo: 120 })],
      [rec(2, "2026-11-06", "10:00", { pessoas_templo: 100 })],
      metrics, { from: "2026-12-01", to: "2026-12-31" }, "month",
    );
    expect(s.totalKpi.previousAverage).toBe(100);
  });
});
