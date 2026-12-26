/**
 * Módulo de relatórios — tipos e regras compartilhados (Worker + front-end).
 *
 * Um relatório é uma DEFINIÇÃO (JSON) aplicada a uma FONTE DE DADOS.
 * Cada módulo do sistema publica suas fontes (ex.: "Cultos — público",
 * "Contagens de ofertas"); o construtor de relatórios é genérico e funciona
 * com qualquer fonte nova, sem mudar nada aqui.
 */
import { z } from "zod";
import { WEEKDAYS } from "./dates";

// ---------------------------------------------------------------------------
// Fontes de dados (metadados que o servidor envia ao front-end)
// ---------------------------------------------------------------------------

export type FieldType = "text" | "number" | "money" | "date" | "time" | "boolean";
export type FieldRole = "dimension" | "measure";
export type Agg = "sum" | "avg" | "min" | "max" | "count" | "count_distinct";
export type DateBucket = "day" | "week" | "month" | "quarter" | "year" | "weekday" | "monthname";

export interface FieldMeta {
  key: string;
  label: string;
  type: FieldType;
  role: FieldRole;
  /** Agrupamento por "categoria" no seletor de campos (ex.: "Culto", "Público"). */
  group?: string;
  description?: string;
  /** Agregação sugerida quando o campo entra num relatório agrupado. */
  defaultAgg?: Agg;
  /** Valores possíveis conhecidos (para filtros de lista). Se ausente, o front busca /values. */
  options?: string[];
}

export interface SourceMeta {
  id: string;
  label: string;
  module: string;
  moduleLabel: string;
  description: string;
  /** Campo de data usado pelo filtro de período (ausente = fonte sem período). */
  dateField: string | null;
  /** A fonte é separada por sede (filtro de sede se aplica). */
  campusScoped: boolean;
  fields: FieldMeta[];
}

// ---------------------------------------------------------------------------
// Definição de um relatório
// ---------------------------------------------------------------------------

export const AGGS: { value: Agg; label: string; numeric: boolean }[] = [
  { value: "sum", label: "Soma", numeric: true },
  { value: "avg", label: "Média", numeric: true },
  { value: "min", label: "Mínimo", numeric: true },
  { value: "max", label: "Máximo", numeric: true },
  { value: "count", label: "Contagem", numeric: false },
  { value: "count_distinct", label: "Contagem de distintos", numeric: false },
];

export const DATE_BUCKETS: { value: DateBucket; label: string }[] = [
  { value: "day", label: "Dia" },
  { value: "week", label: "Semana" },
  { value: "month", label: "Mês" },
  { value: "quarter", label: "Trimestre" },
  { value: "year", label: "Ano" },
  { value: "weekday", label: "Dia da semana" },
  { value: "monthname", label: "Mês do ano (jan–dez)" },
];

/** Título curto de uma coluna de data agrupada. */
export const BUCKET_COLUMN_LABEL: Record<DateBucket, string> = {
  day: "Dia", week: "Semana", month: "Mês", quarter: "Trimestre", year: "Ano", weekday: "Dia da semana", monthname: "Mês do ano",
};

export const PERIOD_PRESETS = [
  { value: "this_week", label: "Esta semana" },
  { value: "last_7", label: "Últimos 7 dias" },
  { value: "last_30", label: "Últimos 30 dias" },
  { value: "this_month", label: "Este mês" },
  { value: "last_month", label: "Mês passado" },
  { value: "last_90", label: "Últimos 90 dias" },
  { value: "this_quarter", label: "Este trimestre" },
  { value: "this_year", label: "Este ano" },
  { value: "last_year", label: "Ano passado" },
  { value: "last_12_months", label: "Últimos 12 meses" },
  { value: "all", label: "Todo o período" },
  { value: "custom", label: "Personalizado" },
] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number]["value"];

export const FILTER_OPS = [
  { value: "eq", label: "é igual a", arity: 1 },
  { value: "neq", label: "é diferente de", arity: 1 },
  { value: "in", label: "é um de", arity: "list" },
  { value: "not_in", label: "não é nenhum de", arity: "list" },
  { value: "gt", label: "maior que", arity: 1 },
  { value: "gte", label: "maior ou igual a", arity: 1 },
  { value: "lt", label: "menor que", arity: 1 },
  { value: "lte", label: "menor ou igual a", arity: 1 },
  { value: "between", label: "entre", arity: 2 },
  { value: "contains", label: "contém", arity: 1 },
  { value: "not_contains", label: "não contém", arity: 1 },
  { value: "empty", label: "está vazio", arity: 0 },
  { value: "not_empty", label: "não está vazio", arity: 0 },
] as const;
export type FilterOp = (typeof FILTER_OPS)[number]["value"];

export const VIEW_TYPES = [
  { value: "table", label: "Tabela" },
  { value: "bar", label: "Barras" },
  { value: "stacked", label: "Barras empilhadas" },
  { value: "hbar", label: "Barras horizontais" },
  { value: "line", label: "Linhas" },
  { value: "area", label: "Área" },
  { value: "pie", label: "Pizza / rosca" },
  { value: "kpi", label: "Indicadores (cartões)" },
] as const;
export type ViewType = (typeof VIEW_TYPES)[number]["value"];

export const FORMATS = [
  { value: "auto", label: "Automático" },
  { value: "number", label: "Número" },
  { value: "money", label: "Dinheiro (R$)" },
  { value: "percent", label: "Porcentagem (%)" },
  { value: "text", label: "Texto" },
] as const;
export type ColumnFormat = (typeof FORMATS)[number]["value"];

const id = z.string().regex(/^[a-z0-9_]{1,40}$/i);
const scalar = z.union([z.string().max(200), z.number()]);

export const fieldColumnSchema = z.object({
  id,
  kind: z.literal("field"),
  field: z.string().max(80),
  agg: z.enum(["sum", "avg", "min", "max", "count", "count_distinct"]).nullish(),
  bucket: z.enum(["day", "week", "month", "quarter", "year", "weekday", "monthname"]).nullish(),
  label: z.string().max(80).nullish(),
  format: z.enum(["auto", "number", "money", "percent", "text"]).nullish(),
  decimals: z.number().int().min(0).max(6).nullish(),
  hidden: z.boolean().nullish(),
});
export const formulaColumnSchema = z.object({
  id,
  kind: z.literal("formula"),
  expr: z.string().min(1).max(500),
  label: z.string().min(1).max(80),
  format: z.enum(["auto", "number", "money", "percent", "text"]).nullish(),
  decimals: z.number().int().min(0).max(6).nullish(),
  hidden: z.boolean().nullish(),
});
export const columnSchema = z.discriminatedUnion("kind", [fieldColumnSchema, formulaColumnSchema]);

export const filterSchema = z.object({
  /** "field" = filtra as linhas (antes de agrupar); "column" = filtra o resultado (depois de agrupar). */
  target: z.enum(["field", "column"]).default("field"),
  ref: z.string().max(80),
  op: z.enum(["eq", "neq", "in", "not_in", "gt", "gte", "lt", "lte", "between", "contains", "not_contains", "empty", "not_empty"]),
  value: scalar.nullish(),
  value2: scalar.nullish(),
  values: z.array(scalar).max(500).nullish(),
});

export const periodSchema = z.object({
  preset: z.enum(PERIOD_PRESETS.map((p) => p.value) as [PeriodPreset, ...PeriodPreset[]]),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
});

export const viewSchema = z.object({
  type: z.enum(VIEW_TYPES.map((v) => v.value) as [ViewType, ...ViewType[]]),
  /** Coluna do eixo X / categorias (dimensão). */
  x: z.string().max(40).nullish(),
  /** Segunda dimensão que vira séries (uma cor por valor). */
  series: z.string().max(40).nullish(),
  /** Colunas numéricas exibidas. Vazio = todas as numéricas. */
  measures: z.array(z.string().max(40)).max(20).nullish(),
  /** Mostrar a tabela abaixo do gráfico. */
  showTable: z.boolean().nullish(),
});

export const definitionSchema = z.object({
  source: z.string().max(80),
  /** grouped = agrupa e resume (soma, média...); rows = lista linha a linha. */
  mode: z.enum(["grouped", "rows"]),
  period: periodSchema,
  /** null = todas as sedes que o usuário pode ver. */
  campusIds: z.array(z.number().int().positive()).max(200).nullish(),
  columns: z.array(columnSchema).min(1).max(40),
  filters: z.array(filterSchema).max(30).default([]),
  sort: z.array(z.object({ column: z.string().max(40), dir: z.enum(["asc", "desc"]) })).max(5).default([]),
  limit: z.number().int().min(1).max(5000).nullish(),
  totals: z.boolean().default(true),
  view: viewSchema,
});

export type FieldColumn = z.infer<typeof fieldColumnSchema>;
export type FormulaColumn = z.infer<typeof formulaColumnSchema>;
export type ReportColumn = z.infer<typeof columnSchema>;
export type ReportFilter = z.infer<typeof filterSchema>;
export type ReportPeriod = z.infer<typeof periodSchema>;
export type ReportView = z.infer<typeof viewSchema>;
export type ReportDefinition = z.infer<typeof definitionSchema>;

export const REPORT_MAX_ROWS = 5000;

// ---------------------------------------------------------------------------
// Resultado
// ---------------------------------------------------------------------------

export type CellValue = string | number | null;

export interface ResultColumn {
  id: string;
  label: string;
  /** Tipo do valor (para formatar e exportar). */
  type: FieldType | "percent";
  role: FieldRole | "formula";
  format: ColumnFormat;
  decimals: number | null;
  hidden: boolean;
  /** Agrupamento de data aplicado (valores brutos, ex.: "2026-03" para mês). */
  bucket: DateBucket | null;
}

export interface ReportResult {
  columns: ResultColumn[];
  rows: CellValue[][];
  totals: CellValue[] | null;
  truncated: boolean;
  period: { from: string | null; to: string | null; label: string };
  campuses: string[];
  generatedAt: string;
  warnings: string[];
}

export interface SavedReport {
  id: number;
  name: string;
  description: string | null;
  source: string;
  definition: ReportDefinition;
  visibility: "private" | "shared";
  is_template: boolean;
  created_by: number | null;
  created_by_name: string | null;
  updated_at: string;
  can_edit: boolean;
}

// ---------------------------------------------------------------------------
// Período
// ---------------------------------------------------------------------------

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const parseIso = (s: string) => new Date(`${s}T00:00:00Z`);

/** Converte o período em datas (inclusive). `today` no formato AAAA-MM-DD. */
export function resolvePeriod(p: ReportPeriod, today: string): { from: string | null; to: string | null; label: string } {
  const t = parseIso(today);
  const y = t.getUTCFullYear();
  const m = t.getUTCMonth();
  const label = PERIOD_PRESETS.find((x) => x.value === p.preset)?.label ?? "";
  const back = (days: number) => iso(new Date(t.getTime() - days * 86400000));
  switch (p.preset) {
    case "this_week": {
      const dow = (t.getUTCDay() + 6) % 7; // segunda = 0
      return { from: back(dow), to: today, label };
    }
    case "last_7":
      return { from: back(6), to: today, label };
    case "last_30":
      return { from: back(29), to: today, label };
    case "last_90":
      return { from: back(89), to: today, label };
    case "this_month":
      return { from: iso(new Date(Date.UTC(y, m, 1))), to: today, label };
    case "last_month":
      return { from: iso(new Date(Date.UTC(y, m - 1, 1))), to: iso(new Date(Date.UTC(y, m, 0))), label };
    case "this_quarter":
      return { from: iso(new Date(Date.UTC(y, m - (m % 3), 1))), to: today, label };
    case "this_year":
      return { from: `${y}-01-01`, to: today, label };
    case "last_year":
      return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31`, label };
    case "last_12_months":
      return { from: iso(new Date(Date.UTC(y, m - 11, 1))), to: today, label };
    case "all":
      return { from: null, to: null, label };
    case "custom": {
      const from = p.from ?? null;
      const to = p.to ?? null;
      const br = (s: string) => s.split("-").reverse().join("/");
      return { from, to, label: from && to ? `${br(from)} a ${br(to)}` : from ? `a partir de ${br(from)}` : to ? `até ${br(to)}` : "Todo o período" };
    }
  }
}

// ---------------------------------------------------------------------------
// Fórmulas: [Coluna A] / [Coluna B] * 100
// Operadores + - * / ( ), números e funções: round(x, n), abs(x), min(a, b, ...),
// max(a, b, ...), coalesce(a, b, ...), if(cond, a, b) com comparações > < >= <= = <>.
// Divisão por zero e valores vazios resultam em vazio.
// ---------------------------------------------------------------------------

type Tok =
  | { t: "num"; v: number }
  | { t: "ref"; v: string }
  | { t: "id"; v: string }
  | { t: "op"; v: string }
  | { t: "(" }
  | { t: ")" }
  | { t: "," };

function tokenize(expr: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === "[") {
      const end = expr.indexOf("]", i);
      if (end < 0) throw new Error("Falta fechar o colchete ]");
      out.push({ t: "ref", v: expr.slice(i + 1, end).trim() });
      i = end + 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let j = i;
      while (j < expr.length && /[0-9.,]/.test(expr[j]) && !(expr[j] === "," && !/[0-9]/.test(expr[j + 1] ?? ""))) j++;
      // aceita vírgula decimal (1,5) quando não é separador de argumentos
      const raw = expr.slice(i, j);
      const n = Number(raw.includes(",") && !raw.includes(".") ? raw.replace(",", ".") : raw.replace(/,/g, ""));
      if (!Number.isFinite(n)) throw new Error(`Número inválido: ${raw}`);
      out.push({ t: "num", v: n });
      i = j;
      continue;
    }
    if (/[a-z_]/i.test(ch)) {
      let j = i;
      while (j < expr.length && /[a-z_0-9]/i.test(expr[j])) j++;
      out.push({ t: "id", v: expr.slice(i, j).toLowerCase() });
      i = j;
      continue;
    }
    const two = expr.slice(i, i + 2);
    if ([">=", "<=", "<>", "!="].includes(two)) { out.push({ t: "op", v: two === "!=" ? "<>" : two }); i += 2; continue; }
    if ("+-*/><=".includes(ch)) { out.push({ t: "op", v: ch }); i++; continue; }
    if (ch === "(") { out.push({ t: "(" }); i++; continue; }
    if (ch === ")") { out.push({ t: ")" }); i++; continue; }
    if (ch === ",") { out.push({ t: "," }); i++; continue; }
    if (ch === ";") { out.push({ t: "," }); i++; continue; }
    throw new Error(`Caractere inesperado: ${ch}`);
  }
  return out;
}

export type Node =
  | { k: "num"; v: number }
  | { k: "ref"; v: string }
  | { k: "neg"; a: Node }
  | { k: "bin"; op: string; a: Node; b: Node }
  | { k: "fn"; name: string; args: Node[] };

const FUNCS = new Set(["round", "abs", "min", "max", "coalesce", "if"]);

/** Converte a fórmula em árvore. Lança Error com mensagem amigável se for inválida. */
export function parseFormula(expr: string): Node {
  const toks = tokenize(expr);
  let p = 0;
  const peek = () => toks[p];
  const take = () => toks[p++];
  const expectTok = (t: Tok["t"]) => {
    const x = take();
    if (!x || x.t !== t) throw new Error(t === ")" ? "Falta fechar o parêntese )" : "Fórmula incompleta");
  };
  function cmp(): Node {
    let a = add();
    while (peek()?.t === "op" && [">", "<", ">=", "<=", "=", "<>"].includes((peek() as { v: string }).v)) {
      const op = (take() as { v: string }).v;
      a = { k: "bin", op, a, b: add() };
    }
    return a;
  }
  function add(): Node {
    let a = mul();
    while (peek()?.t === "op" && ["+", "-"].includes((peek() as { v: string }).v)) {
      const op = (take() as { v: string }).v;
      a = { k: "bin", op, a, b: mul() };
    }
    return a;
  }
  function mul(): Node {
    let a = unary();
    while (peek()?.t === "op" && ["*", "/"].includes((peek() as { v: string }).v)) {
      const op = (take() as { v: string }).v;
      a = { k: "bin", op, a, b: unary() };
    }
    return a;
  }
  function unary(): Node {
    const x = peek();
    if (x?.t === "op" && x.v === "-") { take(); return { k: "neg", a: unary() }; }
    if (x?.t === "op" && x.v === "+") { take(); return unary(); }
    return atom();
  }
  function atom(): Node {
    const x = take();
    if (!x) throw new Error("Fórmula incompleta");
    if (x.t === "num") return { k: "num", v: x.v };
    if (x.t === "ref") {
      if (!x.v) throw new Error("Referência vazia: use [Nome da coluna]");
      return { k: "ref", v: x.v };
    }
    if (x.t === "(") { const e = cmp(); expectTok(")"); return e; }
    if (x.t === "id") {
      if (!FUNCS.has(x.v)) throw new Error(`Função desconhecida: ${x.v}. Use round, abs, min, max, coalesce ou if — e colunas entre colchetes, ex.: [Total]`);
      expectTok("(");
      const args: Node[] = [];
      if (peek()?.t !== ")") {
        args.push(cmp());
        while (peek()?.t === ",") { take(); args.push(cmp()); }
      }
      expectTok(")");
      if (x.v === "if" && args.length !== 3) throw new Error("if precisa de 3 argumentos: if(condição, se verdadeiro, se falso)");
      if ((x.v === "abs") && args.length !== 1) throw new Error("abs precisa de 1 argumento");
      if (x.v === "round" && (args.length < 1 || args.length > 2)) throw new Error("round(valor, casas)");
      if (["min", "max", "coalesce"].includes(x.v) && !args.length) throw new Error(`${x.v} precisa de argumentos`);
      return { k: "fn", name: x.v, args };
    }
    throw new Error("Fórmula inválida");
  }
  const tree = cmp();
  if (p < toks.length) throw new Error("Fórmula inválida perto do fim");
  return tree;
}

/** Referências [..] usadas na fórmula. */
export function formulaRefs(n: Node, acc: string[] = []): string[] {
  if (n.k === "ref") acc.push(n.v);
  else if (n.k === "neg") formulaRefs(n.a, acc);
  else if (n.k === "bin") { formulaRefs(n.a, acc); formulaRefs(n.b, acc); }
  else if (n.k === "fn") n.args.forEach((a) => formulaRefs(a, acc));
  return acc;
}

export function evalFormula(n: Node, get: (ref: string) => number | null): number | null {
  switch (n.k) {
    case "num": return n.v;
    case "ref": return get(n.v);
    case "neg": { const a = evalFormula(n.a, get); return a === null ? null : -a; }
    case "bin": {
      const a = evalFormula(n.a, get);
      const b = evalFormula(n.b, get);
      if (a === null || b === null) return null;
      switch (n.op) {
        case "+": return a + b;
        case "-": return a - b;
        case "*": return a * b;
        case "/": return b === 0 ? null : a / b;
        case ">": return a > b ? 1 : 0;
        case "<": return a < b ? 1 : 0;
        case ">=": return a >= b ? 1 : 0;
        case "<=": return a <= b ? 1 : 0;
        case "=": return a === b ? 1 : 0;
        case "<>": return a !== b ? 1 : 0;
      }
      return null;
    }
    case "fn": {
      const vals = () => n.args.map((a) => evalFormula(a, get));
      switch (n.name) {
        case "round": {
          const [v, d] = vals();
          if (v === null) return null;
          const f = 10 ** Math.max(0, Math.min(6, Math.trunc(d ?? 0)));
          return Math.round(v * f) / f;
        }
        case "abs": { const [v] = vals(); return v === null ? null : Math.abs(v); }
        case "min": { const v = vals().filter((x): x is number => x !== null); return v.length ? Math.min(...v) : null; }
        case "max": { const v = vals().filter((x): x is number => x !== null); return v.length ? Math.max(...v) : null; }
        case "coalesce": { for (const a of n.args) { const v = evalFormula(a, get); if (v !== null) return v; } return null; }
        case "if": {
          const c = evalFormula(n.args[0], get);
          return evalFormula(c ? n.args[1] : n.args[2], get);
        }
      }
      return null;
    }
  }
}

/**
 * Ordem de avaliação das colunas de fórmula: uma fórmula só é calculada
 * depois das colunas de fórmula que ela referencia, mesmo que elas apareçam
 * depois na definição. Referências a colunas de campo (ou desconhecidas) não
 * entram na ordenação. Retorna null se houver referência circular.
 */
export function formulaEvalOrder<T extends { id: string }>(cols: T[], depsOf: (col: T) => string[]): T[] | null {
  const byId = new Map(cols.map((c) => [c.id, c]));
  const state = new Map<string, "visiting" | "done">();
  const ordered: T[] = [];
  const visit = (col: T): boolean => {
    const s = state.get(col.id);
    if (s === "done") return true;
    if (s === "visiting") return false; // ciclo
    state.set(col.id, "visiting");
    for (const depId of depsOf(col)) {
      const dep = byId.get(depId);
      if (dep && !visit(dep)) return false; // inclui autorreferência
    }
    state.set(col.id, "done");
    ordered.push(col);
    return true;
  };
  for (const col of cols) if (!visit(col)) return null;
  return ordered;
}

/**
 * Célula de texto para CSV (separador ;). Além das aspas quando há ;, " ou
 * quebra de linha, neutraliza texto que uma planilha interpretaria como
 * fórmula ao abrir o arquivo (começando com =, +, - ou @, mesmo após
 * espaços/tabulações): prefixa com apóstrofo, que o Excel/Sheets tratam
 * como marcador de texto e não exibem.
 */
export function csvCell(s: string): string {
  const safe = /^[ \t]*[=+\-@]/.test(s) || /^[\t\r]/.test(s) ? `'${s}` : s;
  return /[;"\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

// ---------------------------------------------------------------------------
// Rótulos e formatação
// ---------------------------------------------------------------------------

export const MONTH_NAMES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const MONTH_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** Rótulo padrão de uma coluna de campo. */
export function defaultColumnLabel(col: FieldColumn, field: FieldMeta | undefined, mode: ReportDefinition["mode"]): string {
  const base = field?.label ?? col.field;
  if ((mode === "grouped" && field?.role === "measure") || (mode === "grouped" && col.agg)) {
    const agg = col.agg ?? field?.defaultAgg ?? "sum";
    if (agg === "sum" || agg === field?.defaultAgg) return base;
    if (agg === "count" && field?.role !== "measure") return `Quantidade (${base})`;
    return `${AGGS.find((a) => a.value === agg)?.label} de ${base.toLowerCase()}`;
  }
  if (col.bucket && field?.type === "date" && col.bucket !== "day") return BUCKET_COLUMN_LABEL[col.bucket];
  return base;
}

/** Texto exibido para um valor de dimensão agrupada (ex.: "2026-03" → "mar/2026"). */
export function displayBucket(value: CellValue, bucket: DateBucket | null | undefined): string {
  if (value === null || value === undefined || value === "") return "(vazio)";
  const s = String(value);
  switch (bucket) {
    case "month": { const [y, m] = s.split("-"); return `${MONTH_SHORT[Number(m) - 1]}/${y}`; }
    case "quarter": return s.replace("-T", " · T");
    case "weekday": return WEEKDAYS[Number(s)] ?? s;
    case "monthname": return MONTH_NAMES[Number(s) - 1] ?? s;
    case "week": return `Semana de ${s.split("-").reverse().join("/")}`;
    case "day": return s.split("-").reverse().join("/");
    default: return s;
  }
}

/** Formato efetivo de uma coluna do resultado. */
export function effectiveFormat(c: Pick<ResultColumn, "format" | "type">): Exclude<ColumnFormat, "auto"> | "date" | "time" {
  if (c.format && c.format !== "auto") return c.format;
  if (c.type === "money") return "money";
  if (c.type === "percent") return "percent";
  if (c.type === "number") return "number";
  if (c.type === "date") return "date";
  if (c.type === "time") return "time";
  return "text";
}

export const isNumericColumn = (c: Pick<ResultColumn, "type" | "format">) => {
  const f = effectiveFormat(c);
  return f === "number" || f === "money" || f === "percent";
};

/** Valor formatado para tela/PDF (dinheiro já vem em reais). */
export function formatCell(v: CellValue, c: Pick<ResultColumn, "format" | "type" | "decimals"> & { bucket?: DateBucket | null }): string {
  if (c.bucket) return displayBucket(v, c.bucket);
  if (v === null || v === undefined || v === "") return "";
  const f = effectiveFormat(c);
  if (typeof v === "number") {
    if (f === "money") return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: c.decimals ?? 2, maximumFractionDigits: c.decimals ?? 2 });
    if (f === "percent") return `${v.toLocaleString("pt-BR", { minimumFractionDigits: c.decimals ?? 1, maximumFractionDigits: c.decimals ?? 1 })}%`;
    if (f === "number") {
      const d = c.decimals ?? (Number.isInteger(v) ? 0 : 2);
      return v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
    }
  }
  if (f === "date" && /^\d{4}-\d{2}-\d{2}/.test(String(v))) return String(v).slice(0, 10).split("-").reverse().join("/");
  return String(v);
}

/** Novo id de coluna que não colide com os existentes. */
export function nextColumnId(cols: { id: string }[]): string {
  let i = cols.length + 1;
  const ids = new Set(cols.map((c) => c.id));
  while (ids.has(`c${i}`)) i++;
  return `c${i}`;
}

export function columnLabel(col: ReportColumn, fields: FieldMeta[], mode: ReportDefinition["mode"]): string {
  if (col.kind === "formula") return col.label;
  return col.label?.trim() || defaultColumnLabel(col, fields.find((f) => f.key === col.field), mode);
}
