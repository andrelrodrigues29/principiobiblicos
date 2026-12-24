/**
 * E-mail com o relatório completo do culto (público + dízimos e ofertas).
 * Função pura: usada pelo Worker e pelos testes.
 */
import { formatDateBR, WEEKDAYS, weekdayOf } from "./dates";
import { buildReportText, countTotals, formatBRL, type CountInput, type FinanceOptions, type LinkedService } from "./finance";
import type { Metric } from "./types";
import { brandScale } from "./branding";

export interface ServiceEmailInput {
  appName: string;
  service: LinkedService;
  metrics: Pick<Metric, "key" | "label" | "active" | "sort_order" | "include_in_total">[];
  attendance: Record<string, number>; // valores do registro de público (ausente = não contado)
  count: Pick<CountInput, "cash" | "methods" | "envelopes" | "coins" | "counted_by" | "notes">;
  options: FinanceOptions;
  corrected: boolean;
  launchedBy: string | null;
  url: string | null;
  /** Cor principal da sede (aparência); null = cores originais. */
  brandColor?: string | null;
}

export interface EmailContent {
  subject: string;
  text: string;
  html: string;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fmtInt = (n: number) => n.toLocaleString("pt-BR");

export function buildServiceEmail(i: ServiceEmailInput): EmailContent {
  const s = i.service;
  const day = WEEKDAYS[weekdayOf(s.service_date)].toLowerCase();
  const when = `${day}, ${formatDateBR(s.service_date)} às ${s.start_time}`;
  const subject = `${i.corrected ? "[CORRIGIDO] " : ""}Contagem do culto — ${s.service_type_name} ${formatDateBR(s.service_date)} ${s.start_time} · ${s.campus_name}`;

  const people = i.metrics
    // só o que foi contado neste culto (o "não contado" fica de fora do e-mail)
    .filter((m) => i.attendance[m.key] !== undefined)
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((m) => ({ label: m.label, value: i.attendance[m.key] }));
  const totals = countTotals(i.count);
  // relatório da contagem no mesmo formato do WhatsApp, sem os asteriscos de negrito
  const report = buildReportText(s, i.count, i.options).replace(/\*/g, "");
  const perPerson = s.attendance_total ? formatBRL(Math.round(totals.total_cents / s.attendance_total)) : "—";

  const text = [
    ...(i.corrected ? ["*** CORRIGIDO — este relatório substitui o enviado anteriormente ***", ""] : []),
    `RELATÓRIO DO CULTO`,
    `${s.service_type_name}${s.event_name ? ` — ${s.event_name}` : ""}`,
    `${when}`,
    s.campus_name,
    "",
    "PÚBLICO",
    ...people.map((p) => `${p.label}: ${p.value === undefined ? "não contado" : fmtInt(p.value)}`),
    `Público total: ${fmtInt(s.attendance_total)}`,
    "",
    "DÍZIMOS E OFERTAS",
    report,
    "",
    `Total arrecadado: ${formatBRL(totals.total_cents)}`,
    `Valor por pessoa: ${perPerson}`,
    ...(i.count.counted_by ? [`Contado / conferido por: ${i.count.counted_by}`] : []),
    ...(i.count.notes ? [`Observações: ${i.count.notes}`] : []),
    ...(i.launchedBy ? [`Lançado por: ${i.launchedBy}`] : []),
    ...(i.url ? ["", `Ver no sistema: ${i.url}`] : []),
    "",
    `— ${i.appName}. Você recebe este e-mail porque tem o perfil "Receber e-mail de contagem".`,
  ].join("\n");

  const row = (k: string, v: string, strong = false) =>
    `<tr><td style="padding:6px 0;color:#475569">${esc(k)}</td><td style="padding:6px 0;text-align:right;${strong ? "font-weight:600;color:#0f172a" : "color:#0f172a"}">${esc(v)}</td></tr>`;
  const scale = i.brandColor ? brandScale(i.brandColor) : null;
  const c900 = scale?.["900"] ?? "#1e3a8a";
  const c600 = scale?.["600"] ?? "#2563eb";
  const c50 = scale?.["50"] ?? "#eff6ff";
  const html = `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f8fafc;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0f172a">
<div style="max-width:600px;margin:0 auto;padding:24px 16px">
${i.corrected ? `<div style="background:#fffbeb;border:1px solid #fde68a;color:#92400e;border-radius:8px;padding:10px 14px;margin-bottom:16px;font-size:14px"><b>CORRIGIDO</b> — este relatório substitui o enviado anteriormente.</div>` : ""}
<div style="background:${c900};color:#fff;border-radius:12px 12px 0 0;padding:18px 20px">
<div style="font-size:12px;letter-spacing:.04em;text-transform:uppercase;color:rgba(255,255,255,.72)">Relatório do culto · ${esc(s.campus_name)}</div>
<div style="font-size:20px;font-weight:600;margin-top:4px">${esc(s.service_type_name)}${s.event_name ? ` — ${esc(s.event_name)}` : ""}</div>
<div style="font-size:14px;color:rgba(255,255,255,.85);margin-top:2px">${esc(when)}</div>
</div>
<div style="background:#fff;border:1px solid #e2e8f0;border-top:0;border-radius:0 0 12px 12px;padding:20px">
<table role="presentation" style="width:100%;border-collapse:collapse;margin-bottom:18px"><tr>
<td style="width:50%;padding:12px;background:${c50};border-radius:8px"><div style="font-size:12px;color:#475569">Total arrecadado</div><div style="font-size:22px;font-weight:600;color:${c900}">${esc(formatBRL(totals.total_cents))}</div></td>
<td style="width:8px"></td>
<td style="width:50%;padding:12px;background:#f1f5f9;border-radius:8px"><div style="font-size:12px;color:#475569">Público total</div><div style="font-size:22px;font-weight:600">${esc(fmtInt(s.attendance_total))}</div></td>
</tr></table>
<h3 style="font-size:13px;text-transform:uppercase;letter-spacing:.04em;color:#64748b;margin:0 0 4px">Público</h3>
<table role="presentation" style="width:100%;border-collapse:collapse;font-size:14px;border-bottom:1px solid #e2e8f0;margin-bottom:18px">
${people.map((p) => row(p.label, p.value === undefined ? "não contado" : fmtInt(p.value))).join("")}
${row("Público total", fmtInt(s.attendance_total), true)}
</table>
<h3 style="font-size:13px;text-transform:uppercase;letter-spacing:.04em;color:#64748b;margin:0 0 8px">Dízimos e ofertas</h3>
<pre style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:14px;font-family:Consolas,Menlo,monospace;font-size:13px;line-height:1.5;white-space:pre-wrap;margin:0 0 14px">${esc(report)}</pre>
<table role="presentation" style="width:100%;border-collapse:collapse;font-size:14px">
${row("Total arrecadado", formatBRL(totals.total_cents), true)}
${row("Valor por pessoa", perPerson)}
${i.count.counted_by ? row("Contado / conferido por", i.count.counted_by) : ""}
${i.count.notes ? row("Observações", i.count.notes) : ""}
${i.launchedBy ? row("Lançado por", i.launchedBy) : ""}
</table>
${i.url ? `<p style="margin:20px 0 0"><a href="${esc(i.url)}" style="display:inline-block;background:${c600};color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px;font-size:14px;font-weight:500">Ver no sistema</a></p>` : ""}
</div>
<p style="font-size:12px;color:#94a3b8;margin:16px 4px 0">${esc(i.appName)} · Você recebe este e-mail porque tem o perfil “Receber e-mail de contagem”.</p>
</div></body></html>`;
  return { subject, text, html };
}

/** Validação simples de e-mail para o remetente configurado. */
export const isEmail = (s: string) => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s);
