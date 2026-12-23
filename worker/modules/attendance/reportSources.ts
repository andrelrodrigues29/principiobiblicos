import { listMetrics } from "./repo";
import { dim, measure, periodOfDaySql, type ReportSource, type ServerField } from "../reports/registry";

const safeKey = (k: string) => k.replace(/[^a-z0-9_]/gi, "_").toLowerCase();

/** Campos de culto (data, horário, tipo...) reaproveitados por outras fontes. */
export function serviceFields(): ServerField[] {
  return [
    dim("service_date", "Data do culto", "t.service_date", "date", { group: "Culto" }),
    dim("start_time", "Horário", "t.start_time", "time", { group: "Culto" }),
    dim("period_of_day", "Período do dia", periodOfDaySql("t.start_time"), "text", { group: "Culto", options: ["Manhã", "Tarde", "Noite"] }),
    dim("service_type", "Tipo de culto", "t.service_type", "text", { group: "Culto" }),
    dim("event_name", "Evento especial", "t.event_name", "text", { group: "Culto" }),
    dim("campus_name", "Sede", "t.campus_name", "text", { group: "Culto" }),
  ];
}

/** SELECT base de cultos (att_records) com nomes resolvidos. */
export const SERVICE_FROM = `
  SELECT r.id, r.campus_id, r.service_date, r.start_time, r.event_name, r.responsible_name, r.notes,
         st.name AS service_type, cp.name AS campus_name, u.name AS created_by_name, r.created_at,
         (SELECT COALESCE(SUM(v.value), 0) FROM att_record_values v JOIN att_metrics m ON m.id = v.metric_id
           WHERE v.record_id = r.id AND m.include_in_total = 1) AS attendance_total
    FROM att_records r
    JOIN att_service_types st ON st.id = r.service_type_id
    JOIN campuses cp ON cp.id = r.campus_id
    LEFT JOIN users u ON u.id = r.created_by`;

export const attendanceReportSources: ReportSource[] = [
  {
    id: "attendance.records",
    label: "Cultos — público",
    module: "attendance",
    moduleLabel: "Público dos cultos",
    description: "Uma linha por culto registrado, com cada contagem de pessoas e veículos.",
    permission: "attendance.view",
    campusScoped: true,
    dateField: "service_date",
    from: SERVICE_FROM,
    async fields(db) {
      const metrics = await listMetrics(db);
      return [
        ...serviceFields(),
        dim("responsible_name", "Responsável pela contagem", "t.responsible_name", "text", { group: "Registro" }),
        dim("notes", "Observações", "t.notes", "text", { group: "Registro" }),
        dim("created_by_name", "Lançado por", "t.created_by_name", "text", { group: "Registro" }),
        measure("attendance_total", "Público total", "t.attendance_total", "number", { group: "Público", description: "Soma das contagens marcadas como “soma no público total”" }),
        measure("services", "Cultos", "t.id", "number", { group: "Público", defaultAgg: "count", description: "Quantidade de cultos" }),
        ...metrics.map((m) =>
          measure(`m_${safeKey(m.key)}`, m.active ? m.label : `${m.label} (inativa)`,
            `(SELECT v.value FROM att_record_values v WHERE v.record_id = t.id AND v.metric_id = ${Number(m.id)})`,
            "number", { group: m.category === "veiculos" ? "Veículos" : "Público" }),
        ),
      ];
    },
  },
];
