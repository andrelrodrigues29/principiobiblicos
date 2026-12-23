import { api } from "@/core/api";
import { useAsync } from "@/core/hooks";
import type { ReportDefinition, SourceMeta } from "@shared/reports";

export function useSources() {
  return useAsync(() => api.get<{ sources: SourceMeta[] }>("/reports/sources"), []);
}

export function blankDefinition(source: SourceMeta): ReportDefinition {
  const date = source.dateField;
  const firstMeasure = source.fields.find((f) => f.role === "measure");
  const firstDim = source.fields.find((f) => f.role === "dimension" && f.key !== date);
  const columns: ReportDefinition["columns"] = [];
  if (date) columns.push({ id: "c1", kind: "field", field: date, bucket: "month" });
  else if (firstDim) columns.push({ id: "c1", kind: "field", field: firstDim.key });
  if (firstMeasure) columns.push({ id: "c2", kind: "field", field: firstMeasure.key });
  return {
    source: source.id,
    mode: "grouped",
    period: { preset: date ? "last_12_months" : "all" },
    campusIds: null,
    columns,
    filters: [],
    sort: [],
    limit: null,
    totals: true,
    view: { type: date ? "bar" : "table", x: "c1", series: null, measures: [], showTable: true },
  };
}
