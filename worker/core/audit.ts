import type { Context } from "hono";
import type { AppEnv } from "./env";

export interface AuditEntry {
  module: string;
  action: string;
  entity?: string;
  entityId?: string | number | null;
  campusId?: number | null;
  details?: unknown;
}

/** Registra uma ação no log de auditoria (nunca derruba a requisição se falhar). */
export async function audit(c: Context<AppEnv>, e: AuditEntry): Promise<void> {
  try {
    await c.env.DB.prepare(
      `INSERT INTO audit_log (user_id, campus_id, module, action, entity, entity_id, details)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        c.get("user")?.id ?? null,
        e.campusId ?? null,
        e.module,
        e.action,
        e.entity ?? null,
        e.entityId == null ? null : String(e.entityId),
        e.details === undefined ? null : JSON.stringify(e.details),
      )
      .run();
  } catch (err) {
    console.error("audit failed", err);
  }
}
