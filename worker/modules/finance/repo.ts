import type { CashLine, CoinLine, EnvelopeLine, FinanceCount, FinanceOptions, FinanceServiceRow, LinkedService, MethodLine } from "../../../shared/finance";
import { countTotals } from "../../../shared/finance";
import { bools } from "../../core/http";
import { queryRecords, getRecord } from "../attendance/repo";

export async function loadOptions(db: D1Database): Promise<FinanceOptions> {
  const [funds, denoms, methods] = await db.batch([
    db.prepare(`SELECT id, name, color, sort_order, active FROM fin_funds ORDER BY sort_order, id`),
    db.prepare(`SELECT id, value_cents, kind, active FROM fin_denominations ORDER BY value_cents`),
    db.prepare(`SELECT id, name, sort_order, active FROM fin_methods ORDER BY sort_order, id`),
  ]);
  const b = (rows: unknown[]) => (rows as Record<string, unknown>[]).map((r) => bools(r, ["active"]));
  return {
    funds: b(funds.results) as unknown as FinanceOptions["funds"],
    denominations: b(denoms.results) as unknown as FinanceOptions["denominations"],
    methods: b(methods.results) as unknown as FinanceOptions["methods"],
  };
}

type CountRow = Omit<FinanceCount, "cash" | "methods" | "envelopes" | "coins">;

/** Carrega contagens completas (com linhas) pelos ids dos cultos vinculados. */
export async function loadCountsByRecord(db: D1Database, recordIds: number[]): Promise<Map<number, FinanceCount>> {
  const out = new Map<number, FinanceCount>();
  if (!recordIds.length) return out;
  const ids = JSON.stringify(recordIds);
  const [counts, cash, methods, envelopes, coins] = await db.batch([
    db.prepare(
      `SELECT c.id, c.record_id, c.campus_id, c.counted_by, c.notes, c.created_by, u.name AS created_by_name, c.created_at, c.updated_at
         FROM fin_counts c LEFT JOIN users u ON u.id = c.created_by
        WHERE c.record_id IN (SELECT value FROM json_each(?1))`,
    ).bind(ids),
    db.prepare(
      `SELECT l.count_id, l.fund_id, l.value_cents, l.kind, l.quantity FROM fin_count_cash l
         JOIN fin_counts c ON c.id = l.count_id WHERE c.record_id IN (SELECT value FROM json_each(?1))`,
    ).bind(ids),
    db.prepare(
      `SELECT l.count_id, l.fund_id, l.method_id, l.quantity, l.amount_cents FROM fin_count_methods l
         JOIN fin_counts c ON c.id = l.count_id WHERE c.record_id IN (SELECT value FROM json_each(?1))`,
    ).bind(ids),
    db.prepare(
      `SELECT l.count_id, l.fund_id, l.quantity FROM fin_count_envelopes l
         JOIN fin_counts c ON c.id = l.count_id WHERE c.record_id IN (SELECT value FROM json_each(?1))`,
    ).bind(ids),
    db.prepare(
      `SELECT l.count_id, l.fund_id, l.amount_cents FROM fin_count_coins l
         JOIN fin_counts c ON c.id = l.count_id WHERE c.record_id IN (SELECT value FROM json_each(?1))`,
    ).bind(ids),
  ]);
  const byId = new Map<number, FinanceCount>();
  for (const r of counts.results as CountRow[]) {
    const full: FinanceCount = { ...r, cash: [], methods: [], envelopes: [], coins: [] };
    byId.set(r.id, full);
    out.set(r.record_id, full);
  }
  for (const l of cash.results as (CashLine & { count_id: number })[]) {
    const { count_id, ...line } = l;
    byId.get(count_id)?.cash.push(line);
  }
  for (const l of methods.results as (MethodLine & { count_id: number })[]) {
    const { count_id, ...line } = l;
    byId.get(count_id)?.methods.push(line);
  }
  for (const l of envelopes.results as (EnvelopeLine & { count_id: number })[]) {
    const { count_id, ...line } = l;
    byId.get(count_id)?.envelopes.push(line);
  }
  for (const l of coins.results as (CoinLine & { count_id: number })[]) {
    const { count_id, ...line } = l;
    byId.get(count_id)?.coins!.push(line);
  }
  return out;
}

/** Cultos do período (módulo de público) com a contagem financeira de cada um, se houver. */
export async function queryServices(
  db: D1Database,
  f: { campusId: number; from: string; to: string; serviceTypeId?: number | null },
): Promise<FinanceServiceRow[]> {
  const { items } = await queryRecords(db, f);
  const counts = await loadCountsByRecord(db, items.map((r) => r.id));
  return items.map((r) => {
    const c = counts.get(r.id);
    return {
      record_id: r.id,
      service_date: r.service_date,
      start_time: r.start_time,
      service_type_id: r.service_type_id,
      service_type_name: r.service_type_name,
      service_type_color: r.service_type_color,
      event_name: r.event_name,
      attendance_total: r.total,
      count_id: c?.id ?? null,
      counted_by: c?.counted_by ?? null,
      totals: c ? countTotals(c) : null,
    };
  });
}

export async function getLinkedService(db: D1Database, recordId: number): Promise<LinkedService | null> {
  const rec = await getRecord(db, recordId);
  if (!rec) return null;
  const campus = await db.prepare(`SELECT name FROM campuses WHERE id = ?`).bind(rec.campus_id).first<{ name: string }>();
  return {
    record_id: rec.id,
    campus_id: rec.campus_id,
    campus_name: campus?.name ?? "",
    service_date: rec.service_date,
    start_time: rec.start_time,
    service_type_name: rec.service_type_name,
    service_type_color: rec.service_type_color,
    event_name: rec.event_name,
    attendance_total: rec.total,
  };
}
