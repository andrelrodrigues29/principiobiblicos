import type { AttendanceRecord, Metric } from "../../../shared/types";
import type { SummaryRecord } from "../../../shared/summary";
import { recordTotal } from "../../../shared/summary";
import { weekdayOf } from "../../../shared/dates";
import { bools } from "../../core/http";

export async function listMetrics(db: D1Database, onlyActive = false): Promise<Metric[]> {
  const { results } = await db
    .prepare(
      `SELECT id, key, label, description, category, include_in_total, required, sort_order, active
         FROM att_metrics ${onlyActive ? "WHERE active = 1" : ""} ORDER BY sort_order, id`,
    )
    .all<Record<string, unknown>>();
  return results.map((r) => bools(r, ["include_in_total", "required", "active"]) as unknown as Metric);
}

export interface RecordFilter {
  campusId: number;
  from: string;
  to: string;
  serviceTypeId?: number | null;
}

const RECORD_SELECT = `
  SELECT r.id, r.campus_id, r.service_type_id, st.name AS service_type_name, st.color AS service_type_color,
         r.service_date, r.start_time, r.event_name, r.responsible_name, r.notes, r.updated_at,
         r.created_by, u.name AS created_by_name, r.created_at
    FROM att_records r
    JOIN att_service_types st ON st.id = r.service_type_id
    LEFT JOIN users u ON u.id = r.created_by`;

const FILTER_WHERE = `
   WHERE r.campus_id = ?1 AND r.service_date BETWEEN ?2 AND ?3
     AND (?4 IS NULL OR r.service_type_id = ?4)`;

type RecordRow = Omit<AttendanceRecord, "values" | "total" | "weekday"> & { created_by: number | null; created_at: string };

/** Busca os valores das métricas de vários registros de uma vez. */
async function loadValues(db: D1Database, ids: number[]): Promise<Map<number, Record<string, number>>> {
  const map = new Map<number, Record<string, number>>();
  if (!ids.length) return map;
  const { results } = await db
    .prepare(
      `SELECT v.record_id, m.key, v.value FROM att_record_values v
         JOIN att_metrics m ON m.id = v.metric_id
        WHERE v.record_id IN (SELECT value FROM json_each(?))`,
    )
    .bind(JSON.stringify(ids))
    .all<{ record_id: number; key: string; value: number }>();
  for (const r of results) {
    const obj = map.get(r.record_id) ?? {};
    obj[r.key] = r.value;
    map.set(r.record_id, obj);
  }
  return map;
}

function hydrate(rows: RecordRow[], values: Map<number, Record<string, number>>, metrics: Metric[]): (AttendanceRecord & { created_by: number | null; created_at: string })[] {
  return rows.map((r) => {
    const v = values.get(r.id) ?? {};
    return { ...r, weekday: weekdayOf(r.service_date), values: v, total: recordTotal(v, metrics) };
  });
}

export async function queryRecords(
  db: D1Database,
  f: RecordFilter,
  page?: { page: number; pageSize: number },
): Promise<{ items: ReturnType<typeof hydrate>; total: number }> {
  const params = [f.campusId, f.from, f.to, f.serviceTypeId ?? null];
  const limit = page ? ` LIMIT ${page.pageSize} OFFSET ${(page.page - 1) * page.pageSize}` : "";
  const [rows, count] = await db.batch([
    db.prepare(`${RECORD_SELECT} ${FILTER_WHERE} ORDER BY r.service_date DESC, r.start_time DESC${limit}`).bind(...params),
    db.prepare(`SELECT COUNT(*) AS n FROM att_records r ${FILTER_WHERE}`).bind(...params),
  ]);
  const list = rows.results as RecordRow[];
  const [values, metrics] = await Promise.all([loadValues(db, list.map((r) => r.id)), listMetrics(db)]);
  return { items: hydrate(list, values, metrics), total: (count.results[0] as { n: number }).n };
}

export async function getRecord(db: D1Database, id: number) {
  const row = await db.prepare(`${RECORD_SELECT} WHERE r.id = ?`).bind(id).first<RecordRow>();
  if (!row) return null;
  const [values, metrics] = await Promise.all([loadValues(db, [id]), listMetrics(db)]);
  return hydrate([row], values, metrics)[0];
}

export function toSummaryRecords(items: AttendanceRecord[]): SummaryRecord[] {
  return items.map((r) => ({
    id: r.id,
    service_date: r.service_date,
    start_time: r.start_time,
    service_type_id: r.service_type_id,
    service_type_name: r.service_type_name,
    service_type_color: r.service_type_color,
    event_name: r.event_name,
    values: r.values,
  }));
}
