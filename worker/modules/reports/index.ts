import { Hono, type Context } from "hono";
import { z } from "zod";
import type { AppEnv } from "../../core/env";
import type { ServerModule } from "../../core/module";
import { assertCan, getAccess, getUser, requireAuth } from "../../core/auth";
import { badRequest, forbidden, notFound, parseId, parseJson } from "../../core/http";
import { audit } from "../../core/audit";
import { definitionSchema, periodSchema, type ReportDefinition, type SavedReport } from "../../../shared/reports";
import { allReportSources, getReportSource, sourceMeta, type ReportSource } from "./registry";
import { distinctValues, runReport } from "./engine";

const routes = new Hono<AppEnv>();
routes.use("*", requireAuth);

/** A fonte existe e o usuário enxerga dados dela em alguma sede? */
function canUseSource(c: Context<AppEnv>, s: ReportSource): boolean {
  const allowed = getAccess(c).campusesWith(s.permission);
  return allowed === "all" || (s.campusScoped && allowed.length > 0);
}

function sourceOr404(c: Context<AppEnv>, id: string): ReportSource {
  const s = getReportSource(id);
  if (!s) throw notFound("Fonte de dados não encontrada. O módulo dela pode ter sido removido.");
  if (!canUseSource(c, s)) throw forbidden("Você não tem acesso aos dados desta fonte.");
  return s;
}

const canView = (c: Context<AppEnv>) => getAccess(c).can("reports.view") || getAccess(c).can("reports.create");
const canManage = (c: Context<AppEnv>) => getAccess(c).can("reports.manage");

// --- fontes de dados ------------------------------------------------------------

routes.get("/sources", async (c) => {
  if (!canView(c)) throw forbidden();
  const db = c.env.DB;
  const visible = allReportSources().filter((s) => canUseSource(c, s));
  const metas = await Promise.all(visible.map(async (s) => sourceMeta(s, await s.fields(db))));
  return c.json({ sources: metas });
});

routes.get("/sources/:id/values/:field", async (c) => {
  if (!canView(c)) throw forbidden();
  const s = sourceOr404(c, c.req.param("id"));
  const field = (await s.fields(c.env.DB)).find((f) => f.key === c.req.param("field"));
  if (!field) throw notFound("Campo não encontrado.");
  return c.json({ values: await distinctValues(c.env.DB, getAccess(c), s, field) });
});

// --- execução ----------------------------------------------------------------------

/** Executa uma definição avulsa (pré-visualização do construtor). */
routes.post("/run", async (c) => {
  assertCan(c, "reports.create");
  const def = await parseJson(c, definitionSchema);
  const source = sourceOr404(c, def.source);
  return c.json(await runReport({ db: c.env.DB, access: getAccess(c), source, def }));
});

const overridesSchema = z.object({
  period: periodSchema.nullish(),
  campusIds: z.array(z.number().int().positive()).max(200).nullish(),
});

/** Executa um relatório salvo, opcionalmente trocando período e sedes. */
routes.post("/saved/:id/run", async (c) => {
  if (!canView(c)) throw forbidden();
  const report = await loadReport(c, parseId(c.req.param("id")));
  const o = await parseJson(c, overridesSchema);
  const def: ReportDefinition = {
    ...report.definition,
    period: o.period ?? report.definition.period,
    campusIds: o.campusIds !== undefined ? o.campusIds : report.definition.campusIds,
  };
  const source = sourceOr404(c, def.source);
  return c.json(await runReport({ db: c.env.DB, access: getAccess(c), source, def }));
});

/** Registra uma exportação na auditoria (o arquivo é gerado no navegador). */
routes.post("/saved/:id/exported", async (c) => {
  assertCan(c, "reports.export");
  const report = await loadReport(c, parseId(c.req.param("id")));
  const body = await parseJson(c, z.object({ format: z.enum(["pdf", "xlsx", "csv"]) }));
  await audit(c, { module: "reports", action: "export", entity: "report", entityId: report.id, details: { name: report.name, format: body.format } });
  return c.json({ ok: true });
});
routes.post("/exported", async (c) => {
  assertCan(c, "reports.export");
  const body = await parseJson(c, z.object({ format: z.enum(["pdf", "xlsx", "csv"]), source: z.string().max(80) }));
  await audit(c, { module: "reports", action: "export", entity: "report", details: { source: body.source, format: body.format, unsaved: true } });
  return c.json({ ok: true });
});

// --- relatórios salvos ---------------------------------------------------------------

interface Row {
  id: number; name: string; description: string | null; source: string; definition: string;
  visibility: "private" | "shared"; is_template: number; created_by: number | null; created_by_name: string | null; updated_at: string;
}

function toSaved(c: Context<AppEnv>, r: Row): SavedReport {
  const user = getUser(c);
  const own = r.created_by === user.id && !r.is_template;
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    source: r.source,
    definition: JSON.parse(r.definition) as ReportDefinition,
    visibility: r.visibility,
    is_template: !!r.is_template,
    created_by: r.created_by,
    created_by_name: r.created_by_name,
    updated_at: r.updated_at,
    can_edit: canManage(c) || (own && getAccess(c).can("reports.create")),
  };
}

const SELECT = `SELECT r.id, r.name, r.description, r.source, r.definition, r.visibility, r.is_template, r.created_by, u.name AS created_by_name, r.updated_at
                  FROM rpt_reports r LEFT JOIN users u ON u.id = r.created_by`;

async function loadReport(c: Context<AppEnv>, id: number): Promise<SavedReport> {
  const r = await c.env.DB.prepare(`${SELECT} WHERE r.id = ?`).bind(id).first<Row>();
  const user = getUser(c);
  if (!r || (r.visibility === "private" && !r.is_template && r.created_by !== user.id && !canManage(c))) throw notFound("Relatório não encontrado.");
  return toSaved(c, r);
}

routes.get("/saved", async (c) => {
  if (!canView(c)) throw forbidden();
  const user = getUser(c);
  const { results } = await c.env.DB.prepare(
    `${SELECT} WHERE r.is_template = 1 OR r.visibility = 'shared' OR r.created_by = ? OR ?
      ORDER BY r.is_template DESC, r.name COLLATE NOCASE`,
  ).bind(user.id, canManage(c) ? 1 : 0).all<Row>();
  const items = results
    .filter((r) => { const s = getReportSource(r.source); return s && canUseSource(c, s); })
    .map((r) => toSaved(c, r));
  return c.json({ items });
});

routes.get("/saved/:id", async (c) => {
  if (!canView(c)) throw forbidden();
  const report = await loadReport(c, parseId(c.req.param("id")));
  sourceOr404(c, report.source);
  return c.json(report);
});

const saveSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome do relatório.").max(120),
  description: z.string().trim().max(500).nullish(),
  visibility: z.enum(["private", "shared"]),
  is_template: z.boolean().optional(),
  definition: definitionSchema,
});

/** Confere a definição executando-a em modo seco (valida campos e fórmulas). */
async function validateDefinition(c: Context<AppEnv>, def: ReportDefinition) {
  const source = sourceOr404(c, def.source);
  await runReport({ db: c.env.DB, access: getAccess(c), source, def: { ...def, limit: 1, totals: false } });
}

routes.post("/saved", async (c) => {
  assertCan(c, "reports.create");
  const body = await parseJson(c, saveSchema);
  if (body.is_template && !canManage(c)) throw forbidden("Só quem gerencia relatórios pode criar modelos.");
  await validateDefinition(c, body.definition);
  const user = getUser(c);
  const r = await c.env.DB.prepare(
    `INSERT INTO rpt_reports (name, description, source, definition, visibility, is_template, created_by, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
  ).bind(body.name, body.description ?? null, body.definition.source, JSON.stringify(body.definition), body.visibility, body.is_template ? 1 : 0, user.id, user.id).first<{ id: number }>();
  await audit(c, { module: "reports", action: "create", entity: "report", entityId: r!.id, details: { name: body.name, source: body.definition.source } });
  return c.json(await loadReport(c, r!.id), 201);
});

routes.put("/saved/:id", async (c) => {
  const id = parseId(c.req.param("id"));
  const current = await loadReport(c, id);
  if (!current.can_edit) throw forbidden("Você não pode alterar este relatório. Use “Duplicar” para criar uma cópia sua.");
  const body = await parseJson(c, saveSchema);
  if (body.is_template !== undefined && body.is_template !== current.is_template && !canManage(c)) throw forbidden();
  await validateDefinition(c, body.definition);
  await c.env.DB.prepare(
    `UPDATE rpt_reports SET name = ?, description = ?, source = ?, definition = ?, visibility = ?, is_template = ?, updated_by = ?, updated_at = datetime('now') WHERE id = ?`,
  ).bind(body.name, body.description ?? null, body.definition.source, JSON.stringify(body.definition), body.visibility, (body.is_template ?? current.is_template) ? 1 : 0, getUser(c).id, id).run();
  await audit(c, { module: "reports", action: "update", entity: "report", entityId: id, details: { name: body.name } });
  return c.json(await loadReport(c, id));
});

routes.delete("/saved/:id", async (c) => {
  const id = parseId(c.req.param("id"));
  const current = await loadReport(c, id);
  if (!current.can_edit) throw forbidden();
  await c.env.DB.prepare(`DELETE FROM rpt_reports WHERE id = ?`).bind(id).run();
  await audit(c, { module: "reports", action: "delete", entity: "report", entityId: id, details: { name: current.name } });
  return c.json({ ok: true });
});

void badRequest;

/** Módulo "Relatórios": construtor genérico sobre as fontes publicadas pelos módulos. */
export const reportsModule: ServerModule = { id: "reports", basePath: "/reports", routes };
