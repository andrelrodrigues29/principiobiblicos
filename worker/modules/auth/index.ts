import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../../core/env";
import type { ServerModule } from "../../core/module";
import { ApiError, badRequest, conflict, parseJson, unauthorized } from "../../core/http";
import { hashPassword, verifyPassword } from "../../core/crypto";
import { createSession, destroySession, getUser, loadGrants, requireAuth } from "../../core/auth";
import { audit } from "../../core/audit";
import { Access } from "../../../shared/access";
import type { Campus, Me } from "../../../shared/types";

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MINUTES = 15;

export const passwordSchema = z
  .string()
  .min(8, "A senha deve ter pelo menos 8 caracteres.")
  .max(200, "Senha muito longa.");

const routes = new Hono<AppEnv>();

/** Indica se o sistema ainda não tem nenhum usuário (primeiro acesso). */
routes.get("/setup", async (c) => {
  const row = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM users`).first<{ n: number }>();
  return c.json({ needsSetup: (row?.n ?? 0) === 0, appName: c.env.APP_NAME });
});

/** Configuração inicial: cria a primeira sede e o administrador geral. Só funciona uma vez. */
routes.post("/setup", async (c) => {
  const body = await parseJson(
    c,
    z.object({
      campusName: z.string().trim().min(2, "Informe o nome da sede.").max(120),
      city: z.string().trim().max(120).optional(),
      name: z.string().trim().min(2, "Informe seu nome.").max(120),
      email: z.email("E-mail inválido.").max(200),
      password: passwordSchema,
    }),
  );
  const db = c.env.DB;
  const existing = await db.prepare(`SELECT COUNT(*) AS n FROM users`).first<{ n: number }>();
  if ((existing?.n ?? 0) > 0) throw conflict("O sistema já foi configurado.");

  const hash = await hashPassword(body.password);
  const [, campus, user] = await db.batch([
    db.prepare(`INSERT INTO campuses (name, city) VALUES (?, ?)`).bind(body.campusName, body.city ?? null),
    db.prepare(`SELECT id FROM campuses WHERE name = ?`).bind(body.campusName),
    db
      .prepare(`INSERT INTO users (name, email, password_hash, is_superadmin) VALUES (?, ?, ?, 1) RETURNING id`)
      .bind(body.name, body.email.toLowerCase(), hash),
  ]);
  const campusId = (campus.results[0] as { id: number }).id;
  const userId = (user.results[0] as { id: number }).id;
  await db.batch([
    db.prepare(`INSERT INTO user_roles (user_id, role_id, campus_id) VALUES (?, 1, NULL)`).bind(userId),
    ...defaultServiceTypes(db, campusId),
  ]);
  await createSession(c, userId);
  c.set("user", { id: userId, name: body.name, email: body.email, isSuperadmin: true, mustChangePassword: false });
  await audit(c, { module: "auth", action: "setup", entity: "campus", entityId: campusId });
  return c.json({ ok: true }, 201);
});

/** Tipos de culto e agenda sugeridos para uma nova sede (editáveis depois). */
export function defaultServiceTypes(db: D1Database, campusId: number): D1PreparedStatement[] {
  const types: [string, string, number][] = [
    // Cores na ordem da paleta categórica (segura para daltonismo)
    ["Culto Família", "#257de0", 10],
    ["Culto Fé", "#f47230", 20],
    ["CRIE", "#00b894", 30],
    ["Culto Hero", "#f2a600", 40],
    ["Worship Night", "#ee7fac", 50],
    ["Culto Especial", "#6a4ce2", 60],
  ];
  const schedule: [string, number, string][] = [
    ["Culto Família", 0, "10:00"],
    ["Culto Família", 0, "18:00"],
    ["Culto Fé", 3, "20:00"],
  ];
  return [
    ...types.map(([name, color, order]) =>
      db
        .prepare(`INSERT OR IGNORE INTO att_service_types (campus_id, name, color, sort_order) VALUES (?, ?, ?, ?)`)
        .bind(campusId, name, color, order),
    ),
    ...schedule.map(([name, weekday, time]) =>
      db
        .prepare(
          `INSERT OR IGNORE INTO att_schedules (campus_id, service_type_id, weekday, start_time)
           SELECT ?, id, ?, ? FROM att_service_types WHERE campus_id = ? AND name = ?`,
        )
        .bind(campusId, weekday, time, campusId, name),
    ),
  ];
}

routes.post("/login", async (c) => {
  const body = await parseJson(
    c,
    z.object({ email: z.string().trim().min(1, "Informe o e-mail."), password: z.string().min(1, "Informe a senha.") }),
  );
  const db = c.env.DB;
  const email = body.email.toLowerCase();
  const ip = c.req.header("cf-connecting-ip") ?? null;

  const recent = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM login_attempts
        WHERE email = ? AND success = 0 AND created_at > datetime('now', ?)`,
    )
    .bind(email, `-${LOCK_MINUTES} minutes`)
    .first<{ n: number }>();
  if ((recent?.n ?? 0) >= MAX_FAILED_ATTEMPTS) {
    throw new ApiError(429, `Muitas tentativas. Aguarde ${LOCK_MINUTES} minutos e tente novamente.`);
  }

  const user = await db
    .prepare(`SELECT id, password_hash, active FROM users WHERE email = ?`)
    .bind(email)
    .first<{ id: number; password_hash: string; active: number }>();
  const ok = !!user && !!user.active && (await verifyPassword(body.password, user.password_hash));
  await db.prepare(`INSERT INTO login_attempts (email, ip, success) VALUES (?, ?, ?)`).bind(email, ip, ok ? 1 : 0).run();
  if (!ok || !user) throw unauthorized("E-mail ou senha incorretos.");

  await db.batch([
    db.prepare(`UPDATE users SET last_login_at = datetime('now') WHERE id = ?`).bind(user.id),
    db.prepare(`DELETE FROM sessions WHERE expires_at < ?`).bind(new Date().toISOString()),
    db.prepare(`DELETE FROM login_attempts WHERE created_at < datetime('now', '-30 days')`),
  ]);
  await createSession(c, user.id);
  return c.json({ ok: true });
});

routes.post("/logout", async (c) => {
  await destroySession(c);
  return c.json({ ok: true });
});

routes.get("/me", requireAuth, async (c) => {
  const user = getUser(c);
  const grants = await loadGrants(c.env.DB, user.id);
  const access = new Access(user.isSuperadmin, grants);
  const scope = access.accessibleCampuses();
  const { results } = await c.env.DB.prepare(
    `SELECT id, name, city, timezone, active FROM campuses WHERE active = 1 ORDER BY name`,
  ).all<Omit<Campus, "active"> & { active: number }>();
  const campuses = results
    .filter((r) => scope === "all" || scope.includes(r.id))
    .map((r) => ({ ...r, active: !!r.active }));
  const me: Me = { ...user, grants, campuses };
  return c.json(me);
});

routes.post("/change-password", requireAuth, async (c) => {
  const body = await parseJson(c, z.object({ currentPassword: z.string(), newPassword: passwordSchema }));
  const user = getUser(c);
  const row = await c.env.DB.prepare(`SELECT password_hash FROM users WHERE id = ?`)
    .bind(user.id)
    .first<{ password_hash: string }>();
  if (!row || !(await verifyPassword(body.currentPassword, row.password_hash))) {
    throw badRequest("Senha atual incorreta.");
  }
  const hash = await hashPassword(body.newPassword);
  const sid = c.get("sessionId");
  await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = datetime('now') WHERE id = ?`,
    ).bind(hash, user.id),
    // encerra as outras sessões do usuário
    c.env.DB.prepare(`DELETE FROM sessions WHERE user_id = ? AND id <> ?`).bind(user.id, sid ?? ""),
  ]);
  await audit(c, { module: "auth", action: "change_password", entity: "user", entityId: user.id });
  return c.json({ ok: true });
});

export const authModule: ServerModule = { id: "auth", basePath: "/auth", routes };
