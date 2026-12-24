import { Hono, type Context } from "hono";
import { z } from "zod";
import type { AppEnv } from "../../core/env";
import type { ServerModule } from "../../core/module";
import { getAccess, getUser, requireAuth } from "../../core/auth";
import { badRequest, forbidden, notFound, parseJson } from "../../core/http";
import { audit } from "../../core/audit";
import {
  LOGO_MAX_BYTES, NAME_MAX, SUBTITLE_MAX, isHexColor, resolveBranding, sniffImage,
  type Branding, type BrandingSettings,
} from "../../../shared/branding";

const routes = new Hono<AppEnv>();

interface Row extends BrandingSettings { scope_id: number }

async function loadScope(db: D1Database, scope: number): Promise<BrandingSettings | null> {
  return db
    .prepare(`SELECT display_name, subtitle, primary_color, sidebar_style, logo_version FROM branding WHERE scope_id = ?`)
    .bind(scope)
    .first<Row>();
}

/** Aparência efetiva de uma sede (ou do padrão geral, com campusId 0). */
export async function effectiveBranding(db: D1Database, campusId: number): Promise<Branding> {
  const [campus, global] = await Promise.all([campusId ? loadScope(db, campusId) : null, loadScope(db, 0)]);
  return resolveBranding(campus, global, (scope, v) => `/api/branding/logo/${scope === "global" ? 0 : campusId}?v=${encodeURIComponent(v)}`);
}

/** "global" → 0; id da sede → número. */
function parseScope(raw: string | undefined): number {
  if (raw === "global" || raw === "0") return 0;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw badRequest("Sede inválida.");
  return n;
}

/** Quem pode alterar: padrão geral exige a permissão em todas as sedes. */
function assertCanManage(c: Context<AppEnv>, scope: number) {
  const access = getAccess(c);
  if (scope === 0) {
    if (access.campusesWith("branding.manage") !== "all") throw forbidden("Só o administrador geral altera o padrão de todas as sedes.");
  } else if (!access.can("branding.manage", scope)) {
    throw forbidden("Você não tem permissão para alterar a aparência desta sede.");
  }
}

async function campusExists(db: D1Database, id: number) {
  if (id === 0) return true;
  return !!(await db.prepare(`SELECT 1 FROM campuses WHERE id = ?`).bind(id).first());
}

// --- leitura (todas as telas) ----------------------------------------------------------

/** Padrão geral, para a tela de login (sem sessão). */
routes.get("/public", async (c) => {
  c.header("Cache-Control", "no-cache");
  return c.json(await effectiveBranding(c.env.DB, 0));
});

/** Aparência da sede selecionada. */
routes.get("/", requireAuth, async (c) => {
  const id = Number(c.req.query("campus_id") ?? 0);
  const campusId = Number.isInteger(id) && id > 0 ? id : 0;
  return c.json(await effectiveBranding(c.env.DB, campusId));
});

/** Logo (público: aparece também na tela de login). Cache longo por versão. */
routes.get("/logo/:scope", async (c) => {
  const scope = parseScope(c.req.param("scope"));
  const row = await c.env.DB.prepare(`SELECT logo_mime, logo_data, logo_version FROM branding WHERE scope_id = ?`)
    .bind(scope).first<{ logo_mime: string | null; logo_data: ArrayBuffer | number[] | null; logo_version: string | null }>();
  if (!row?.logo_data || !row.logo_mime) throw notFound("Logo não encontrado.");
  const bytes = row.logo_data instanceof ArrayBuffer ? new Uint8Array(row.logo_data) : new Uint8Array(row.logo_data);
  return new Response(bytes, {
    headers: {
      "Content-Type": row.logo_mime,
      "Cache-Control": c.req.query("v") === row.logo_version ? "public, max-age=31536000, immutable" : "no-cache",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
});

// --- configuração (quem tem branding.manage) ----------------------------------------------

/** Escopos que o usuário pode configurar (padrão geral e/ou sedes). */
routes.get("/settings", requireAuth, async (c) => {
  const access = getAccess(c);
  const all = access.campusesWith("branding.manage");
  if (all !== "all" && !all.length) throw forbidden();
  const campuses = await c.env.DB.prepare(`SELECT id, name FROM campuses ORDER BY name`).all<{ id: number; name: string }>();
  const allowed = campuses.results.filter((x) => all === "all" || all.includes(x.id));
  const { results } = await c.env.DB.prepare(
    `SELECT scope_id, display_name, subtitle, primary_color, sidebar_style, logo_version, updated_at FROM branding`,
  ).all<Row & { updated_at: string }>();
  const byScope = new Map(results.map((r) => [r.scope_id, r]));
  const strip = (r: (Row & { updated_at: string }) | undefined) =>
    r ? { display_name: r.display_name, subtitle: r.subtitle, primary_color: r.primary_color, sidebar_style: r.sidebar_style, logo_version: r.logo_version, updated_at: r.updated_at } : null;
  return c.json({
    canEditGlobal: all === "all",
    global: strip(byScope.get(0)),
    campuses: allowed.map((x) => ({ id: x.id, name: x.name, settings: strip(byScope.get(x.id)) })),
  });
});

const nullableText = (max: number) =>
  z.string().trim().max(max).nullish().transform((v) => (v ? v : null));

const settingsSchema = z.object({
  display_name: nullableText(NAME_MAX),
  subtitle: nullableText(SUBTITLE_MAX),
  primary_color: z.string().trim().nullish().transform((v) => (v ? v.toLowerCase() : null)).refine((v) => v === null || isHexColor(v), "Cor inválida."),
  sidebar_style: z.enum(["brand", "dark", "light"]).nullish().transform((v) => v ?? null),
});

routes.put("/settings/:scope", requireAuth, async (c) => {
  const scope = parseScope(c.req.param("scope"));
  assertCanManage(c, scope);
  if (!(await campusExists(c.env.DB, scope))) throw notFound("Sede não encontrada.");
  const b = await parseJson(c, settingsSchema);
  await c.env.DB.prepare(
    `INSERT INTO branding (scope_id, display_name, subtitle, primary_color, sidebar_style, updated_by, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT (scope_id) DO UPDATE SET display_name = excluded.display_name, subtitle = excluded.subtitle,
       primary_color = excluded.primary_color, sidebar_style = excluded.sidebar_style, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
  ).bind(scope, b.display_name, b.subtitle, b.primary_color, b.sidebar_style, getUser(c).id).run();
  await audit(c, { module: "branding", action: "update", entity: "branding", entityId: scope || "global", campusId: scope || null, details: b });
  return c.json(await effectiveBranding(c.env.DB, scope));
});

const logoSchema = z.object({ data: z.string().min(10).max(Math.ceil((LOGO_MAX_BYTES * 4) / 3) + 100) });

routes.put("/settings/:scope/logo", requireAuth, async (c) => {
  const scope = parseScope(c.req.param("scope"));
  assertCanManage(c, scope);
  if (!(await campusExists(c.env.DB, scope))) throw notFound("Sede não encontrada.");
  const { data } = await parseJson(c, logoSchema);
  const b64 = data.replace(/^data:[^;]+;base64,/, "");
  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
  } catch {
    throw badRequest("Arquivo de imagem inválido.");
  }
  if (bytes.length > LOGO_MAX_BYTES) throw badRequest(`A imagem passou de ${Math.round(LOGO_MAX_BYTES / 1024)} KB. Use uma imagem menor.`);
  const mime = sniffImage(bytes);
  if (!mime) throw badRequest("Use uma imagem PNG, JPG ou WebP.");
  const version = `${Date.now().toString(36)}`;
  await c.env.DB.prepare(
    `INSERT INTO branding (scope_id, logo_mime, logo_data, logo_version, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT (scope_id) DO UPDATE SET logo_mime = excluded.logo_mime, logo_data = excluded.logo_data, logo_version = excluded.logo_version,
       updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
  ).bind(scope, mime, bytes, version, getUser(c).id).run();
  await audit(c, { module: "branding", action: "update", entity: "logo", entityId: scope || "global", campusId: scope || null, details: { mime, bytes: bytes.length } });
  return c.json(await effectiveBranding(c.env.DB, scope));
});

routes.delete("/settings/:scope/logo", requireAuth, async (c) => {
  const scope = parseScope(c.req.param("scope"));
  assertCanManage(c, scope);
  await c.env.DB.prepare(`UPDATE branding SET logo_mime = NULL, logo_data = NULL, logo_version = NULL, updated_by = ?, updated_at = datetime('now') WHERE scope_id = ?`)
    .bind(getUser(c).id, scope).run();
  await audit(c, { module: "branding", action: "delete", entity: "logo", entityId: scope || "global", campusId: scope || null });
  return c.json(await effectiveBranding(c.env.DB, scope));
});

/** Restaura o padrão (remove toda a personalização do escopo). */
routes.delete("/settings/:scope", requireAuth, async (c) => {
  const scope = parseScope(c.req.param("scope"));
  assertCanManage(c, scope);
  await c.env.DB.prepare(`DELETE FROM branding WHERE scope_id = ?`).bind(scope).run();
  await audit(c, { module: "branding", action: "reset", entity: "branding", entityId: scope || "global", campusId: scope || null });
  return c.json(await effectiveBranding(c.env.DB, scope));
});

/** Módulo "Aparência": identidade visual por sede. */
export const brandingModule: ServerModule = { id: "branding", basePath: "/branding", routes };
