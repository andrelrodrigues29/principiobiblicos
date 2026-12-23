import { adminReportSources } from "./reportSources";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../../core/env";
import type { ServerModule } from "../../core/module";
import { badRequest, bools, conflict, forbidden, isUniqueViolation, notFound, parseId, parseJson } from "../../core/http";
import { getUser, requireAuth, requirePermission } from "../../core/auth";
import { hashPassword } from "../../core/crypto";
import { audit } from "../../core/audit";
import { ALL_PERMISSIONS } from "../../../shared/permissions";
import type { Role, UserRow } from "../../../shared/types";
import { defaultServiceTypes, passwordSchema } from "../auth";

const routes = new Hono<AppEnv>();
routes.use("*", requireAuth);

/* ------------------------------------------------------------------ */
/* Sedes                                                              */
/* ------------------------------------------------------------------ */

const campusSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome da sede.").max(120),
  city: z.string().trim().max(120).nullish(),
  timezone: z.string().trim().min(3).max(60).default("America/Sao_Paulo"),
  active: z.boolean().default(true),
});

routes.get("/campuses", requirePermission("admin.campuses"), async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT c.id, c.name, c.city, c.timezone, c.active,
            (SELECT COUNT(*) FROM att_records r WHERE r.campus_id = c.id) AS record_count
       FROM campuses c ORDER BY c.name`,
  ).all<Record<string, unknown>>();
  return c.json(results.map((r) => bools(r, ["active"])));
});

routes.post("/campuses", requirePermission("admin.campuses"), async (c) => {
  const body = await parseJson(c, campusSchema);
  const db = c.env.DB;
  try {
    const row = await db
      .prepare(`INSERT INTO campuses (name, city, timezone, active) VALUES (?, ?, ?, ?) RETURNING id`)
      .bind(body.name, body.city ?? null, body.timezone, body.active ? 1 : 0)
      .first<{ id: number }>();
    await db.batch(defaultServiceTypes(db, row!.id));
    await audit(c, { module: "admin", action: "create", entity: "campus", entityId: row!.id, details: body });
    return c.json({ id: row!.id }, 201);
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict("Já existe uma sede com esse nome.");
    throw e;
  }
});

routes.put("/campuses/:id", requirePermission("admin.campuses"), async (c) => {
  const id = parseId(c.req.param("id"));
  const body = await parseJson(c, campusSchema);
  try {
    const res = await c.env.DB.prepare(
      `UPDATE campuses SET name = ?, city = ?, timezone = ?, active = ?, updated_at = datetime('now') WHERE id = ?`,
    )
      .bind(body.name, body.city ?? null, body.timezone, body.active ? 1 : 0, id)
      .run();
    if (!res.meta.changes) throw notFound();
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict("Já existe uma sede com esse nome.");
    throw e;
  }
  await audit(c, { module: "admin", action: "update", entity: "campus", entityId: id, details: body });
  return c.json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* Perfis e permissões                                                */
/* ------------------------------------------------------------------ */

const roleSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome do perfil.").max(80),
  description: z.string().trim().max(300).nullish(),
  permissions: z.array(z.string()).refine((ps) => ps.every((p) => ALL_PERMISSIONS.includes(p)), {
    message: "Permissão desconhecida.",
  }),
});

routes.get("/roles", requirePermission("admin.users"), async (c) => {
  const db = c.env.DB;
  const [roles, perms] = await db.batch([
    db.prepare(
      `SELECT r.id, r.name, r.description, r.is_system,
              (SELECT COUNT(DISTINCT user_id) FROM user_roles ur WHERE ur.role_id = r.id) AS user_count
         FROM roles r ORDER BY r.id`,
    ),
    db.prepare(`SELECT role_id, permission FROM role_permissions`),
  ]);
  const byRole = new Map<number, string[]>();
  for (const p of perms.results as { role_id: number; permission: string }[]) {
    byRole.set(p.role_id, [...(byRole.get(p.role_id) ?? []), p.permission]);
  }
  const out: Role[] = (roles.results as Omit<Role, "permissions">[]).map((r) => ({
    ...r,
    is_system: Boolean(r.is_system),
    permissions: byRole.get(r.id) ?? [],
  }));
  return c.json(out);
});

async function saveRolePermissions(db: D1Database, roleId: number, permissions: string[]) {
  await db.batch([
    db.prepare(`DELETE FROM role_permissions WHERE role_id = ?`).bind(roleId),
    ...[...new Set(permissions)].map((p) =>
      db.prepare(`INSERT INTO role_permissions (role_id, permission) VALUES (?, ?)`).bind(roleId, p),
    ),
  ]);
}

routes.post("/roles", requirePermission("admin.roles"), async (c) => {
  const body = await parseJson(c, roleSchema);
  try {
    const row = await c.env.DB.prepare(`INSERT INTO roles (name, description) VALUES (?, ?) RETURNING id`)
      .bind(body.name, body.description ?? null)
      .first<{ id: number }>();
    await saveRolePermissions(c.env.DB, row!.id, body.permissions);
    await audit(c, { module: "admin", action: "create", entity: "role", entityId: row!.id, details: body });
    return c.json({ id: row!.id }, 201);
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict("Já existe um perfil com esse nome.");
    throw e;
  }
});

routes.put("/roles/:id", requirePermission("admin.roles"), async (c) => {
  const id = parseId(c.req.param("id"));
  const body = await parseJson(c, roleSchema);
  const role = await c.env.DB.prepare(`SELECT is_system FROM roles WHERE id = ?`).bind(id).first<{ is_system: number }>();
  if (!role) throw notFound();
  try {
    await c.env.DB.prepare(`UPDATE roles SET name = ?, description = ?, updated_at = datetime('now') WHERE id = ?`)
      .bind(body.name, body.description ?? null, id)
      .run();
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict("Já existe um perfil com esse nome.");
    throw e;
  }
  // O perfil de sistema (Administrador) mantém sempre todas as permissões.
  await saveRolePermissions(c.env.DB, id, role.is_system ? ALL_PERMISSIONS : body.permissions);
  await audit(c, { module: "admin", action: "update", entity: "role", entityId: id, details: body });
  return c.json({ ok: true });
});

routes.delete("/roles/:id", requirePermission("admin.roles"), async (c) => {
  const id = parseId(c.req.param("id"));
  const role = await c.env.DB.prepare(
    `SELECT is_system, (SELECT COUNT(*) FROM user_roles WHERE role_id = roles.id) AS used FROM roles WHERE id = ?`,
  )
    .bind(id)
    .first<{ is_system: number; used: number }>();
  if (!role) throw notFound();
  if (role.is_system) throw badRequest("O perfil de sistema não pode ser excluído.");
  if (role.used > 0) throw badRequest("Este perfil está atribuído a usuários. Remova-o dos usuários antes de excluir.");
  await c.env.DB.prepare(`DELETE FROM roles WHERE id = ?`).bind(id).run();
  await audit(c, { module: "admin", action: "delete", entity: "role", entityId: id });
  return c.json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* Usuários                                                           */
/* ------------------------------------------------------------------ */

const userSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome.").max(120),
  email: z.email("E-mail inválido.").max(200),
  password: passwordSchema.optional().or(z.literal("")),
  active: z.boolean().default(true),
  is_superadmin: z.boolean().default(false),
  roles: z
    .array(z.object({ role_id: z.number().int().positive(), campus_id: z.number().int().positive().nullable() }))
    .default([]),
});

routes.get("/users", requirePermission("admin.users"), async (c) => {
  const db = c.env.DB;
  const [users, roles] = await db.batch([
    db.prepare(`SELECT id, name, email, active, is_superadmin, last_login_at FROM users ORDER BY name`),
    db.prepare(
      `SELECT ur.user_id, ur.role_id, r.name AS role_name, ur.campus_id, c.name AS campus_name
         FROM user_roles ur JOIN roles r ON r.id = ur.role_id
         LEFT JOIN campuses c ON c.id = ur.campus_id
        ORDER BY r.name`,
    ),
  ]);
  const byUser = new Map<number, UserRow["roles"]>();
  for (const r of roles.results as (UserRow["roles"][number] & { user_id: number })[]) {
    const { user_id, ...rest } = r;
    byUser.set(user_id, [...(byUser.get(user_id) ?? []), rest]);
  }
  const out: UserRow[] = (users.results as Omit<UserRow, "roles">[]).map((u) => ({
    ...u,
    active: Boolean(u.active),
    is_superadmin: Boolean(u.is_superadmin),
    roles: byUser.get(u.id) ?? [],
  }));
  return c.json(out);
});

async function saveUserRoles(db: D1Database, userId: number, roles: z.infer<typeof userSchema>["roles"]) {
  const unique = new Map(roles.map((r) => [`${r.role_id}:${r.campus_id ?? 0}`, r]));
  await db.batch([
    db.prepare(`DELETE FROM user_roles WHERE user_id = ?`).bind(userId),
    ...[...unique.values()].map((r) =>
      db.prepare(`INSERT INTO user_roles (user_id, role_id, campus_id) VALUES (?, ?, ?)`).bind(userId, r.role_id, r.campus_id),
    ),
  ]);
}

routes.post("/users", requirePermission("admin.users"), async (c) => {
  const body = await parseJson(c, userSchema);
  const me = getUser(c);
  if (body.is_superadmin && !me.isSuperadmin) throw forbidden("Apenas um administrador geral pode criar outro.");
  if (!body.password) throw badRequest("Defina uma senha inicial.");
  const hash = await hashPassword(body.password);
  try {
    const row = await c.env.DB.prepare(
      `INSERT INTO users (name, email, password_hash, active, is_superadmin, must_change_password)
       VALUES (?, ?, ?, ?, ?, 1) RETURNING id`,
    )
      .bind(body.name, body.email.toLowerCase(), hash, body.active ? 1 : 0, body.is_superadmin ? 1 : 0)
      .first<{ id: number }>();
    await saveUserRoles(c.env.DB, row!.id, body.roles);
    await audit(c, {
      module: "admin",
      action: "create",
      entity: "user",
      entityId: row!.id,
      details: { ...body, password: undefined },
    });
    return c.json({ id: row!.id }, 201);
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict("Já existe um usuário com esse e-mail.");
    throw e;
  }
});

routes.put("/users/:id", requirePermission("admin.users"), async (c) => {
  const id = parseId(c.req.param("id"));
  const body = await parseJson(c, userSchema);
  const me = getUser(c);
  const db = c.env.DB;
  const target = await db.prepare(`SELECT is_superadmin FROM users WHERE id = ?`).bind(id).first<{ is_superadmin: number }>();
  if (!target) throw notFound();
  if ((body.is_superadmin || target.is_superadmin) && !me.isSuperadmin) {
    throw forbidden("Apenas um administrador geral pode alterar outro administrador geral.");
  }
  if (id === me.id && (!body.active || (me.isSuperadmin && !body.is_superadmin))) {
    throw badRequest("Você não pode desativar nem rebaixar o seu próprio usuário.");
  }
  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE users SET name = ?, email = ?, active = ?, is_superadmin = ?, updated_at = datetime('now') WHERE id = ?`,
      )
      .bind(body.name, body.email.toLowerCase(), body.active ? 1 : 0, body.is_superadmin ? 1 : 0, id),
  ];
  if (body.password) {
    stmts.push(
      db
        .prepare(`UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?`)
        .bind(await hashPassword(body.password), id),
      db.prepare(`DELETE FROM sessions WHERE user_id = ?`).bind(id),
    );
  }
  if (!body.active) stmts.push(db.prepare(`DELETE FROM sessions WHERE user_id = ?`).bind(id));
  try {
    await db.batch(stmts);
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict("Já existe um usuário com esse e-mail.");
    throw e;
  }
  await saveUserRoles(db, id, body.roles);
  await audit(c, {
    module: "admin",
    action: "update",
    entity: "user",
    entityId: id,
    details: { ...body, password: body.password ? "(redefinida)" : undefined },
  });
  return c.json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* Auditoria                                                          */
/* ------------------------------------------------------------------ */

routes.get("/audit", requirePermission("admin.audit"), async (c) => {
  const page = Math.max(1, Number(c.req.query("page")) || 1);
  const pageSize = Math.min(200, Math.max(10, Number(c.req.query("pageSize")) || 50));
  const module = c.req.query("module") || null;
  const db = c.env.DB;
  const [rows, count] = await db.batch([
    db
      .prepare(
        `SELECT a.id, a.created_at, a.module, a.action, a.entity, a.entity_id, a.details,
                u.name AS user_name, cp.name AS campus_name
           FROM audit_log a
           LEFT JOIN users u ON u.id = a.user_id
           LEFT JOIN campuses cp ON cp.id = a.campus_id
          WHERE (?1 IS NULL OR a.module = ?1)
          ORDER BY a.id DESC LIMIT ?2 OFFSET ?3`,
      )
      .bind(module, pageSize, (page - 1) * pageSize),
    db.prepare(`SELECT COUNT(*) AS n FROM audit_log WHERE (?1 IS NULL OR module = ?1)`).bind(module),
  ]);
  return c.json({
    items: rows.results,
    total: (count.results[0] as { n: number }).n,
    page,
    pageSize,
  });
});

export const adminModule: ServerModule = { id: "admin", basePath: "/admin", routes, reportSources: adminReportSources };
