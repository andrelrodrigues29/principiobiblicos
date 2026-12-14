import type { Context, MiddlewareHandler } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { Access, type Grant } from "../../shared/access";
import type { AppEnv, SessionUser } from "./env";
import { forbidden, unauthorized, badRequest } from "./http";
import { randomToken, sha256Hex } from "./crypto";

export const SESSION_COOKIE = "sid";

/** Carrega as concessões (perfil x sede) de um usuário. */
export async function loadGrants(db: D1Database, userId: number): Promise<Grant[]> {
  const { results } = await db
    .prepare(
      `SELECT ur.campus_id AS campus_id, rp.permission AS permission
         FROM user_roles ur
         JOIN role_permissions rp ON rp.role_id = ur.role_id
        WHERE ur.user_id = ?`,
    )
    .bind(userId)
    .all<{ campus_id: number | null; permission: string }>();
  const map = new Map<number | null, string[]>();
  for (const r of results) {
    const list = map.get(r.campus_id) ?? [];
    list.push(r.permission);
    map.set(r.campus_id, list);
  }
  return [...map.entries()].map(([campusId, permissions]) => ({ campusId, permissions }));
}

export async function createSession(c: Context<AppEnv>, userId: number): Promise<void> {
  const token = randomToken();
  const id = await sha256Hex(token);
  const days = Number(c.env.SESSION_DAYS) || 14;
  const expires = new Date(Date.now() + days * 86_400_000);
  await c.env.DB.prepare(
    `INSERT INTO sessions (id, user_id, expires_at, ip, user_agent) VALUES (?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      userId,
      expires.toISOString(),
      c.req.header("cf-connecting-ip") ?? null,
      (c.req.header("user-agent") ?? "").slice(0, 300),
    )
    .run();
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    secure: new URL(c.req.url).protocol === "https:",
    sameSite: "Lax",
    path: "/",
    expires,
  });
}

export async function destroySession(c: Context<AppEnv>): Promise<void> {
  const sid = c.get("sessionId");
  if (sid) await c.env.DB.prepare(`DELETE FROM sessions WHERE id = ?`).bind(sid).run();
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
}

/** Middleware global: identifica o usuário pela sessão (se houver). */
export const sessionMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  c.set("user", null);
  c.set("access", null);
  c.set("sessionId", null);
  const token = getCookie(c, SESSION_COOKIE);
  if (token) {
    const id = await sha256Hex(token);
    const row = await c.env.DB.prepare(
      `SELECT u.id, u.name, u.email, u.is_superadmin, u.must_change_password, s.expires_at
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.id = ? AND u.active = 1`,
    )
      .bind(id)
      .first<{
        id: number;
        name: string;
        email: string;
        is_superadmin: number;
        must_change_password: number;
        expires_at: string;
      }>();
    if (row && new Date(row.expires_at) > new Date()) {
      const user: SessionUser = {
        id: row.id,
        name: row.name,
        email: row.email,
        isSuperadmin: !!row.is_superadmin,
        mustChangePassword: !!row.must_change_password,
      };
      c.set("user", user);
      c.set("sessionId", id);
      c.set("access", new Access(user.isSuperadmin, await loadGrants(c.env.DB, user.id)));
    }
  }
  await next();
};

export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!c.get("user")) throw unauthorized();
  await next();
};

export function getAccess(c: Context<AppEnv>): Access {
  const a = c.get("access");
  if (!a) throw unauthorized();
  return a;
}

export function getUser(c: Context<AppEnv>): SessionUser {
  const u = c.get("user");
  if (!u) throw unauthorized();
  return u;
}

/** Garante a permissão (opcionalmente em uma sede específica). */
export function assertCan(c: Context<AppEnv>, perm: string, campusId?: number | null): void {
  if (!getAccess(c).can(perm, campusId)) throw forbidden();
}

/** Middleware: exige a permissão em alguma sede (checagem fina fica no handler). */
export function requirePermission(perm: string): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    assertCan(c, perm);
    await next();
  };
}

/** Lê ?campus_id= obrigatório e valida a permissão naquela sede. */
export function campusFromQuery(c: Context<AppEnv>, perm: string): number {
  const raw = c.req.query("campus_id");
  const id = Number(raw);
  if (!raw || !Number.isInteger(id) || id <= 0) throw badRequest("Informe a sede (campus_id).");
  assertCan(c, perm, id);
  return id;
}
