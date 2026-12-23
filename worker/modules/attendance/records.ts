import { Hono, type Context } from "hono";
import { z } from "zod";
import type { AppEnv } from "../../core/env";
import { assertCan, campusFromQuery, getAccess, getUser } from "../../core/auth";
import { badRequest, conflict, forbidden, isForeignKeyViolation, isUniqueViolation, notFound, parseId, parseJson } from "../../core/http";
import { audit } from "../../core/audit";
import { isValidIsoDate, todayIso, addDays, formatDateBR, WEEKDAYS } from "../../../shared/dates";
import { buildSummary, type Grouping } from "../../../shared/summary";
import { getRecord, listMetrics, queryRecords, toSummaryRecords } from "./repo";
import { sendServiceReport } from "../notifications/service";

export const recordRoutes = new Hono<AppEnv>();

/** Janela em que quem lançou pode corrigir o próprio registro sem ter "editar". */
const OWN_EDIT_HOURS = 24;

const isoDate = z.string().refine(isValidIsoDate, "Data inválida.");

const recordSchema = z.object({
  campus_id: z.number().int().positive(),
  service_type_id: z.number().int().positive({ error: "Selecione o culto." }),
  service_date: isoDate,
  start_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horário inválido (use HH:MM)."),
  event_name: z.string().trim().max(120).nullish(),
  responsible_name: z.string().trim().max(120).nullish(),
  notes: z.string().trim().max(1000).nullish(),
  values: z.record(z.string(), z.number().int("Use números inteiros.").min(0, "Valores não podem ser negativos.").max(100000).nullable()),
});

function readFilter(c: Context<AppEnv>, perm: string) {
  const campusId = campusFromQuery(c, perm);
  const to = c.req.query("to") || todayIso();
  const from = c.req.query("from") || addDays(to, -90);
  if (!isValidIsoDate(from) || !isValidIsoDate(to)) throw badRequest("Período inválido.");
  if (from > to) throw badRequest("A data inicial deve ser anterior à final.");
  const st = c.req.query("service_type_id");
  return { campusId, from, to, serviceTypeId: st ? Number(st) : null };
}

recordRoutes.get("/records", async (c) => {
  const f = readFilter(c, "attendance.view");
  const page = Math.max(1, Number(c.req.query("page")) || 1);
  const pageSize = Math.min(200, Math.max(5, Number(c.req.query("pageSize")) || 25));
  const { items, total } = await queryRecords(c.env.DB, f, { page, pageSize });
  return c.json({ items, total, page, pageSize });
});

recordRoutes.get("/records/export.csv", async (c) => {
  const f = readFilter(c, "attendance.export");
  const [{ items }, metrics] = await Promise.all([queryRecords(c.env.DB, f), listMetrics(c.env.DB)]);
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = ["Data", "Dia", "Horário", "Culto", "Evento", "Responsável", ...metrics.map((m) => m.label), "Público total", "Observações"];
  const lines = [header.map(esc).join(";")];
  for (const r of [...items].reverse()) {
    lines.push(
      [
        formatDateBR(r.service_date),
        WEEKDAYS[r.weekday],
        r.start_time,
        r.service_type_name,
        r.event_name,
        r.responsible_name,
        ...metrics.map((m) => r.values[m.key] ?? ""),
        r.total,
        r.notes,
      ]
        .map(esc)
        .join(";"),
    );
  }
  await audit(c, { module: "attendance", action: "export", campusId: f.campusId, details: f });
  // BOM para o Excel reconhecer acentuação
  return new Response("﻿" + lines.join("\r\n"), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="publico-cultos_${f.from}_a_${f.to}.csv"`,
    },
  });
});

recordRoutes.get("/summary", async (c) => {
  const f = readFilter(c, "attendance.view");
  const grouping = (["day", "week", "month"].includes(c.req.query("group") ?? "") ? c.req.query("group") : "week") as Grouping;
  // Período anterior de mesma duração, para comparação
  const days = Math.round((Date.parse(f.to) - Date.parse(f.from)) / 86_400_000) + 1;
  const prevTo = addDays(f.from, -1);
  const prevFrom = addDays(prevTo, -(days - 1));
  const [cur, prev, metrics] = await Promise.all([
    queryRecords(c.env.DB, f),
    queryRecords(c.env.DB, { ...f, from: prevFrom, to: prevTo }),
    listMetrics(c.env.DB),
  ]);
  return c.json(
    buildSummary(toSummaryRecords(cur.items), toSummaryRecords(prev.items), metrics, { from: f.from, to: f.to }, grouping),
  );
});

recordRoutes.get("/records/:id", async (c) => {
  const rec = await getRecord(c.env.DB, parseId(c.req.param("id")));
  if (!rec) throw notFound();
  assertCan(c, "attendance.view", rec.campus_id);
  return c.json(rec);
});

async function validateRecord(db: D1Database, body: z.infer<typeof recordSchema>) {
  const type = await db
    .prepare(`SELECT campus_id FROM att_service_types WHERE id = ?`)
    .bind(body.service_type_id)
    .first<{ campus_id: number }>();
  if (!type || type.campus_id !== body.campus_id) throw badRequest("Culto inválido para esta sede.");
  const metrics = await listMetrics(db);
  const byKey = new Map(metrics.map((m) => [m.key, m]));
  for (const key of Object.keys(body.values)) {
    if (!byKey.has(key)) throw badRequest(`Métrica desconhecida: ${key}`);
  }
  for (const m of metrics) {
    if (m.active && m.required && (body.values[m.key] === undefined || body.values[m.key] === null)) {
      throw badRequest(`Preencha o campo "${m.label}".`);
    }
  }
  return byKey;
}

function valueStatements(
  db: D1Database,
  recordId: number,
  values: Record<string, number | null>,
  byKey: Map<string, { id: number }>,
): D1PreparedStatement[] {
  return [
    db.prepare(`DELETE FROM att_record_values WHERE record_id = ?`).bind(recordId),
    ...Object.entries(values)
      .filter(([, v]) => v !== null && v !== undefined)
      .map(([k, v]) =>
        db.prepare(`INSERT INTO att_record_values (record_id, metric_id, value) VALUES (?, ?, ?)`).bind(recordId, byKey.get(k)!.id, v),
      ),
  ];
}

const duplicateMsg = "Já existe um registro desta sede para essa data e horário. Abra o registro existente para editá-lo.";

recordRoutes.post("/records", async (c) => {
  const body = await parseJson(c, recordSchema);
  assertCan(c, "attendance.create", body.campus_id);
  const db = c.env.DB;
  const byKey = await validateRecord(db, body);
  const user = getUser(c);
  let id: number;
  try {
    const row = await db
      .prepare(
        `INSERT INTO att_records (campus_id, service_type_id, service_date, start_time, event_name, responsible_name, notes, created_by, updated_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      )
      .bind(
        body.campus_id,
        body.service_type_id,
        body.service_date,
        body.start_time,
        body.event_name || null,
        body.responsible_name || user.name,
        body.notes || null,
        user.id,
        user.id,
      )
      .first<{ id: number }>();
    id = row!.id;
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict(duplicateMsg);
    throw e;
  }
  await db.batch(valueStatements(db, id, body.values, byKey));
  await audit(c, { module: "attendance", action: "create", entity: "record", entityId: id, campusId: body.campus_id, details: body });
  return c.json(await getRecord(db, id), 201);
});

/** Quem tem "editar" altera qualquer registro; quem lançou pode corrigir o próprio por 24h. */
function assertCanModify(c: Context<AppEnv>, rec: { campus_id: number; created_by: number | null; created_at: string }) {
  const access = getAccess(c);
  if (access.can("attendance.edit", rec.campus_id)) return;
  const own =
    rec.created_by === getUser(c).id &&
    access.can("attendance.create", rec.campus_id) &&
    Date.now() - Date.parse(rec.created_at.replace(" ", "T") + "Z") < OWN_EDIT_HOURS * 3_600_000;
  if (!own) throw forbidden(`Você só pode corrigir os seus próprios lançamentos em até ${OWN_EDIT_HOURS}h.`);
}

recordRoutes.put("/records/:id", async (c) => {
  const id = parseId(c.req.param("id"));
  const db = c.env.DB;
  const existing = await getRecord(db, id);
  if (!existing) throw notFound();
  assertCanModify(c, existing);
  const body = await parseJson(c, recordSchema);
  if (body.campus_id !== existing.campus_id) throw badRequest("Não é possível mover o registro para outra sede.");
  const byKey = await validateRecord(db, body);
  try {
    await db.batch([
      db
        .prepare(
          `UPDATE att_records SET service_type_id = ?, service_date = ?, start_time = ?, event_name = ?,
                  responsible_name = ?, notes = ?, updated_by = ?, updated_at = datetime('now') WHERE id = ?`,
        )
        .bind(
          body.service_type_id,
          body.service_date,
          body.start_time,
          body.event_name || null,
          body.responsible_name || null,
          body.notes || null,
          getUser(c).id,
          id,
        ),
      ...valueStatements(db, id, body.values, byKey),
    ]);
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict(duplicateMsg);
    throw e;
  }
  await audit(c, {
    module: "attendance",
    action: "update",
    entity: "record",
    entityId: id,
    campusId: existing.campus_id,
    details: { before: { ...existing, values: existing.values }, after: body },
  });
  // se o culto já tem contagem de ofertas, o relatório por e-mail é reenviado como corrigido
  await sendServiceReport(c, id, true).catch(() => 0);
  return c.json(await getRecord(db, id));
});

recordRoutes.delete("/records/:id", async (c) => {
  const id = parseId(c.req.param("id"));
  const existing = await getRecord(c.env.DB, id);
  if (!existing) throw notFound();
  assertCan(c, "attendance.delete", existing.campus_id);
  try {
    await c.env.DB.prepare(`DELETE FROM att_records WHERE id = ?`).bind(id).run();
  } catch (e) {
    // outro módulo (ex.: contagem de ofertas) está vinculado a este culto
    if (isForeignKeyViolation(e)) throw conflict("Este culto tem uma contagem de dízimos e ofertas vinculada. Exclua a contagem no Financeiro antes.");
    throw e;
  }
  await audit(c, { module: "attendance", action: "delete", entity: "record", entityId: id, campusId: existing.campus_id, details: existing });
  return c.json({ ok: true });
});
