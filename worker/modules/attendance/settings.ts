import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../../core/env";
import { assertCan, campusFromQuery, getAccess } from "../../core/auth";
import { badRequest, bools, conflict, forbidden, isUniqueViolation, notFound, parseId, parseJson } from "../../core/http";
import { audit } from "../../core/audit";
import { listMetrics } from "./repo";

export const settingsRoutes = new Hono<AppEnv>();

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida.");
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horário inválido (use HH:MM).");

async function campusOfRow(db: D1Database, table: string, id: number): Promise<number> {
  const row = await db.prepare(`SELECT campus_id FROM ${table} WHERE id = ?`).bind(id).first<{ campus_id: number }>();
  if (!row) throw notFound();
  return row.campus_id;
}

/* ---------------- Opções do formulário de lançamento ---------------- */

settingsRoutes.get("/options", async (c) => {
  const campusId = campusFromQuery(c, "attendance.view");
  const db = c.env.DB;
  const [types, schedules] = await db.batch([
    db.prepare(
      `SELECT id, campus_id, name, description, color, sort_order, active FROM att_service_types
        WHERE campus_id = ? ORDER BY active DESC, sort_order, name`,
    ).bind(campusId),
    db.prepare(
      `SELECT id, campus_id, service_type_id, weekday, start_time, active FROM att_schedules
        WHERE campus_id = ? ORDER BY weekday, start_time`,
    ).bind(campusId),
  ]);
  return c.json({
    serviceTypes: (types.results as Record<string, unknown>[]).map((r) => bools(r, ["active"])),
    schedules: (schedules.results as Record<string, unknown>[]).map((r) => bools(r, ["active"])),
    metrics: await listMetrics(db),
  });
});

/* ---------------- Tipos de culto ---------------- */

const serviceTypeSchema = z.object({
  campus_id: z.number().int().positive(),
  name: z.string().trim().min(2, "Informe o nome do culto.").max(80),
  description: z.string().trim().max(300).nullish(),
  color: hexColor.default("#2563eb"),
  sort_order: z.number().int().default(0),
  active: z.boolean().default(true),
});

settingsRoutes.post("/service-types", async (c) => {
  const body = await parseJson(c, serviceTypeSchema);
  assertCan(c, "attendance.settings", body.campus_id);
  try {
    const row = await c.env.DB.prepare(
      `INSERT INTO att_service_types (campus_id, name, description, color, sort_order, active)
       VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
    )
      .bind(body.campus_id, body.name, body.description ?? null, body.color, body.sort_order, body.active ? 1 : 0)
      .first<{ id: number }>();
    await audit(c, { module: "attendance", action: "create", entity: "service_type", entityId: row!.id, campusId: body.campus_id, details: body });
    return c.json({ id: row!.id }, 201);
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict("Já existe um culto com esse nome nesta sede.");
    throw e;
  }
});

settingsRoutes.put("/service-types/:id", async (c) => {
  const id = parseId(c.req.param("id"));
  const body = await parseJson(c, serviceTypeSchema.omit({ campus_id: true }));
  const campusId = await campusOfRow(c.env.DB, "att_service_types", id);
  assertCan(c, "attendance.settings", campusId);
  try {
    await c.env.DB.prepare(
      `UPDATE att_service_types SET name = ?, description = ?, color = ?, sort_order = ?, active = ?,
              updated_at = datetime('now') WHERE id = ?`,
    )
      .bind(body.name, body.description ?? null, body.color, body.sort_order, body.active ? 1 : 0, id)
      .run();
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict("Já existe um culto com esse nome nesta sede.");
    throw e;
  }
  await audit(c, { module: "attendance", action: "update", entity: "service_type", entityId: id, campusId, details: body });
  return c.json({ ok: true });
});

settingsRoutes.delete("/service-types/:id", async (c) => {
  const id = parseId(c.req.param("id"));
  const campusId = await campusOfRow(c.env.DB, "att_service_types", id);
  assertCan(c, "attendance.settings", campusId);
  const used = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM att_records WHERE service_type_id = ?`)
    .bind(id)
    .first<{ n: number }>();
  if ((used?.n ?? 0) > 0) {
    throw badRequest(`Este culto possui ${used!.n} registro(s). Desative-o em vez de excluir, para preservar o histórico.`);
  }
  await c.env.DB.prepare(`DELETE FROM att_service_types WHERE id = ?`).bind(id).run();
  await audit(c, { module: "attendance", action: "delete", entity: "service_type", entityId: id, campusId });
  return c.json({ ok: true });
});

/* ---------------- Agenda semanal ---------------- */

const scheduleSchema = z.object({
  campus_id: z.number().int().positive(),
  service_type_id: z.number().int().positive(),
  weekday: z.number().int().min(0).max(6),
  start_time: time,
  active: z.boolean().default(true),
});

async function assertTypeInCampus(db: D1Database, typeId: number, campusId: number) {
  const t = await db.prepare(`SELECT campus_id FROM att_service_types WHERE id = ?`).bind(typeId).first<{ campus_id: number }>();
  if (!t || t.campus_id !== campusId) throw badRequest("Tipo de culto inválido para esta sede.");
}

settingsRoutes.post("/schedules", async (c) => {
  const body = await parseJson(c, scheduleSchema);
  assertCan(c, "attendance.settings", body.campus_id);
  await assertTypeInCampus(c.env.DB, body.service_type_id, body.campus_id);
  try {
    const row = await c.env.DB.prepare(
      `INSERT INTO att_schedules (campus_id, service_type_id, weekday, start_time, active) VALUES (?, ?, ?, ?, ?) RETURNING id`,
    )
      .bind(body.campus_id, body.service_type_id, body.weekday, body.start_time, body.active ? 1 : 0)
      .first<{ id: number }>();
    await audit(c, { module: "attendance", action: "create", entity: "schedule", entityId: row!.id, campusId: body.campus_id, details: body });
    return c.json({ id: row!.id }, 201);
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict("Já existe um culto agendado neste dia e horário.");
    throw e;
  }
});

settingsRoutes.put("/schedules/:id", async (c) => {
  const id = parseId(c.req.param("id"));
  const body = await parseJson(c, scheduleSchema.omit({ campus_id: true }));
  const campusId = await campusOfRow(c.env.DB, "att_schedules", id);
  assertCan(c, "attendance.settings", campusId);
  await assertTypeInCampus(c.env.DB, body.service_type_id, campusId);
  try {
    await c.env.DB.prepare(
      `UPDATE att_schedules SET service_type_id = ?, weekday = ?, start_time = ?, active = ?, updated_at = datetime('now')
        WHERE id = ?`,
    )
      .bind(body.service_type_id, body.weekday, body.start_time, body.active ? 1 : 0, id)
      .run();
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict("Já existe um culto agendado neste dia e horário.");
    throw e;
  }
  await audit(c, { module: "attendance", action: "update", entity: "schedule", entityId: id, campusId, details: body });
  return c.json({ ok: true });
});

settingsRoutes.delete("/schedules/:id", async (c) => {
  const id = parseId(c.req.param("id"));
  const campusId = await campusOfRow(c.env.DB, "att_schedules", id);
  assertCan(c, "attendance.settings", campusId);
  await c.env.DB.prepare(`DELETE FROM att_schedules WHERE id = ?`).bind(id).run();
  await audit(c, { module: "attendance", action: "delete", entity: "schedule", entityId: id, campusId });
  return c.json({ ok: true });
});

/* ---------------- Métricas (valem para todas as sedes) ---------------- */

const metricSchema = z.object({
  label: z.string().trim().min(2, "Informe o nome da métrica.").max(80),
  description: z.string().trim().max(300).nullish(),
  category: z.enum(["pessoas", "veiculos", "outros"]).default("pessoas"),
  include_in_total: z.boolean().default(false),
  required: z.boolean().default(false),
  sort_order: z.number().int().default(0),
  active: z.boolean().default(true),
});

function assertGlobalSettings(c: Parameters<typeof getAccess>[0]) {
  if (getAccess(c).campusesWith("attendance.settings") !== "all") {
    throw forbidden("As métricas valem para todas as sedes; é preciso ter permissão de configuração em todas as sedes.");
  }
}

export function slugify(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40) || "metrica";
}

settingsRoutes.get("/metrics", async (c) => {
  return c.json(await listMetrics(c.env.DB));
});

settingsRoutes.post("/metrics", async (c) => {
  assertGlobalSettings(c);
  const body = await parseJson(c, metricSchema);
  const db = c.env.DB;
  let key = slugify(body.label);
  const { results } = await db.prepare(`SELECT key FROM att_metrics WHERE key = ? OR key LIKE ?`).bind(key, `${key}_%`).all<{ key: string }>();
  const taken = new Set(results.map((r) => r.key));
  for (let i = 2; taken.has(key); i++) key = `${slugify(body.label)}_${i}`;
  const row = await db
    .prepare(
      `INSERT INTO att_metrics (key, label, description, category, include_in_total, required, sort_order, active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    )
    .bind(key, body.label, body.description ?? null, body.category, +body.include_in_total, +body.required, body.sort_order, +body.active)
    .first<{ id: number }>();
  await audit(c, { module: "attendance", action: "create", entity: "metric", entityId: row!.id, details: body });
  return c.json({ id: row!.id, key }, 201);
});

settingsRoutes.put("/metrics/:id", async (c) => {
  assertGlobalSettings(c);
  const id = parseId(c.req.param("id"));
  const body = await parseJson(c, metricSchema);
  const res = await c.env.DB.prepare(
    `UPDATE att_metrics SET label = ?, description = ?, category = ?, include_in_total = ?, required = ?,
            sort_order = ?, active = ?, updated_at = datetime('now') WHERE id = ?`,
  )
    .bind(body.label, body.description ?? null, body.category, +body.include_in_total, +body.required, body.sort_order, +body.active, id)
    .run();
  if (!res.meta.changes) throw notFound();
  await audit(c, { module: "attendance", action: "update", entity: "metric", entityId: id, details: body });
  return c.json({ ok: true });
});

settingsRoutes.delete("/metrics/:id", async (c) => {
  assertGlobalSettings(c);
  const id = parseId(c.req.param("id"));
  const used = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM att_record_values WHERE metric_id = ?`)
    .bind(id)
    .first<{ n: number }>();
  if ((used?.n ?? 0) > 0) {
    throw badRequest(`Esta métrica tem ${used!.n} valor(es) registrados. Desative-a para preservar o histórico.`);
  }
  await c.env.DB.prepare(`DELETE FROM att_metrics WHERE id = ?`).bind(id).run();
  await audit(c, { module: "attendance", action: "delete", entity: "metric", entityId: id });
  return c.json({ ok: true });
});
