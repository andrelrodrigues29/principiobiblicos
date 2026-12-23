import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../../core/env";
import type { ServerModule } from "../../core/module";
import { getUser, requireAuth, requirePermission } from "../../core/auth";
import { badRequest, parseJson } from "../../core/http";
import { audit } from "../../core/audit";
import { isEmail } from "../../../shared/notifications";
import { getEmailSettings, listRecipients, saveEmailSettings, sendAndLog } from "./service";

const routes = new Hono<AppEnv>();
routes.use("*", requireAuth, requirePermission("admin.email"));

routes.get("/settings", async (c) => {
  const db = c.env.DB;
  const [settings, recipients, campuses] = await Promise.all([
    getEmailSettings(db),
    listRecipients(db),
    db.prepare(`SELECT id, name FROM campuses ORDER BY name`).all<{ id: number; name: string }>(),
  ]);
  return c.json({ settings, bindingAvailable: !!c.env.EMAIL, recipients, campuses: campuses.results });
});

const settingsSchema = z.object({
  enabled: z.boolean(),
  from_address: z.string().trim().max(200),
  from_name: z.string().trim().max(100),
});

routes.put("/settings", async (c) => {
  const body = await parseJson(c, settingsSchema);
  if (body.enabled && !isEmail(body.from_address)) throw badRequest("Informe o e-mail remetente (um endereço do domínio com Email Routing ativo).");
  if (body.from_address && !isEmail(body.from_address)) throw badRequest("E-mail remetente inválido.");
  await saveEmailSettings(c.env.DB, body);
  await audit(c, { module: "notifications", action: "update", entity: "email_settings", details: body });
  return c.json({ ok: true });
});

routes.get("/log", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT l.id, l.created_at, l.kind, l.recipient, l.subject, l.status, l.error, l.record_id, cp.name AS campus_name
       FROM notification_log l LEFT JOIN campuses cp ON cp.id = l.campus_id
      ORDER BY l.id DESC LIMIT 100`,
  ).all();
  return c.json({ items: results });
});

routes.post("/test", async (c) => {
  const body = await parseJson(c, z.object({ to: z.string().trim().refine(isEmail, "E-mail de destino inválido.") }));
  const settings = await getEmailSettings(c.env.DB);
  if (!isEmail(settings.from_address)) throw badRequest("Salve primeiro o e-mail remetente.");
  const user = getUser(c);
  const ok = await sendAndLog(c.env, settings, {
    campusId: null,
    recordId: null,
    kind: "test",
    to: body.to,
    content: {
      subject: `Teste de envio — ${c.env.APP_NAME}`,
      text: `Este é um e-mail de teste enviado por ${user.name} pelo ${c.env.APP_NAME}.\n\nSe você recebeu, o envio do relatório de contagem está funcionando.`,
      html: `<p>Este é um e-mail de teste enviado por <b>${user.name.replace(/</g, "&lt;")}</b> pelo ${c.env.APP_NAME}.</p><p>Se você recebeu, o envio do relatório de contagem está funcionando.</p>`,
    },
  });
  if (!ok) {
    const last = await c.env.DB.prepare(`SELECT error FROM notification_log ORDER BY id DESC LIMIT 1`).first<{ error: string }>();
    throw badRequest(`Falha no envio: ${last?.error ?? "erro desconhecido"}`);
  }
  return c.json({ ok: true });
});

/** Módulo "Notificações": envio do relatório de contagem por e-mail. */
export const notificationsModule: ServerModule = { id: "notifications", basePath: "/notifications", routes };
