/**
 * Importação de histórico de cultos a partir de CSV.
 * Aceita o MODELO do sistema e também a exportação do Google Forms
 * ("Relatório do culto (respostas)"). Funções puras: usadas pela API e pelos testes.
 */
import { WEEKDAYS } from "./dates";
import type { Metric, Schedule, ServiceType } from "./types";

export const IMPORT_MAX_ROWS = 5000;

/** Normaliza texto para comparação: sem acento, minúsculo, espaços simples. */
export const norm = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/* ------------------------------------------------------------------ */
/* Colunas                                                            */
/* ------------------------------------------------------------------ */

type FieldKey = "date" | "time" | "service" | "event" | "responsible" | "notes" | "submittedAt" | "weekday";

/** Cabeçalhos aceitos para cada campo (já normalizados). */
const FIELD_ALIASES: Record<FieldKey, string[]> = {
  date: ["data", "data do culto", "qual a data do culto"],
  time: ["horario", "hora", "horario do culto", "qual o horario do culto?", "qual o horario do culto"],
  service: ["culto", "tipo de culto", "qual culto"],
  event: ["evento", "evento / tema", "tema"],
  responsible: ["responsavel", "responsavel pela contagem", "nome do voluntario", "voluntario"],
  notes: ["observacoes", "observacao", "obs"],
  submittedAt: ["carimbo de data/hora", "data de envio"],
  weekday: ["dia", "dia da semana", "qual o dia do culto"],
};

/** Cabeçalhos da planilha antiga (Google Forms) -> chave da métrica. */
const LEGACY_METRIC_HEADERS: Record<string, string> = {
  "quantidade pessoas no templo": "pessoas_templo",
  "quantidade voluntarios": "voluntarios",
  "quantidade criancas": "criancas",
  "numero de pessoas consolidadas": "consolidados",
  "numero de carros estacionados": "carros",
  "numero de motos estacionados": "motos",
  "numero de visitantes": "visitantes",
};

/** Colunas do modelo oficial, na ordem. */
export function templateHeaders(metrics: Pick<Metric, "label" | "active" | "sort_order">[]): string[] {
  return [
    "Data",
    "Horário",
    "Culto",
    "Evento",
    "Responsável",
    "Observações",
    ...metrics.filter((m) => m.active).sort((a, b) => a.sort_order - b.sort_order).map((m) => m.label),
  ];
}

/** Gera o arquivo modelo (separador ";", compatível com o Excel em português). */
export function buildTemplateCsv(metrics: Metric[], serviceTypes: Pick<ServiceType, "name" | "active">[]): string {
  const headers = templateHeaders(metrics);
  const active = metrics.filter((m) => m.active).sort((a, b) => a.sort_order - b.sort_order);
  const types = serviceTypes.filter((t) => t.active).map((t) => t.name);
  const example = (date: string, time: string, culto: string, evento: string, obs: string, base: number) => [
    date, time, culto, evento, "Nome de quem contou", obs,
    ...active.map((m) => {
      const pos = active.filter((x) => x.category === m.category).indexOf(m);
      const ratios = m.category === "veiculos" ? [0.4, 0.06] : m.category === "pessoas" ? [1, 0.2, 0.15, 0.05, 0.02] : [0.1];
      return Math.round(base * (ratios[pos] ?? 0.02));
    }),
  ];
  const rows = [
    headers,
    example("05/01/2025", "10:00", types[0] ?? "Culto Família", "", "", 120),
    example("08/01/2025", "20:00", types[1] ?? types[0] ?? "Culto Fé", "", "Chuva forte", 60),
    example("12/01/2025", "18:00", types[0] ?? "Culto Família", "Santa Ceia", "", 180),
  ];
  const esc = (v: unknown) => {
    const s = String(v ?? "");
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "\uFEFF" + rows.map((r) => r.map(esc).join(";")).join("\r\n") + "\r\n";
}

/* ------------------------------------------------------------------ */
/* Leitura                                                            */
/* ------------------------------------------------------------------ */

/** Parser CSV (RFC 4180). Detecta o separador ("," ";" ou tab) pela primeira linha. */
export function parseCsv(text: string): { headers: string[]; rows: string[][] } {
  const src = text.replace(/^\uFEFF/, "");
  const first = src.split(/\r?\n/, 1)[0] ?? "";
  const count = (ch: string) => first.split(ch).length - 1;
  const sep = [";", ",", "\t"].reduce((best, ch) => (count(ch) > count(best) ? ch : best), ",");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  const nonEmpty = rows.filter((r) => r.some((c) => c.trim() !== ""));
  const [headers = [], ...data] = nonEmpty;
  return { headers: headers.map((h) => h.trim()), rows: data.map((r) => r.map((c) => c.trim())) };
}

/** "25/01/2025", "5/1/2025", "30/092026", "2025-01-25" -> "2025-01-25" (ou null). */
export function parseDate(raw: string): string | null {
  const s = raw.trim();
  let y: number, m: number, d: number;
  let match = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-]?(\d{4})$/);
  if (match) [d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** "18:00:00" -> "18:00", "9:30" -> "09:30", "19h30" -> "19:30", "Outro" -> null */
export function parseTime(raw: string): string | null {
  const m = raw.trim().toLowerCase().match(/^(\d{1,2})(?::|h)(\d{2})?(?::\d{2})?(?:h)?$/);
  if (!m) return null;
  const h = Number(m[1]);
  const mi = m[2] ?? "00";
  if (h > 23 || Number(mi) > 59) return null;
  return `${String(h).padStart(2, "0")}:${mi}`;
}

/**
 * Valor de contagem.  "" -> não contado | "03" -> 3 | "Nenhuma" -> 0 |
 * "Não perguntamos" -> não contado | "abc" -> erro (ignorado)
 */
export function parseCount(raw: string): { value?: number; error?: string } {
  const s = raw.trim();
  if (s === "") return {};
  if (/^\d+$/.test(s)) return { value: Number(s) };
  if (/^\d+[.,]0+$/.test(s)) return { value: Number(s.split(/[.,]/)[0]) };
  const n = norm(s);
  if (/^(nenhum|nenhuma|zero)$/.test(n)) return { value: 0 };
  if (/nao (perguntamos|contamos|contado|informado)|^n\/?a$|^-+$/.test(n)) return {};
  return { error: `valor não numérico "${s}"` };
}

const weekdayOf = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};

const titleCase = (s: string) =>
  s.trim().replace(/\s+/g, " ").toLowerCase()
    .replace(/(^|\s)(\p{L})/gu, (_, sp: string, ch: string) => sp + ch.toUpperCase())
    .replace(/ (De|Da|Do|Dos|Das) /g, (w) => w.toLowerCase());

export function cleanName(raw: string): string | null {
  const s = raw.trim();
  if (!s || /^[.\-_]+$/.test(s)) return null;
  return titleCase(s).slice(0, 120);
}

/* ------------------------------------------------------------------ */
/* Nome do culto                                                      */
/* ------------------------------------------------------------------ */

/** Unifica variações de digitação ("culto fé", "Culto Fé ", "Culto fe" -> "Culto Fé"). */
const SERVICE_RULES: { test: RegExp; type: string; event?: boolean; keepEventIfExtra?: boolean }[] = [
  { test: /^(culto )?(da |de )?fam[ií]lia$/, type: "Culto Família" },
  { test: /^(culto )?(de )?f[eé]( \(.*\))?$/, type: "Culto Fé", keepEventIfExtra: true },
  { test: /^(culto )?crie$/, type: "CRIE" },
  { test: /^(culto )?hero$/, type: "Culto Hero" },
  { test: /^(culto )?worship (night|nigth)$/, type: "Worship Night" },
  { test: /^(culto )?(de )?(santa )?ceia$/, type: "Culto de Ceia" },
  { test: /^conf(\.|er[eê]ncia)?\b.*culto fam[ií]lia/, type: "Culto Família", event: true },
  { test: /^conf(\.|er[eê]ncia)?\b/, type: "Culto Especial", event: true },
  { test: /especial/, type: "Culto Especial", event: true },
];

/** Sem o nome do culto, deduz pelo dia da semana (planilhas antigas). */
const WEEKDAY_FALLBACK: Record<number, string> = { 0: "Culto Família", 1: "CRIE", 3: "Culto Fé", 5: "Culto Hero" };
const DEFAULT_SERVICE = "Culto Especial";

export interface ImportContext {
  metrics: Metric[];
  serviceTypes: Pick<ServiceType, "id" | "name" | "active">[];
  schedules: Pick<Schedule, "service_type_id" | "weekday" | "start_time" | "active">[];
}

interface ServiceResolution {
  name: string;
  id: number | null;
  event: string | null;
  inferred: boolean;
}

export function resolveService(raw: string, date: string, time: string, ctx: ImportContext): ServiceResolution {
  const byName = new Map(ctx.serviceTypes.map((t) => [norm(t.name), t]));
  const found = (name: string) => byName.get(norm(name));
  const original = raw.trim().replace(/\s+/g, " ");

  if (!original) {
    // 1) agenda da sede para aquele dia/horário  2) dia da semana  3) Culto Especial
    const wd = weekdayOf(date);
    const sched = ctx.schedules.find((s) => s.weekday === wd && s.start_time === time);
    const t = sched && ctx.serviceTypes.find((x) => x.id === sched.service_type_id);
    if (t) return { name: t.name, id: t.id, event: null, inferred: true };
    const name = WEEKDAY_FALLBACK[wd] ?? DEFAULT_SERVICE;
    return { name: found(name)?.name ?? name, id: found(name)?.id ?? null, event: null, inferred: true };
  }
  const exact = found(original);
  if (exact) return { name: exact.name, id: exact.id, event: null, inferred: false };
  const n = norm(original);
  for (const rule of SERVICE_RULES) {
    if (rule.test.test(n)) {
      const t = found(rule.type);
      const extra = rule.keepEventIfExtra && original.includes("(");
      return { name: t?.name ?? rule.type, id: t?.id ?? null, event: rule.event || extra ? original.slice(0, 120) : null, inferred: false };
    }
  }
  const name = titleCase(original).slice(0, 80);
  return { name: found(name)?.name ?? name, id: found(name)?.id ?? null, event: null, inferred: false };
}

/* ------------------------------------------------------------------ */
/* Análise                                                            */
/* ------------------------------------------------------------------ */

export interface ImportRecord {
  line: number;
  service_date: string;
  start_time: string;
  service_type_name: string;
  service_type_id: number | null;
  event_name: string | null;
  responsible_name: string | null;
  notes: string | null;
  values: Record<string, number>;
}

export interface LineIssue {
  line: number;
  message: string;
}

export interface ImportAnalysis {
  format: "modelo" | "google-forms";
  totalRows: number;
  records: ImportRecord[];
  columns: { header: string; mappedTo: string | null }[];
  missingRequired: string[];
  errors: LineIssue[]; // linhas descartadas
  warnings: LineIssue[]; // linhas importadas com ajuste
  duplicates: { lines: number[]; slot: string; kept: number; identical: boolean }[];
  newServiceTypes: string[];
  inferredService: number;
  typeCounts: Record<string, number>;
}

export function analyzeImport(csvText: string, ctx: ImportContext, opts: { unknownTime?: string } = {}): ImportAnalysis {
  const unknownTime = opts.unknownTime ?? "00:00";
  const { headers, rows } = parseCsv(csvText);

  // mapeia cada coluna para um campo ou métrica
  const metricByHeader = new Map<string, string>();
  for (const m of ctx.metrics) {
    metricByHeader.set(norm(m.label), m.key);
    metricByHeader.set(norm(m.key), m.key);
  }
  for (const [h, key] of Object.entries(LEGACY_METRIC_HEADERS)) {
    if (ctx.metrics.some((m) => m.key === key)) metricByHeader.set(h, key);
  }
  const fieldIndex: Partial<Record<FieldKey, number>> = {};
  const metricIndex: [number, string][] = [];
  const columns = headers.map((header, i) => {
    const h = norm(header);
    for (const [field, aliases] of Object.entries(FIELD_ALIASES) as [FieldKey, string[]][]) {
      if (aliases.includes(h) && fieldIndex[field] === undefined) {
        fieldIndex[field] = i;
        return { header, mappedTo: `campo:${field}` };
      }
    }
    const key = metricByHeader.get(h);
    if (key && !metricIndex.some(([, k]) => k === key)) {
      metricIndex.push([i, key]);
      return { header, mappedTo: `metrica:${key}` };
    }
    return { header, mappedTo: null };
  });
  const format: ImportAnalysis["format"] = headers.some((h) => norm(h) === "qual a data do culto") ? "google-forms" : "modelo";

  const analysis: ImportAnalysis = {
    format,
    totalRows: rows.length,
    records: [],
    columns,
    missingRequired: [],
    errors: [],
    warnings: [],
    duplicates: [],
    newServiceTypes: [],
    inferredService: 0,
    typeCounts: {},
  };
  if (fieldIndex.date === undefined) analysis.missingRequired.push("Data");
  if (fieldIndex.time === undefined) analysis.missingRequired.push("Horário");
  const required = ctx.metrics.filter((m) => m.active && m.required);
  for (const m of required) if (!metricIndex.some(([, k]) => k === m.key)) analysis.missingRequired.push(m.label);
  if (metricIndex.length === 0) analysis.missingRequired.push("ao menos uma coluna de contagem");
  if (analysis.missingRequired.length) return analysis;
  if (rows.length > IMPORT_MAX_ROWS) {
    analysis.errors.push({ line: 0, message: `O arquivo tem ${rows.length} linhas; o limite por importação é ${IMPORT_MAX_ROWS}. Divida o arquivo.` });
    return analysis;
  }

  const get = (row: string[], f: FieldKey) => (fieldIndex[f] === undefined ? "" : (row[fieldIndex[f]!] ?? ""));
  const bySlot = new Map<string, ImportRecord & { submittedAt: string }>();
  const newTypes = new Set<string>();

  rows.forEach((row, idx) => {
    const line = idx + 2; // linha 1 = cabeçalho
    const rawDate = get(row, "date");
    const date = parseDate(rawDate);
    if (!date) {
      analysis.errors.push({ line, message: rawDate ? `data inválida "${rawDate}" (use DD/MM/AAAA)` : "data em branco" });
      return;
    }
    const rawTime = get(row, "time");
    let time = parseTime(rawTime);
    const notes: string[] = [];
    if (!time) {
      analysis.warnings.push({ line, message: `horário "${rawTime || "(vazio)"}" não reconhecido; usado ${unknownTime}` });
      notes.push(`Horário informado no arquivo: ${rawTime || "(vazio)"}`);
      time = unknownTime;
    }
    const values: Record<string, number> = {};
    for (const [i, key] of metricIndex) {
      const { value, error } = parseCount(row[i] ?? "");
      if (error) analysis.warnings.push({ line, message: `${headers[i]}: ${error} — deixado como não contado` });
      if (value !== undefined) values[key] = value;
    }
    const missing = required.filter((m) => values[m.key] === undefined);
    if (missing.length) {
      analysis.errors.push({ line, message: `sem "${missing.map((m) => m.label).join('", "')}" (obrigatório)` });
      return;
    }
    if (Object.keys(values).length === 0) {
      analysis.errors.push({ line, message: "nenhuma contagem preenchida" });
      return;
    }
    const svc = resolveService(get(row, "service"), date, time, ctx);
    if (svc.inferred) analysis.inferredService++;
    if (svc.id === null) newTypes.add(svc.name);

    const typedDay = get(row, "weekday");
    if (typedDay && norm(typedDay) !== "outro") {
      const wd = weekdayOf(date);
      if (!norm(WEEKDAYS[wd]).startsWith(norm(typedDay).slice(0, 3))) {
        analysis.warnings.push({ line, message: `dia "${typedDay}" não confere com a data ${rawDate} (${WEEKDAYS[wd]}); vale a data` });
        notes.push(`Arquivo indicava "${typedDay}", mas ${rawDate} é ${WEEKDAYS[wd].toLowerCase()}`);
      }
    }
    const userNotes = get(row, "notes").trim();
    if (userNotes) notes.unshift(userNotes);
    const event = get(row, "event").trim() || svc.event;

    const submittedRaw = get(row, "submittedAt").match(/^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2}):(\d{2})$/);
    const rec = {
      line,
      service_date: date,
      start_time: time,
      service_type_name: svc.name,
      service_type_id: svc.id,
      event_name: event ? event.slice(0, 120) : null,
      responsible_name: cleanName(get(row, "responsible")),
      notes: notes.length ? notes.join(". ").slice(0, 1000) : null,
      values,
      submittedAt: submittedRaw ? `${submittedRaw[3]}-${submittedRaw[2]}-${submittedRaw[1]}T${submittedRaw[4]}:${submittedRaw[5]}` : "",
    };
    const slot = `${date}|${time}`;
    const prev = bySlot.get(slot);
    if (prev) {
      // mesmo culto lançado duas vezes: fica o envio mais recente (ou a última linha)
      const keepNew = rec.submittedAt >= prev.submittedAt;
      analysis.duplicates.push({
        lines: [prev.line, line],
        slot,
        kept: keepNew ? line : prev.line,
        identical: JSON.stringify(prev.values) === JSON.stringify(rec.values),
      });
      if (!keepNew) return;
    }
    bySlot.set(slot, rec);
  });

  analysis.records = [...bySlot.values()]
    .map(({ submittedAt: _s, ...r }) => r)
    .sort((a, b) => (a.service_date + a.start_time).localeCompare(b.service_date + b.start_time));
  analysis.newServiceTypes = [...newTypes].filter((n) => analysis.records.some((r) => r.service_type_name === n));
  for (const r of analysis.records) analysis.typeCounts[r.service_type_name] = (analysis.typeCounts[r.service_type_name] ?? 0) + 1;
  return analysis;
}
