/**
 * Módulo financeiro: tipos e regras puras (usadas pela API, pela tela e pelos testes).
 * Todos os valores monetários são inteiros em CENTAVOS.
 */
import { addDays, formatDateBR, WEEKDAYS, weekdayOf } from "./dates";
import { bucketOf, type Grouping } from "./summary";

/* ------------------------------------------------------------------ */
/* Configuração                                                       */
/* ------------------------------------------------------------------ */

export interface Fund {
  id: number;
  name: string;
  color: string;
  sort_order: number;
  active: boolean;
}

export interface Denomination {
  id: number;
  value_cents: number;
  kind: "cedula" | "moeda";
  active: boolean;
}

export interface PaymentMethod {
  id: number;
  name: string;
  sort_order: number;
  active: boolean;
}

export interface FinanceOptions {
  funds: Fund[];
  denominations: Denomination[];
  methods: PaymentMethod[];
}

/* ------------------------------------------------------------------ */
/* Contagem                                                           */
/* ------------------------------------------------------------------ */

export interface CashLine {
  fund_id: number;
  value_cents: number;
  kind: "cedula" | "moeda";
  quantity: number;
}
export interface MethodLine {
  fund_id: number;
  method_id: number;
  quantity: number;
  amount_cents: number;
}
/** Valor total em moedas de um fundo (somado, sem contar moeda por moeda). */
export interface CoinLine {
  fund_id: number;
  amount_cents: number;
}
export interface EnvelopeLine {
  fund_id: number;
  quantity: number;
}

export interface CountInput {
  counted_by?: string | null;
  notes?: string | null;
  cash: CashLine[];
  methods: MethodLine[];
  envelopes: EnvelopeLine[];
  coins?: CoinLine[];
}

/** Culto (registro do módulo de público) ao qual a contagem está vinculada. */
export interface LinkedService {
  record_id: number;
  campus_id: number;
  campus_name: string;
  service_date: string;
  start_time: string;
  service_type_name: string;
  service_type_color: string;
  event_name: string | null;
  attendance_total: number;
}

export interface FinanceCount extends CountInput {
  id: number;
  record_id: number;
  campus_id: number;
  created_by: number | null;
  created_by_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface FundTotals {
  fund_id: number;
  cash_cents: number;
  /** parte do dinheiro informada como "valor total em moedas" */
  coins_cents: number;
  methods_cents: number;
  total_cents: number;
  envelopes: number;
  by_method: Record<number, { quantity: number; amount_cents: number }>;
}

export interface CountTotals {
  cash_cents: number;
  methods_cents: number;
  total_cents: number;
  envelopes: number;
  by_fund: Record<number, FundTotals>;
  by_method: Record<number, { quantity: number; amount_cents: number }>;
}

export function countTotals(c: Pick<CountInput, "cash" | "methods" | "envelopes" | "coins">): CountTotals {
  const t: CountTotals = { cash_cents: 0, methods_cents: 0, total_cents: 0, envelopes: 0, by_fund: {}, by_method: {} };
  const fund = (id: number) =>
    (t.by_fund[id] ??= { fund_id: id, cash_cents: 0, coins_cents: 0, methods_cents: 0, total_cents: 0, envelopes: 0, by_method: {} });
  for (const l of c.cash) {
    const v = l.value_cents * l.quantity;
    fund(l.fund_id).cash_cents += v;
    fund(l.fund_id).total_cents += v;
    t.cash_cents += v;
  }
  for (const l of c.methods) {
    const f = fund(l.fund_id);
    f.methods_cents += l.amount_cents;
    f.total_cents += l.amount_cents;
    const fm = (f.by_method[l.method_id] ??= { quantity: 0, amount_cents: 0 });
    fm.quantity += l.quantity;
    fm.amount_cents += l.amount_cents;
    const m = (t.by_method[l.method_id] ??= { quantity: 0, amount_cents: 0 });
    m.quantity += l.quantity;
    m.amount_cents += l.amount_cents;
    t.methods_cents += l.amount_cents;
  }
  for (const l of c.coins ?? []) {
    const f = fund(l.fund_id);
    f.coins_cents += l.amount_cents;
    f.cash_cents += l.amount_cents;
    f.total_cents += l.amount_cents;
    t.cash_cents += l.amount_cents;
  }
  for (const l of c.envelopes) {
    fund(l.fund_id).envelopes += l.quantity;
    t.envelopes += l.quantity;
  }
  t.total_cents = t.cash_cents + t.methods_cents;
  return t;
}

/* ------------------------------------------------------------------ */
/* Dinheiro                                                           */
/* ------------------------------------------------------------------ */

/** 73800 -> "738,00" ; 123456 -> "1.234,56" */
export function formatMoney(cents: number): string {
  const neg = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const int = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${neg ? "-" : ""}${int},${String(abs % 100).padStart(2, "0")}`;
}

/** 73800 -> "R$ 738,00" */
export const formatBRL = (cents: number) => `R$ ${formatMoney(cents)}`;

/**
 * Interpreta o que a pessoa digitou: "668", "668,00", "1.234,56", "1234.5", "R$ 10".
 * Devolve centavos, ou null se não for um valor válido.
 */
export function parseMoney(raw: string): number | null {
  let s = raw.trim().replace(/^R\$\s*/i, "").replace(/\s/g, "");
  if (s === "") return 0;
  if (!/^\d[\d.,]*$/.test(s)) return null;
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma >= 0) {
    // vírgula é o separador decimal; pontos são milhar
    s = s.replace(/\./g, "").replace(",", ".");
  } else if (lastDot >= 0 && s.length - lastDot - 1 !== 3) {
    // "1234.5" ou "10.50": ponto como decimal
  } else {
    // "1.234" ou "1.234.567": pontos de milhar
    s = s.replace(/\./g, "");
  }
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [int, dec = ""] = s.split(".");
  return Number(int) * 100 + Number(dec.padEnd(2, "0"));
}

/* ------------------------------------------------------------------ */
/* Relatório (texto para WhatsApp)                                    */
/* ------------------------------------------------------------------ */

export function periodOfDay(time: string): string {
  const h = Number(time.slice(0, 2));
  return h < 12 ? "manhã" : h < 18 ? "tarde" : "noite";
}

const upper = (s: string) => s.toLocaleUpperCase("pt-BR");
const lower = (s: string) => s.toLocaleLowerCase("pt-BR");
const joinPt = (items: string[]) =>
  items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} e ${items[items.length - 1]}`;

/**
 * Gera o texto da contagem no formato usado pela igreja (para colar no WhatsApp).
 * Mostra cada fundo que tem algum valor, com todas as cédulas ativas.
 */
export function buildReportText(service: LinkedService, count: Pick<CountInput, "cash" | "methods" | "envelopes" | "coins">, opts: FinanceOptions): string {
  const t = countTotals(count);
  const funds = [...opts.funds].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
  const methods = [...opts.methods].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
  const activeDenoms = opts.denominations.filter((d) => d.active);
  const lines: string[] = [];
  lines.push("*CONTAGEM OFERTAS*");
  lines.push(`*Culto de ${lower(WEEKDAYS[weekdayOf(service.service_date)].replace("-feira", ""))} - ${periodOfDay(service.start_time)} - ${service.start_time}*`);
  lines.push(`- ${formatDateBR(service.service_date)}`);
  if (service.event_name) lines.push(`- ${service.event_name}`);
  lines.push("");
  lines.push(`*${upper(service.campus_name)}*`);

  const usedMethodIds = new Set<number>();
  for (const f of funds) {
    const ft = t.by_fund[f.id];
    const hasCash = count.cash.some((l) => l.fund_id === f.id && l.quantity > 0);
    if (!ft || (ft.total_cents === 0 && ft.envelopes === 0 && !hasCash)) continue;
    lines.push("");
    lines.push(`*${lower(f.name)}*`);
    // todas as cédulas/moedas ativas + as que tiverem quantidade (mesmo se desativadas depois)
    const values = new Map<number, "cedula" | "moeda">();
    for (const d of activeDenoms) values.set(d.value_cents, d.kind);
    for (const l of count.cash) if (l.fund_id === f.id && l.quantity > 0) values.set(l.value_cents, l.kind);
    const rows = [...values.entries()].sort((a, b) => a[0] - b[0]);
    const width = Math.max(...rows.map(([v]) => formatMoney(v).length), 0);
    for (const [v, kind] of rows) {
      const q = count.cash.find((l) => l.fund_id === f.id && l.value_cents === v)?.quantity ?? 0;
      lines.push(`${formatMoney(v).padStart(width, " ")} - ${formatMoney(v * q)} (Quantidade de ${kind === "moeda" ? "moedas" : "cédulas"}: ${q})`);
    }
    if (ft.coins_cents > 0) {
      lines.push("");
      lines.push(`Valor total em moedas: ${formatMoney(ft.coins_cents)}`);
    }
    lines.push("");
    lines.push(`*TOTAL ${upper(f.name)}: ${formatMoney(ft.cash_cents)}*`);
    for (const m of methods) {
      const fm = ft.by_method[m.id];
      if (!fm || (fm.amount_cents === 0 && fm.quantity === 0)) continue;
      usedMethodIds.add(m.id);
      lines.push("");
      lines.push(`Comprovantes ${lower(m.name)}: ${fm.quantity}`);
      lines.push(`*TOTAL ${upper(m.name)}: ${formatMoney(fm.amount_cents)}*`);
    }
    if (ft.envelopes > 0 && funds.filter((x) => t.by_fund[x.id]?.envelopes).length > 1) {
      lines.push(`Envelopes: ${ft.envelopes}`);
    }
  }
  const methodNames = methods.filter((m) => usedMethodIds.has(m.id)).map((m) => lower(m.name));
  lines.push("");
  lines.push(`*Total de ${joinPt(["dinheiro", ...methodNames])}: ${formatMoney(t.total_cents)}*`);
  lines.push("");
  lines.push(`TOTAL ENVELOPES: ${t.envelopes}`);
  return lines.join("\n");
}

/* ------------------------------------------------------------------ */
/* Painel                                                             */
/* ------------------------------------------------------------------ */

/** Linha da lista de cultos com (ou sem) contagem lançada. */
export interface FinanceServiceRow {
  record_id: number;
  service_date: string;
  start_time: string;
  service_type_id: number;
  service_type_name: string;
  service_type_color: string;
  event_name: string | null;
  attendance_total: number;
  count_id: number | null;
  totals: CountTotals | null;
  counted_by: string | null;
}

export interface FinanceSummary {
  period: { from: string; to: string };
  services: number;
  counted: number;
  pending: number;
  total_cents: number;
  previous_total_cents: number | null;
  cash_cents: number;
  methods_cents: number;
  envelopes: number;
  average_per_service_cents: number;
  /** Total arrecadado ÷ público total dos cultos com contagem. */
  per_person_cents: number | null;
  by_fund: { fund_id: number; name: string; color: string; total_cents: number }[];
  by_method: { key: string; name: string; total_cents: number; quantity: number }[];
  series: { bucket: string; total_cents: number; by_fund: Record<number, number>; services: number }[];
  by_service_type: { name: string; color: string; services: number; total_cents: number; average_cents: number; per_person_cents: number | null }[];
}

export function buildFinanceSummary(
  rows: FinanceServiceRow[],
  previousRows: FinanceServiceRow[] | null,
  opts: FinanceOptions,
  period: { from: string; to: string },
  grouping: Grouping,
): FinanceSummary {
  const counted = rows.filter((r) => r.totals);
  const sum = (f: (r: FinanceServiceRow) => number) => counted.reduce((a, r) => a + f(r), 0);
  const total = sum((r) => r.totals!.total_cents);
  const people = sum((r) => r.attendance_total);

  const fundTotals = new Map<number, number>();
  const methodTotals = new Map<number, { total: number; qty: number }>();
  for (const r of counted) {
    for (const [fid, ft] of Object.entries(r.totals!.by_fund)) fundTotals.set(Number(fid), (fundTotals.get(Number(fid)) ?? 0) + ft.total_cents);
    for (const [mid, m] of Object.entries(r.totals!.by_method)) {
      const cur = methodTotals.get(Number(mid)) ?? { total: 0, qty: 0 };
      methodTotals.set(Number(mid), { total: cur.total + m.amount_cents, qty: cur.qty + m.quantity });
    }
  }

  // série temporal com todos os períodos do intervalo (inclusive vazios)
  const buckets = new Map<string, FinanceSummary["series"][number]>();
  for (let d = period.from; d <= period.to; d = addDays(d, 1)) {
    const b = bucketOf(d, grouping);
    if (!buckets.has(b)) buckets.set(b, { bucket: b, total_cents: 0, by_fund: {}, services: 0 });
  }
  for (const r of counted) {
    const s = buckets.get(bucketOf(r.service_date, grouping));
    if (!s) continue;
    s.total_cents += r.totals!.total_cents;
    s.services += 1;
    for (const [fid, ft] of Object.entries(r.totals!.by_fund)) s.by_fund[Number(fid)] = (s.by_fund[Number(fid)] ?? 0) + ft.total_cents;
  }

  const byType = new Map<string, { name: string; color: string; services: number; total: number; people: number }>();
  for (const r of counted) {
    const t = byType.get(r.service_type_name) ?? { name: r.service_type_name, color: r.service_type_color, services: 0, total: 0, people: 0 };
    t.services += 1;
    t.total += r.totals!.total_cents;
    t.people += r.attendance_total;
    byType.set(r.service_type_name, t);
  }

  const prevCounted = previousRows?.filter((r) => r.totals) ?? [];
  return {
    period,
    services: rows.length,
    counted: counted.length,
    pending: rows.length - counted.length,
    total_cents: total,
    previous_total_cents: previousRows ? prevCounted.reduce((a, r) => a + r.totals!.total_cents, 0) : null,
    cash_cents: sum((r) => r.totals!.cash_cents),
    methods_cents: sum((r) => r.totals!.methods_cents),
    envelopes: sum((r) => r.totals!.envelopes),
    average_per_service_cents: counted.length ? Math.round(total / counted.length) : 0,
    per_person_cents: people > 0 ? Math.round(total / people) : null,
    by_fund: opts.funds
      .filter((f) => fundTotals.has(f.id) || f.active)
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((f) => ({ fund_id: f.id, name: f.name, color: f.color, total_cents: fundTotals.get(f.id) ?? 0 })),
    by_method: [
      { key: "cash", name: "Dinheiro", total_cents: sum((r) => r.totals!.cash_cents), quantity: 0 },
      ...opts.methods
        .filter((m) => methodTotals.has(m.id))
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((m) => ({ key: `m${m.id}`, name: m.name, total_cents: methodTotals.get(m.id)!.total, quantity: methodTotals.get(m.id)!.qty })),
    ],
    series: [...buckets.values()],
    by_service_type: [...byType.values()]
      .sort((a, b) => b.total - a.total)
      .map((t) => ({
        name: t.name,
        color: t.color,
        services: t.services,
        total_cents: t.total,
        average_cents: Math.round(t.total / t.services),
        per_person_cents: t.people > 0 ? Math.round(t.total / t.people) : null,
      })),
  };
}
