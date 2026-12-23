import { Hono, type Context } from "hono";
import { z } from "zod";
import type { AppEnv } from "../../core/env";
import { getAccess } from "../../core/auth";
import { badRequest, conflict, forbidden, isUniqueViolation, notFound, parseId, parseJson } from "../../core/http";
import { audit } from "../../core/audit";
import { loadOptions } from "./repo";

/**
 * Configuração do financeiro (vale para todas as sedes): fundos, cédulas/moedas
 * e formas de pagamento. Alterar exige "Configurar financeiro" em todas as sedes.
 */
export const financeSettingsRoutes = new Hono<AppEnv>();

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida.");

function assertGlobalSettings(c: Context<AppEnv>) {
  if (getAccess(c).campusesWith("finance.settings") !== "all") {
    throw forbidden("A configuração do financeiro vale para todas as sedes; é preciso ter permissão de configuração em todas as sedes.");
  }
}

financeSettingsRoutes.get("/options", async (c) => {
  const access = getAccess(c);
  const can = access.campusesWith("finance.view");
  if (can !== "all" && can.length === 0) throw forbidden();
  return c.json(await loadOptions(c.env.DB));
});

async function usedIn(db: D1Database, sql: string, id: number) {
  const row = await db.prepare(sql).bind(id).first<{ n: number }>();
  return (row?.n ?? 0) > 0;
}

/* ---------------- Fundos ---------------- */

const fundSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome.").max(60),
  color: hexColor.default("#257de0"),
  sort_order: z.number().int().default(0),
  active: z.boolean().default(true),
});

financeSettingsRoutes.post("/funds", async (c) => {
  assertGlobalSettings(c);
  const b = await parseJson(c, fundSchema);
  try {
    const row = await c.env.DB.prepare(`INSERT INTO fin_funds (name, color, sort_order, active) VALUES (?, ?, ?, ?) RETURNING id`)
      .bind(b.name, b.color, b.sort_order, b.active ? 1 : 0).first<{ id: number }>();
    await audit(c, { module: "finance", action: "create", entity: "fund", entityId: row!.id, details: b });
    return c.json({ id: row!.id }, 201);
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict("Já existe um fundo com esse nome.");
    throw e;
  }
});

financeSettingsRoutes.put("/funds/:id", async (c) => {
  assertGlobalSettings(c);
  const id = parseId(c.req.param("id"));
  const b = await parseJson(c, fundSchema);
  try {
    const r = await c.env.DB.prepare(`UPDATE fin_funds SET name = ?, color = ?, sort_order = ?, active = ?, updated_at = datetime('now') WHERE id = ?`)
      .bind(b.name, b.color, b.sort_order, b.active ? 1 : 0, id).run();
    if (!r.meta.changes) throw notFound();
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict("Já existe um fundo com esse nome.");
    throw e;
  }
  await audit(c, { module: "finance", action: "update", entity: "fund", entityId: id, details: b });
  return c.json({ ok: true });
});

financeSettingsRoutes.delete("/funds/:id", async (c) => {
  assertGlobalSettings(c);
  const id = parseId(c.req.param("id"));
  const db = c.env.DB;
  const used =
    (await usedIn(db, `SELECT COUNT(*) AS n FROM fin_count_cash WHERE fund_id = ?`, id)) ||
    (await usedIn(db, `SELECT COUNT(*) AS n FROM fin_count_methods WHERE fund_id = ?`, id)) ||
    (await usedIn(db, `SELECT COUNT(*) AS n FROM fin_count_envelopes WHERE fund_id = ?`, id));
  if (used) throw conflict("Este fundo já tem valores lançados. Desative-o em vez de excluir.");
  const r = await db.prepare(`DELETE FROM fin_funds WHERE id = ?`).bind(id).run();
  if (!r.meta.changes) throw notFound();
  await audit(c, { module: "finance", action: "delete", entity: "fund", entityId: id });
  return c.json({ ok: true });
});

/* ---------------- Cédulas e moedas ---------------- */

const denomSchema = z.object({
  value_cents: z.number().int().positive("Informe o valor.").max(100_000_00),
  kind: z.enum(["cedula", "moeda"]),
  active: z.boolean().default(true),
});

financeSettingsRoutes.post("/denominations", async (c) => {
  assertGlobalSettings(c);
  const b = await parseJson(c, denomSchema);
  try {
    const row = await c.env.DB.prepare(`INSERT INTO fin_denominations (value_cents, kind, active) VALUES (?, ?, ?) RETURNING id`)
      .bind(b.value_cents, b.kind, b.active ? 1 : 0).first<{ id: number }>();
    await audit(c, { module: "finance", action: "create", entity: "denomination", entityId: row!.id, details: b });
    return c.json({ id: row!.id }, 201);
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict("Esse valor já está cadastrado.");
    throw e;
  }
});

financeSettingsRoutes.put("/denominations/:id", async (c) => {
  assertGlobalSettings(c);
  const id = parseId(c.req.param("id"));
  const b = await parseJson(c, denomSchema.pick({ kind: true, active: true }));
  const r = await c.env.DB.prepare(`UPDATE fin_denominations SET kind = ?, active = ? WHERE id = ?`).bind(b.kind, b.active ? 1 : 0, id).run();
  if (!r.meta.changes) throw notFound();
  await audit(c, { module: "finance", action: "update", entity: "denomination", entityId: id, details: b });
  return c.json({ ok: true });
});

financeSettingsRoutes.delete("/denominations/:id", async (c) => {
  assertGlobalSettings(c);
  const id = parseId(c.req.param("id"));
  // a contagem guarda o valor de face; excluir a cédula não altera o histórico
  const r = await c.env.DB.prepare(`DELETE FROM fin_denominations WHERE id = ?`).bind(id).run();
  if (!r.meta.changes) throw notFound();
  await audit(c, { module: "finance", action: "delete", entity: "denomination", entityId: id });
  return c.json({ ok: true });
});

/* ---------------- Formas de pagamento ---------------- */

const methodSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome.").max(40),
  sort_order: z.number().int().default(0),
  active: z.boolean().default(true),
});

financeSettingsRoutes.post("/methods", async (c) => {
  assertGlobalSettings(c);
  const b = await parseJson(c, methodSchema);
  if (/^dinheiro$/i.test(b.name)) throw badRequest("Dinheiro já é contado por cédulas e moedas.");
  try {
    const row = await c.env.DB.prepare(`INSERT INTO fin_methods (name, sort_order, active) VALUES (?, ?, ?) RETURNING id`)
      .bind(b.name, b.sort_order, b.active ? 1 : 0).first<{ id: number }>();
    await audit(c, { module: "finance", action: "create", entity: "method", entityId: row!.id, details: b });
    return c.json({ id: row!.id }, 201);
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict("Já existe uma forma de pagamento com esse nome.");
    throw e;
  }
});

financeSettingsRoutes.put("/methods/:id", async (c) => {
  assertGlobalSettings(c);
  const id = parseId(c.req.param("id"));
  const b = await parseJson(c, methodSchema);
  try {
    const r = await c.env.DB.prepare(`UPDATE fin_methods SET name = ?, sort_order = ?, active = ?, updated_at = datetime('now') WHERE id = ?`)
      .bind(b.name, b.sort_order, b.active ? 1 : 0, id).run();
    if (!r.meta.changes) throw notFound();
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict("Já existe uma forma de pagamento com esse nome.");
    throw e;
  }
  await audit(c, { module: "finance", action: "update", entity: "method", entityId: id, details: b });
  return c.json({ ok: true });
});

financeSettingsRoutes.delete("/methods/:id", async (c) => {
  assertGlobalSettings(c);
  const id = parseId(c.req.param("id"));
  const db = c.env.DB;
  if (await usedIn(db, `SELECT COUNT(*) AS n FROM fin_count_methods WHERE method_id = ?`, id)) {
    throw conflict("Esta forma de pagamento já tem valores lançados. Desative-a em vez de excluir.");
  }
  const r = await db.prepare(`DELETE FROM fin_methods WHERE id = ?`).bind(id).run();
  if (!r.meta.changes) throw notFound();
  await audit(c, { module: "finance", action: "delete", entity: "method", entityId: id });
  return c.json({ ok: true });
});
