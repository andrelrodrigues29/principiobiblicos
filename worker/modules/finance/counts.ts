import { Hono, type Context } from "hono";
import { z } from "zod";
import type { AppEnv } from "../../core/env";
import { assertCan, campusFromQuery, getAccess, getUser } from "../../core/auth";
import { badRequest, forbidden, notFound, parseId, parseJson } from "../../core/http";
import { audit } from "../../core/audit";
import { addDays, formatDateBR, isValidIsoDate, todayIso, WEEKDAYS, weekdayOf } from "../../../shared/dates";
import { buildFinanceSummary, countTotals, formatMoney, type FinanceCount } from "../../../shared/finance";
import type { Grouping } from "../../../shared/summary";
import { getLinkedService, loadCountsByRecord, loadOptions, queryServices } from "./repo";
import { sendServiceReport } from "../notifications/service";

export const countRoutes = new Hono<AppEnv>();

/** Janela em que quem lançou pode corrigir a própria contagem sem ter "editar". */
const OWN_EDIT_HOURS = 24;
const MAX_QTY = 100_000;
const MAX_CENTS = 100_000_000_00; // R$ 100 milhões

function readFilter(c: Context<AppEnv>, perm: string) {
  const campusId = campusFromQuery(c, perm);
  const to = c.req.query("to") || todayIso();
  const from = c.req.query("from") || addDays(to, -90);
  if (!isValidIsoDate(from) || !isValidIsoDate(to)) throw badRequest("Período inválido.");
  if (from > to) throw badRequest("A data inicial deve ser anterior à final.");
  const st = c.req.query("service_type_id");
  return { campusId, from, to, serviceTypeId: st ? Number(st) : null };
}

/* ---------------- Cultos do período (com e sem contagem) ---------------- */

countRoutes.get("/services", async (c) => {
  const f = readFilter(c, "finance.view");
  return c.json({ items: await queryServices(c.env.DB, f) });
});

countRoutes.get("/services/export.csv", async (c) => {
  const f = readFilter(c, "finance.export");
  const db = c.env.DB;
  const [rows, opts] = await Promise.all([queryServices(db, f), loadOptions(db)]);
  const funds = opts.funds.filter((fd) => fd.active || rows.some((r) => r.totals?.by_fund[fd.id]));
  const methods = opts.methods.filter((m) => m.active || rows.some((r) => r.totals?.by_method[m.id]));
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const money = (cents: number | undefined) => (cents === undefined ? "" : formatMoney(cents).replace(/\./g, ""));
  const header = [
    "Data", "Dia", "Horário", "Culto", "Evento", "Público total", "Situação",
    ...funds.map((fd) => `Total ${fd.name}`),
    "Dinheiro", "Moedas (valor)", ...methods.flatMap((m) => [`${m.name} (valor)`, `${m.name} (comprovantes)`]),
    "Total arrecadado", "Valor por pessoa", "Envelopes", "Contado por",
  ];
  const lines = [header.map(esc).join(";")];
  for (const r of [...rows].reverse()) {
    const t = r.totals;
    lines.push(
      [
        formatDateBR(r.service_date), WEEKDAYS[weekdayOf(r.service_date)], r.start_time, r.service_type_name, r.event_name,
        r.attendance_total, t ? "Lançado" : "Pendente",
        ...funds.map((fd) => (t ? money(t.by_fund[fd.id]?.total_cents ?? 0) : "")),
        t ? money(t.cash_cents) : "",
        t ? money(Object.values(t.by_fund).reduce((a, f) => a + f.coins_cents, 0)) : "",
        ...methods.flatMap((m) => (t ? [money(t.by_method[m.id]?.amount_cents ?? 0), t.by_method[m.id]?.quantity ?? 0] : ["", ""])),
        t ? money(t.total_cents) : "",
        t && r.attendance_total ? money(Math.round(t.total_cents / r.attendance_total)) : "",
        t ? t.envelopes : "",
        r.counted_by,
      ].map(esc).join(";"),
    );
  }
  await audit(c, { module: "finance", action: "export", campusId: f.campusId, details: f });
  return new Response("\uFEFF" + lines.join("\r\n"), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="dizimos-ofertas_${f.from}_a_${f.to}.csv"`,
    },
  });
});

countRoutes.get("/summary", async (c) => {
  const f = readFilter(c, "finance.view");
  const grouping = (["day", "week", "month"].includes(c.req.query("group") ?? "") ? c.req.query("group") : "week") as Grouping;
  const days = Math.round((Date.parse(f.to) - Date.parse(f.from)) / 86_400_000) + 1;
  const prevTo = addDays(f.from, -1);
  const prevFrom = addDays(prevTo, -(days - 1));
  const db = c.env.DB;
  const [cur, prev, opts] = await Promise.all([
    queryServices(db, f),
    queryServices(db, { ...f, from: prevFrom, to: prevTo }),
    loadOptions(db),
  ]);
  return c.json(buildFinanceSummary(cur, prev, opts, { from: f.from, to: f.to }, grouping));
});

/* ---------------- Contagem de um culto ---------------- */

async function loadService(c: Context<AppEnv>, perm: string) {
  const recordId = parseId(c.req.param("recordId"));
  const service = await getLinkedService(c.env.DB, recordId);
  if (!service) throw notFound("Culto não encontrado. Registre primeiro o público do culto.");
  assertCan(c, perm, service.campus_id);
  const count = (await loadCountsByRecord(c.env.DB, [recordId])).get(recordId) ?? null;
  return { recordId, service, count };
}

countRoutes.get("/records/:recordId", async (c) => {
  const { service, count } = await loadService(c, "finance.view");
  return c.json({ service, count });
});

const qty = z.number().int("Use números inteiros.").min(0, "Valores não podem ser negativos.").max(MAX_QTY, "Quantidade muito alta.");
const countSchema = z.object({
  counted_by: z.string().trim().max(200).nullish(),
  notes: z.string().trim().max(1000).nullish(),
  cash: z.array(z.object({ fund_id: z.number().int().positive(), value_cents: z.number().int().positive(), quantity: qty })).max(500),
  methods: z
    .array(
      z.object({
        fund_id: z.number().int().positive(),
        method_id: z.number().int().positive(),
        quantity: qty,
        amount_cents: z.number().int().min(0, "Valores não podem ser negativos.").max(MAX_CENTS, "Valor muito alto."),
      }),
    )
    .max(200),
  envelopes: z.array(z.object({ fund_id: z.number().int().positive(), quantity: qty })).max(50),
  coins: z
    .array(z.object({ fund_id: z.number().int().positive(), amount_cents: z.number().int().min(0, "Valores não podem ser negativos.").max(MAX_CENTS, "Valor muito alto.") }))
    .max(50)
    .default([]),
});
type CountBody = z.infer<typeof countSchema>;

/** Valida fundos, cédulas e formas de pagamento e devolve as linhas não vazias. */
async function normalize(db: D1Database, body: CountBody, existing: FinanceCount | null) {
  const opts = await loadOptions(db);
  const funds = new Map(opts.funds.map((f) => [f.id, f]));
  const methods = new Map(opts.methods.map((m) => [m.id, m]));
  const denoms = new Map(opts.denominations.map((d) => [d.value_cents, d]));
  // linhas que já estavam na contagem continuam válidas mesmo se o item foi desativado depois
  const had = {
    fund: new Set(existing ? [...existing.cash, ...existing.methods, ...existing.envelopes, ...(existing.coins ?? [])].map((l) => l.fund_id) : []),
    method: new Set(existing?.methods.map((l) => l.method_id) ?? []),
    denom: new Map(existing?.cash.map((l) => [l.value_cents, l.kind]) ?? []),
  };
  const checkFund = (id: number) => {
    const f = funds.get(id);
    if (!f || (!f.active && !had.fund.has(id))) throw badRequest("Fundo inválido ou inativo.");
  };
  const seen = new Set<string>();
  const once = (key: string) => {
    if (seen.has(key)) throw badRequest("Há itens repetidos na contagem.");
    seen.add(key);
  };
  const cash = body.cash
    .filter((l) => l.quantity > 0)
    .map((l) => {
      checkFund(l.fund_id);
      once(`c${l.fund_id}:${l.value_cents}`);
      const d = denoms.get(l.value_cents);
      const kind = d && (d.active || had.denom.has(l.value_cents)) ? d.kind : had.denom.get(l.value_cents);
      if (!kind) throw badRequest(`Cédula/moeda de ${formatMoney(l.value_cents)} não está cadastrada.`);
      return { ...l, kind };
    });
  const methodLines = body.methods
    .filter((l) => l.quantity > 0 || l.amount_cents > 0)
    .map((l) => {
      checkFund(l.fund_id);
      once(`m${l.fund_id}:${l.method_id}`);
      const m = methods.get(l.method_id);
      if (!m || (!m.active && !had.method.has(l.method_id))) throw badRequest("Forma de pagamento inválida ou inativa.");
      if (l.quantity > 0 && l.amount_cents === 0) throw badRequest(`Informe o valor total de ${m.name} (há ${l.quantity} comprovante(s)).`);
      return l;
    });
  const envelopes = body.envelopes
    .filter((l) => l.quantity > 0)
    .map((l) => {
      checkFund(l.fund_id);
      once(`e${l.fund_id}`);
      return l;
    });
  const coins = body.coins
    .filter((l) => l.amount_cents > 0)
    .map((l) => {
      checkFund(l.fund_id);
      once(`o${l.fund_id}`);
      return l;
    });
  if (!cash.length && !methodLines.length && !envelopes.length && !coins.length) throw badRequest("Preencha ao menos um valor da contagem.");
  return { cash, methods: methodLines, envelopes, coins };
}

function lineStatements(db: D1Database, countId: number, lines: Awaited<ReturnType<typeof normalize>>) {
  return [
    db.prepare(`DELETE FROM fin_count_cash WHERE count_id = ?`).bind(countId),
    db.prepare(`DELETE FROM fin_count_methods WHERE count_id = ?`).bind(countId),
    db.prepare(`DELETE FROM fin_count_envelopes WHERE count_id = ?`).bind(countId),
    db.prepare(`DELETE FROM fin_count_coins WHERE count_id = ?`).bind(countId),
    ...lines.coins.map((l) =>
      db.prepare(`INSERT INTO fin_count_coins (count_id, fund_id, amount_cents) VALUES (?, ?, ?)`).bind(countId, l.fund_id, l.amount_cents),
    ),
    ...lines.cash.map((l) =>
      db.prepare(`INSERT INTO fin_count_cash (count_id, fund_id, value_cents, kind, quantity) VALUES (?, ?, ?, ?, ?)`)
        .bind(countId, l.fund_id, l.value_cents, l.kind, l.quantity),
    ),
    ...lines.methods.map((l) =>
      db.prepare(`INSERT INTO fin_count_methods (count_id, fund_id, method_id, quantity, amount_cents) VALUES (?, ?, ?, ?, ?)`)
        .bind(countId, l.fund_id, l.method_id, l.quantity, l.amount_cents),
    ),
    ...lines.envelopes.map((l) =>
      db.prepare(`INSERT INTO fin_count_envelopes (count_id, fund_id, quantity) VALUES (?, ?, ?)`).bind(countId, l.fund_id, l.quantity),
    ),
  ];
}

/** Quem tem "editar" altera qualquer contagem; quem lançou pode corrigir a própria por 24h. */
function assertCanModify(c: Context<AppEnv>, count: FinanceCount) {
  const access = getAccess(c);
  if (access.can("finance.edit", count.campus_id)) return;
  const own =
    count.created_by === getUser(c).id &&
    access.can("finance.create", count.campus_id) &&
    Date.now() - Date.parse(count.created_at.replace(" ", "T") + "Z") < OWN_EDIT_HOURS * 3_600_000;
  if (!own) throw forbidden(`Você só pode corrigir as suas próprias contagens em até ${OWN_EDIT_HOURS}h.`);
}

countRoutes.put("/records/:recordId", async (c) => {
  const { recordId, service, count } = await loadService(c, "finance.view");
  if (count) assertCanModify(c, count);
  else assertCan(c, "finance.create", service.campus_id);
  const body = await parseJson(c, countSchema);
  const db = c.env.DB;
  const lines = await normalize(db, body, count);
  const user = getUser(c);
  let countId: number;
  if (count) {
    countId = count.id;
    await db.batch([
      db.prepare(`UPDATE fin_counts SET counted_by = ?, notes = ?, updated_by = ?, updated_at = datetime('now') WHERE id = ?`)
        .bind(body.counted_by || null, body.notes || null, user.id, countId),
      ...lineStatements(db, countId, lines),
    ]);
  } else {
    const row = await db
      .prepare(
        `INSERT INTO fin_counts (record_id, campus_id, counted_by, notes, created_by, updated_by)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (record_id) DO NOTHING RETURNING id`,
      )
      .bind(recordId, service.campus_id, body.counted_by || user.name, body.notes || null, user.id, user.id)
      .first<{ id: number }>();
    if (!row) throw badRequest("Outra pessoa acabou de lançar a contagem deste culto. Recarregue a página.");
    countId = row.id;
    await db.batch(lineStatements(db, countId, lines));
  }
  const saved = (await loadCountsByRecord(db, [recordId])).get(recordId)!;
  await audit(c, {
    module: "finance",
    action: count ? "update" : "create",
    entity: "count",
    entityId: countId,
    campusId: service.campus_id,
    details: {
      culto: `${formatDateBR(service.service_date)} ${service.start_time} ${service.service_type_name}`,
      ...(count ? { before: { ...countTotals(count), lines: count } } : {}),
      after: { total_cents: countTotals(saved).total_cents, lines },
    },
  });
  // relatório por e-mail para quem tem "Receber e-mail de contagem" (correções vão marcadas)
  const notified = await sendServiceReport(c, recordId, !!count).catch(() => 0);
  return c.json({ service, count: saved, notified }, count ? 200 : 201);
});

countRoutes.delete("/records/:recordId", async (c) => {
  const { service, count } = await loadService(c, "finance.delete");
  if (!count) throw notFound("Este culto não tem contagem lançada.");
  await c.env.DB.prepare(`DELETE FROM fin_counts WHERE id = ?`).bind(count.id).run();
  await audit(c, {
    module: "finance",
    action: "delete",
    entity: "count",
    entityId: count.id,
    campusId: service.campus_id,
    details: { culto: `${formatDateBR(service.service_date)} ${service.start_time} ${service.service_type_name}`, count },
  });
  return c.json({ ok: true });
});
