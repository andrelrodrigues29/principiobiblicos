import type { Context } from "hono";
import type { AppEnv, Env } from "../../core/env";
import { buildServiceEmail, type EmailContent } from "../../../shared/notifications";
import { listMetrics, getRecord } from "../attendance/repo";
import { getLinkedService, loadCountsByRecord, loadOptions } from "../finance/repo";
import { effectiveBranding } from "../branding";

export interface EmailSettings {
  enabled: boolean;
  from_address: string;
  from_name: string;
}

const DEFAULTS: EmailSettings = { enabled: false, from_address: "", from_name: "" };

export async function getEmailSettings(db: D1Database): Promise<EmailSettings> {
  const { results } = await db
    .prepare(`SELECT key, value FROM app_settings WHERE key IN ('email.enabled', 'email.from_address', 'email.from_name')`)
    .all<{ key: string; value: string | null }>();
  const m = new Map(results.map((r) => [r.key, r.value ?? ""]));
  return {
    enabled: m.get("email.enabled") === "1",
    from_address: m.get("email.from_address") ?? DEFAULTS.from_address,
    from_name: m.get("email.from_name") ?? DEFAULTS.from_name,
  };
}

export async function saveEmailSettings(db: D1Database, s: EmailSettings) {
  const put = (k: string, v: string) =>
    db.prepare(`INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
                ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`).bind(k, v);
  await db.batch([put("email.enabled", s.enabled ? "1" : "0"), put("email.from_address", s.from_address), put("email.from_name", s.from_name)]);
}

export interface Recipient {
  id: number;
  name: string;
  email: string;
  campus_id: number | null; // null = todas as sedes
}

/** Usuários ativos com "Receber e-mail de contagem" (na sede ou em todas as sedes). */
export async function listRecipients(db: D1Database, campusId?: number): Promise<Recipient[]> {
  const { results } = await db
    .prepare(
      `SELECT DISTINCT u.id, u.name, u.email, ur.campus_id
         FROM users u
         JOIN user_roles ur ON ur.user_id = u.id
         JOIN role_permissions rp ON rp.role_id = ur.role_id AND rp.permission = 'notifications.count_email'
        WHERE u.active = 1 AND (?1 IS NULL OR ur.campus_id IS NULL OR ur.campus_id = ?1)
        ORDER BY u.name`,
    )
    .bind(campusId ?? null)
    .all<Recipient>();
  return results;
}

interface SendJob {
  campusId: number | null;
  recordId: number | null;
  kind: "report" | "corrected" | "test";
  to: string;
  content: EmailContent;
}

/** Envia um e-mail e registra o resultado no histórico. Nunca lança erro. */
export async function sendAndLog(env: Env, settings: EmailSettings, job: SendJob): Promise<boolean> {
  let status: "sent" | "failed" = "sent";
  let error: string | null = null;
  try {
    if (!env.EMAIL) throw new Error("O envio de e-mail (binding EMAIL) não está configurado neste Worker.");
    await env.EMAIL.send({
      from: { name: settings.from_name || env.APP_NAME, email: settings.from_address },
      to: job.to,
      subject: job.content.subject,
      text: job.content.text,
      html: job.content.html,
    });
  } catch (e) {
    status = "failed";
    error = (e instanceof Error ? e.message : String(e)).slice(0, 500);
  }
  try {
    await env.DB.prepare(
      `INSERT INTO notification_log (campus_id, record_id, kind, recipient, subject, status, error) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).bind(job.campusId, job.recordId, job.kind, job.to, job.content.subject.slice(0, 300), status, error).run();
  } catch {
    /* o log não pode derrubar o envio */
  }
  return status === "sent";
}

/** Roda em segundo plano (depois da resposta) quando possível. */
function background(c: Context<AppEnv>, p: Promise<unknown>) {
  try {
    c.executionCtx.waitUntil(p);
  } catch {
    void p;
  }
}

/**
 * Envia o relatório do culto (público + ofertas) para os destinatários da sede.
 * Só envia se o culto tiver contagem de ofertas lançada e o envio estiver ativo.
 * Devolve quantos e-mails foram colocados na fila.
 */
export async function sendServiceReport(c: Context<AppEnv>, recordId: number, corrected: boolean): Promise<number> {
  const env = c.env;
  const db = env.DB;
  const settings = await getEmailSettings(db);
  if (!settings.enabled || !settings.from_address) return 0;
  const [service, counts] = await Promise.all([getLinkedService(db, recordId), loadCountsByRecord(db, [recordId])]);
  const count = counts.get(recordId);
  if (!service || !count) return 0;
  const recipients = await listRecipients(db, service.campus_id);
  const unique = [...new Map(recipients.map((r) => [r.email.toLowerCase(), r])).values()];
  if (!unique.length) return 0;
  const [record, metrics, options, brand] = await Promise.all([getRecord(db, recordId), listMetrics(db), loadOptions(db), effectiveBranding(db, service.campus_id)]);
  const content = buildServiceEmail({
    appName: brand.display_name,
    brandColor: brand.primary_color,
    service,
    metrics,
    attendance: record?.values ?? {},
    count,
    options,
    corrected,
    launchedBy: count.created_by_name,
    url: `${new URL(c.req.url).origin}/financeiro/cultos/${recordId}`,
  });
  background(
    c,
    Promise.all(
      unique.map((r) =>
        sendAndLog(env, settings, { campusId: service.campus_id, recordId, kind: corrected ? "corrected" : "report", to: r.email, content }),
      ),
    ),
  );
  return unique.length;
}
