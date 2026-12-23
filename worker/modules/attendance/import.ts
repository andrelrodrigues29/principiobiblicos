import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../../core/env";
import { assertCan, getUser } from "../../core/auth";
import { badRequest, parseJson } from "../../core/http";
import { audit } from "../../core/audit";
import { analyzeImport, type ImportContext, type ImportRecord } from "../../../shared/importer";
import type { Schedule, ServiceType } from "../../../shared/types";
import { listMetrics } from "./repo";

export const importRoutes = new Hono<AppEnv>();

const CHUNK = 400; // registros por instrução SQL (dados vão como JSON num único parâmetro)
const MAX_LIST = 300; // itens de erro/aviso devolvidos na prévia
const PALETTE = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];

const bodySchema = z.object({
  campus_id: z.number().int().positive(),
  csv: z.string().min(1, "Arquivo vazio.").max(5_000_000, "Arquivo muito grande (máx. 5 MB)."),
  /** skip = mantém o que já existe no sistema; replace = substitui pelo arquivo */
  mode: z.enum(["skip", "replace"]).default("skip"),
  dryRun: z.boolean().default(true),
});

async function loadContext(db: D1Database, campusId: number): Promise<ImportContext> {
  const [types, schedules] = await db.batch([
    db.prepare(`SELECT id, name, active FROM att_service_types WHERE campus_id = ?`).bind(campusId),
    db.prepare(`SELECT service_type_id, weekday, start_time, active FROM att_schedules WHERE campus_id = ? AND active = 1`).bind(campusId),
  ]);
  return {
    metrics: await listMetrics(db),
    serviceTypes: types.results as Pick<ServiceType, "id" | "name" | "active">[],
    schedules: schedules.results as Pick<Schedule, "service_type_id" | "weekday" | "start_time" | "active">[],
  };
}

const chunks = <T>(arr: T[], size: number) => Array.from({ length: Math.ceil(arr.length / size) }, (_, i) => arr.slice(i * size, (i + 1) * size));

importRoutes.post("/import", async (c) => {
  const body = await parseJson(c, bodySchema);
  assertCan(c, "attendance.import", body.campus_id);
  const db = c.env.DB;
  const ctx = await loadContext(db, body.campus_id);
  const analysis = analyzeImport(body.csv, ctx);

  // registros que já existem no sistema (mesma sede, data e horário)
  let existing = new Set<string>();
  if (analysis.records.length) {
    const dates = analysis.records.map((r) => r.service_date);
    const { results } = await db
      .prepare(
        `SELECT service_date || '|' || start_time AS slot FROM att_records
          WHERE campus_id = ? AND service_date BETWEEN ? AND ?`,
      )
      .bind(body.campus_id, dates[0], dates[dates.length - 1])
      .all<{ slot: string }>();
    existing = new Set(results.map((r) => r.slot));
  }
  const isExisting = (r: ImportRecord) => existing.has(`${r.service_date}|${r.start_time}`);
  const existingCount = analysis.records.filter(isExisting).length;
  const toWrite = body.mode === "replace" ? analysis.records : analysis.records.filter((r) => !isExisting(r));

  const preview = {
    format: analysis.format,
    totalRows: analysis.totalRows,
    validRecords: analysis.records.length,
    newRecords: analysis.records.length - existingCount,
    existingRecords: existingCount,
    toWrite: toWrite.length,
    columns: analysis.columns,
    missingRequired: analysis.missingRequired,
    errors: analysis.errors.slice(0, MAX_LIST),
    errorCount: analysis.errors.length,
    warnings: analysis.warnings.slice(0, MAX_LIST),
    warningCount: analysis.warnings.length,
    duplicates: analysis.duplicates.slice(0, MAX_LIST),
    newServiceTypes: analysis.newServiceTypes,
    inferredService: analysis.inferredService,
    typeCounts: analysis.typeCounts,
    period: analysis.records.length
      ? { from: analysis.records[0].service_date, to: analysis.records[analysis.records.length - 1].service_date }
      : null,
    sample: analysis.records.slice(-15).reverse().map((r) => ({ ...r, exists: isExisting(r) })),
  };

  if (body.dryRun) return c.json({ ...preview, imported: false });
  if (analysis.missingRequired.length) throw badRequest(`Faltam colunas obrigatórias: ${analysis.missingRequired.join(", ")}.`);
  if (!toWrite.length) throw badRequest("Não há registros novos para importar.");

  const campusId = body.campus_id;
  const userId = getUser(c).id;

  // 1) cria os tipos de culto que ainda não existem, cada um com uma cor da paleta ainda não usada na sede
  if (analysis.newServiceTypes.length) {
    const { results: used } = await db
      .prepare(`SELECT lower(color) AS color FROM att_service_types WHERE campus_id = ?`)
      .bind(campusId)
      .all<{ color: string }>();
    const free = PALETTE.filter((col) => !used.some((u) => u.color === col));
    await db.batch(
      analysis.newServiceTypes.map((name, i) =>
        db
          .prepare(`INSERT OR IGNORE INTO att_service_types (campus_id, name, color, sort_order) VALUES (?, ?, ?, ?)`)
          .bind(campusId, name, free[i] ?? PALETTE[(used.length + i) % PALETTE.length], 100 + i),
      ),
    );
  }
  const { results: types } = await db
    .prepare(`SELECT id, name FROM att_service_types WHERE campus_id = ?`)
    .bind(campusId)
    .all<{ id: number; name: string }>();
  const typeId = new Map(types.map((t) => [t.name, t.id]));
  const metricId = new Map(ctx.metrics.map((m) => [m.key, m.id]));

  // 2) grava registros e valores numa única transação (batch), em blocos
  const onConflict =
    body.mode === "replace"
      ? `DO UPDATE SET service_type_id = excluded.service_type_id, event_name = excluded.event_name,
           responsible_name = excluded.responsible_name, notes = excluded.notes,
           updated_by = excluded.updated_by, updated_at = datetime('now')`
      : `DO NOTHING`;
  const stmts: D1PreparedStatement[] = [];
  for (const part of chunks(toWrite, CHUNK)) {
    const recs = part.map((r) => ({
      d: r.service_date,
      t: r.start_time,
      st: typeId.get(r.service_type_name),
      e: r.event_name,
      r: r.responsible_name,
      n: r.notes,
    }));
    const vals = part.flatMap((r) =>
      Object.entries(r.values).map(([k, v]) => ({ d: r.service_date, t: r.start_time, m: metricId.get(k), v })),
    );
    stmts.push(
      db
        .prepare(
          `INSERT INTO att_records (campus_id, service_type_id, service_date, start_time, event_name, responsible_name, notes, created_by, updated_by)
           SELECT ?1, json_extract(value, '$.st'), json_extract(value, '$.d'), json_extract(value, '$.t'),
                  json_extract(value, '$.e'), json_extract(value, '$.r'), json_extract(value, '$.n'), ?2, ?2
             FROM json_each(?3) WHERE true
           ON CONFLICT (campus_id, service_date, start_time) ${onConflict}`,
        )
        .bind(campusId, userId, JSON.stringify(recs)),
      db
        .prepare(
          `DELETE FROM att_record_values WHERE record_id IN (
             SELECT r.id FROM att_records r JOIN json_each(?2) j
               ON r.campus_id = ?1 AND r.service_date = json_extract(j.value, '$.d') AND r.start_time = json_extract(j.value, '$.t'))`,
        )
        .bind(campusId, JSON.stringify(recs)),
      db
        .prepare(
          `INSERT INTO att_record_values (record_id, metric_id, value)
           SELECT r.id, json_extract(j.value, '$.m'), json_extract(j.value, '$.v')
             FROM json_each(?2) j
             JOIN att_records r ON r.campus_id = ?1 AND r.service_date = json_extract(j.value, '$.d')
                               AND r.start_time = json_extract(j.value, '$.t')`,
        )
        .bind(campusId, JSON.stringify(vals)),
    );
  }
  await db.batch(stmts);

  await audit(c, {
    module: "attendance",
    action: "import",
    entity: "record",
    campusId,
    details: {
      mode: body.mode,
      format: analysis.format,
      totalRows: analysis.totalRows,
      written: toWrite.length,
      replaced: body.mode === "replace" ? existingCount : 0,
      skipped: body.mode === "skip" ? existingCount : 0,
      discarded: analysis.errors.length,
      newServiceTypes: analysis.newServiceTypes,
      period: preview.period,
    },
  });
  return c.json({ ...preview, imported: true, written: toWrite.length });
});
