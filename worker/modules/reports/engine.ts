/**
 * Motor de relatórios: transforma uma definição (JSON) em SQL seguro.
 * Apenas chaves de campos conhecidos, agregações e agrupamentos de uma lista
 * fechada entram no SQL; todos os valores informados pelo usuário vão como
 * parâmetros (?). As sedes são sempre limitadas às permissões do usuário.
 */
import type { Access } from "../../../shared/access";
import { todayIso } from "../../../shared/dates";
import {
  REPORT_MAX_ROWS,
  columnLabel,
  evalFormula,
  formulaEvalOrder,
  formulaRefs,
  parseFormula,
  resolvePeriod,
  type Agg,
  type CellValue,
  type DateBucket,
  type FieldColumn,
  type Node,
  type ReportDefinition,
  type ReportFilter,
  type ReportResult,
  type ResultColumn,
} from "../../../shared/reports";
import { badRequest, forbidden } from "../../core/http";
import type { ReportSource, ServerField } from "./registry";

const AGG_SQL: Record<Agg, (e: string) => string> = {
  sum: (e) => `SUM(${e})`,
  avg: (e) => `AVG(${e})`,
  min: (e) => `MIN(${e})`,
  max: (e) => `MAX(${e})`,
  count: (e) => `COUNT(${e})`,
  count_distinct: (e) => `COUNT(DISTINCT ${e})`,
};

function bucketSql(e: string, b: DateBucket): string {
  switch (b) {
    case "day": return `date(${e})`;
    case "week": return `date(${e}, '-' || ((CAST(strftime('%w', ${e}) AS INTEGER) + 6) % 7) || ' days')`;
    case "month": return `strftime('%Y-%m', ${e})`;
    case "quarter": return `strftime('%Y', ${e}) || '-T' || ((CAST(strftime('%m', ${e}) AS INTEGER) + 2) / 3)`;
    case "year": return `strftime('%Y', ${e})`;
    case "weekday": return `CAST(strftime('%w', ${e}) AS INTEGER)`;
    case "monthname": return `CAST(strftime('%m', ${e}) AS INTEGER)`;
  }
}

interface Compiled {
  col: FieldColumn;
  field: ServerField;
  /** Dimensão (agrupa) ou valor agregado. */
  isDim: boolean;
  agg: Agg | null;
  select: string;
  totalSelect: string | null;
  money: boolean;
}

/** Campo da coluna, com validação amigável. */
function fieldOf(fields: Map<string, ServerField>, key: string): ServerField {
  const f = fields.get(key);
  if (!f) throw badRequest(`O campo "${key}" não existe mais nesta fonte de dados. Edite o relatório e remova-o.`);
  return f;
}

function compileColumn(col: FieldColumn, field: ServerField, mode: ReportDefinition["mode"]): Compiled {
  const bucket = field.type === "date" && col.bucket ? col.bucket : null;
  const base = bucket ? bucketSql(field.sql, bucket) : field.sql;
  const numeric = field.type === "number" || field.type === "money";
  let agg: Agg | null = null;
  let isDim = true;
  if (mode === "grouped" && (field.role === "measure" || col.agg)) {
    agg = col.agg ?? field.defaultAgg ?? (numeric ? "sum" : "count");
    if ((agg === "sum" || agg === "avg") && !numeric) {
      throw badRequest(`"${field.label}" não é numérico: use Contagem, Contagem de distintos, Mínimo ou Máximo.`);
    }
    isDim = false;
  }
  const aggExpr = (a: Agg) => (field.aggSql && a === (field.defaultAgg ?? "sum") ? field.aggSql : AGG_SQL[a](base));
  const select = isDim ? base : aggExpr(agg!);
  // Linha de totais: valores agregados; dimensões ficam vazias.
  let totalSelect: string | null = null;
  if (!isDim) totalSelect = aggExpr(agg!);
  else if (mode === "rows" && field.role === "measure" && numeric) totalSelect = aggExpr(field.defaultAgg ?? "sum");
  const resultIsCount = agg === "count" || agg === "count_distinct";
  return { col, field, isDim, agg, select, totalSelect, money: field.type === "money" && !resultIsCount };
}

/** Condição WHERE de um filtro sobre um campo. */
function filterSql(f: ReportFilter, field: ServerField, params: unknown[]): string {
  const e = field.sql;
  const conv = (v: unknown) => {
    if (v === null || v === undefined || v === "") return null;
    if (field.type === "money" || field.type === "number") {
      const n = typeof v === "number" ? v : Number(String(v).replace(/\./g, "").replace(",", "."));
      if (!Number.isFinite(n)) throw badRequest(`Valor inválido no filtro de "${field.label}".`);
      return field.type === "money" ? Math.round(n * 100) : n;
    }
    return String(v);
  };
  const one = () => {
    const v = conv(f.value);
    if (v === null) throw badRequest(`Informe o valor do filtro de "${field.label}".`);
    params.push(v);
    return "?";
  };
  switch (f.op) {
    case "eq": return `${e} = ${one()}`;
    case "neq": return `(${e} IS NULL OR ${e} <> ${one()})`;
    case "gt": return `${e} > ${one()}`;
    case "gte": return `${e} >= ${one()}`;
    case "lt": return `${e} < ${one()}`;
    case "lte": return `${e} <= ${one()}`;
    case "between": {
      const a = conv(f.value);
      const b = conv(f.value2);
      if (a === null || b === null) throw badRequest(`Informe os dois valores do filtro "entre" de "${field.label}".`);
      params.push(a, b);
      return `${e} BETWEEN ? AND ?`;
    }
    case "in":
    case "not_in": {
      const vals = (f.values ?? []).map(conv).filter((v) => v !== null);
      if (!vals.length) return f.op === "in" ? "0" : "1";
      params.push(...vals);
      const list = vals.map(() => "?").join(", ");
      return f.op === "in" ? `${e} IN (${list})` : `(${e} IS NULL OR ${e} NOT IN (${list}))`;
    }
    case "contains":
    case "not_contains": {
      const v = f.value == null ? "" : String(f.value);
      params.push(`%${v.replace(/[\\%_]/g, (m) => `\\${m}`)}%`);
      return f.op === "contains" ? `${e} LIKE ? ESCAPE '\\'` : `(${e} IS NULL OR ${e} NOT LIKE ? ESCAPE '\\')`;
    }
    case "empty": return `(${e} IS NULL OR ${e} = '')`;
    case "not_empty": return `(${e} IS NOT NULL AND ${e} <> '')`;
  }
}

/** Filtro aplicado sobre o resultado (depois de agrupar e calcular fórmulas). */
function rowFilter(f: ReportFilter, idx: number, money: boolean): (row: CellValue[]) => boolean {
  const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : typeof v === "number" ? v : Number(String(v).replace(/\./g, "").replace(",", ".")));
  const isNum = (v: unknown) => num(v) !== null && Number.isFinite(num(v)!);
  void money;
  const cmp = (cell: CellValue, v: unknown): number | null => {
    if (cell === null) return null;
    if (typeof cell === "number" && isNum(v)) return cell - num(v)!;
    return String(cell).localeCompare(String(v ?? ""), "pt-BR", { sensitivity: "base" });
  };
  return (row) => {
    const cell = row[idx];
    switch (f.op) {
      case "eq": return cmp(cell, f.value) === 0;
      case "neq": return cmp(cell, f.value) !== 0;
      case "gt": { const c = cmp(cell, f.value); return c !== null && c > 0; }
      case "gte": { const c = cmp(cell, f.value); return c !== null && c >= 0; }
      case "lt": { const c = cmp(cell, f.value); return c !== null && c < 0; }
      case "lte": { const c = cmp(cell, f.value); return c !== null && c <= 0; }
      case "between": { const a = cmp(cell, f.value); const b = cmp(cell, f.value2); return a !== null && b !== null && a >= 0 && b <= 0; }
      case "in": return (f.values ?? []).some((v) => cmp(cell, v) === 0);
      case "not_in": return !(f.values ?? []).some((v) => cmp(cell, v) === 0);
      case "contains": return cell !== null && String(cell).toLowerCase().includes(String(f.value ?? "").toLowerCase());
      case "not_contains": return cell === null || !String(cell).toLowerCase().includes(String(f.value ?? "").toLowerCase());
      case "empty": return cell === null || cell === "";
      case "not_empty": return cell !== null && cell !== "";
    }
  };
}

/** Sedes efetivas do relatório (interseção do pedido com as permissões). */
export function effectiveCampuses(access: Access, source: ReportSource, requested: number[] | null | undefined): "all" | number[] {
  const allowed = access.campusesWith(source.permission);
  if (!source.campusScoped) {
    if (allowed !== "all") throw forbidden("Você não tem acesso aos dados desta fonte.");
    return "all";
  }
  if (allowed !== "all" && !allowed.length) throw forbidden("Você não tem acesso aos dados desta fonte.");
  if (!requested || !requested.length) return allowed;
  if (allowed === "all") return requested;
  const ok = requested.filter((id) => allowed.includes(id));
  if (!ok.length) throw forbidden("Você não tem acesso aos dados das sedes escolhidas.");
  return ok;
}

export interface RunOptions {
  db: D1Database;
  access: Access;
  source: ReportSource;
  def: ReportDefinition;
  today?: string;
}

export async function runReport({ db, access, source, def, today = todayIso() }: RunOptions): Promise<ReportResult> {
  const fieldList = await source.fields(db);
  const fields = new Map(fieldList.map((f) => [f.key, f]));
  const warnings: string[] = [];

  // --- colunas ------------------------------------------------------------
  const compiled = new Map<string, Compiled>();
  const formulas = new Map<string, Node>();
  for (const col of def.columns) {
    if (col.kind === "field") compiled.set(col.id, compileColumn(col, fieldOf(fields, col.field), def.mode));
    else {
      try {
        formulas.set(col.id, parseFormula(col.expr));
      } catch (e) {
        throw badRequest(`Fórmula "${col.label}": ${(e as Error).message}`);
      }
    }
  }
  const ids = new Set<string>();
  for (const c of def.columns) {
    if (ids.has(c.id)) throw badRequest("Colunas com identificador repetido.");
    ids.add(c.id);
  }
  const sqlCols = def.columns.filter((c) => c.kind === "field").map((c) => compiled.get(c.id)!);
  const dims = sqlCols.filter((c) => c.isDim);

  // --- WHERE ----------------------------------------------------------------
  const where: string[] = [];
  const params: unknown[] = [];
  const campuses = effectiveCampuses(access, source, def.campusIds);
  if (source.campusScoped && campuses !== "all") {
    where.push(`t.campus_id IN (${campuses.map(() => "?").join(", ")})`);
    params.push(...campuses);
  }
  const period = resolvePeriod(def.period, today);
  if (source.dateField) {
    const df = fieldOf(fields, source.dateField);
    if (period.from) { where.push(`${df.sql} >= ?`); params.push(period.from); }
    if (period.to) { where.push(`${df.sql} <= ?`); params.push(period.to); }
  }
  const resultFilters: ReportFilter[] = [];
  for (const f of def.filters) {
    if (f.target === "column") resultFilters.push(f);
    else where.push(filterSql(f, fieldOf(fields, f.ref), params));
  }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const from = `FROM (${source.from}) t`;

  // --- consulta principal -----------------------------------------------------
  const rowsOut: CellValue[][] = [];
  let truncated = false;
  if (sqlCols.length) {
    const select = sqlCols.map((c) => `${c.select} AS "${c.col.id}"`).join(", ");
    const group = def.mode === "grouped" && dims.length ? `GROUP BY ${dims.map((d) => d.select).join(", ")}` : "";
    // ordenação no SQL (só colunas de campo) para que o corte de linhas seja coerente
    const order = def.sort
      .filter((s) => compiled.has(s.column))
      .map((s) => `"${s.column}" ${s.dir === "desc" ? "DESC" : "ASC"}`);
    if (!order.length && dims.length) order.push(...dims.map((d) => `"${d.col.id}" ASC`));
    const sql = `SELECT ${select} ${from} ${whereSql} ${group} ${order.length ? `ORDER BY ${order.join(", ")}` : ""} LIMIT ${REPORT_MAX_ROWS + 1}`;
    const { results } = await db.prepare(sql).bind(...params).all<Record<string, CellValue>>();
    if (results.length > REPORT_MAX_ROWS) {
      truncated = true;
      results.length = REPORT_MAX_ROWS;
    }
    for (const r of results) rowsOut.push(def.columns.map((c) => (c.kind === "field" ? normalizeCell(r[c.id], compiled.get(c.id)!) : null)));
  }

  // --- totais (SQL, antes dos filtros de resultado) -----------------------------
  let totals: CellValue[] | null = null;
  const totalCols = sqlCols.filter((c) => c.totalSelect);
  const wantTotals = def.totals && (def.mode === "rows" || dims.length > 0) && (totalCols.length > 0 || formulas.size > 0);
  if (wantTotals && totalCols.length && !resultFilters.length) {
    const sql = `SELECT ${totalCols.map((c) => `${c.totalSelect} AS "${c.col.id}"`).join(", ")} ${from} ${whereSql}`;
    const r = (await db.prepare(sql).bind(...params).first<Record<string, CellValue>>()) ?? {};
    totals = def.columns.map((c) => (c.kind === "field" && compiled.get(c.id)!.totalSelect ? normalizeCell(r[c.id], compiled.get(c.id)!) : null));
  }

  // --- fórmulas -------------------------------------------------------------------
  const labels = def.columns.map((c) => columnLabel(c, fieldList, def.mode).trim().toLowerCase());
  const refIndex = (ref: string) => {
    const k = ref.trim().toLowerCase();
    let i = labels.indexOf(k);
    if (i < 0) i = def.columns.findIndex((c) => c.id.toLowerCase() === k);
    return i;
  };
  // Uma fórmula pode referenciar outra coluna de fórmula definida depois:
  // avalia na ordem das dependências, não na ordem das colunas.
  const formulaCols = def.columns.filter((c) => c.kind === "formula");
  for (const col of formulaCols) {
    const missing = formulaRefs(formulas.get(col.id)!).filter((r) => refIndex(r) < 0);
    if (missing.length) throw badRequest(`Fórmula "${col.label}": coluna não encontrada: [${missing[0]}]. Use o nome exato da coluna.`);
  }
  const orderedFormulas = formulaEvalOrder(formulaCols, (col) =>
    formulaRefs(formulas.get(col.id)!)
      .map((r) => def.columns[refIndex(r)]?.id)
      .filter((depId): depId is string => !!depId && formulas.has(depId)),
  );
  if (!orderedFormulas) {
    throw badRequest("Há fórmulas com referência circular entre as colunas. Ajuste as fórmulas para uma não depender da outra em círculo.");
  }
  for (const col of orderedFormulas) {
    const node = formulas.get(col.id)!;
    const idx = def.columns.findIndex((c) => c.id === col.id);
    const apply = (row: CellValue[]) => {
      const v = evalFormula(node, (ref) => {
        const cell = row[refIndex(ref)];
        if (cell === null || cell === undefined || cell === "") return null;
        const n = typeof cell === "number" ? cell : Number(cell);
        return Number.isFinite(n) ? n : null;
      });
      row[idx] = v === null || !Number.isFinite(v) ? null : Math.round(v * 1e6) / 1e6;
    };
    rowsOut.forEach(apply);
    if (totals) apply(totals);
  }

  // --- filtros de resultado, ordenação e limite ---------------------------------------
  let rows = rowsOut;
  for (const f of resultFilters) {
    const idx = def.columns.findIndex((c) => c.id === f.ref);
    if (idx < 0) throw badRequest("Filtro de resultado aponta para uma coluna removida.");
    const col = def.columns[idx];
    const money = col.kind === "field" ? compiled.get(col.id)!.money : col.format === "money";
    rows = rows.filter(rowFilter(f, idx, money));
  }
  if (def.sort.length) {
    const keys = def.sort.map((s) => ({ idx: def.columns.findIndex((c) => c.id === s.column), dir: s.dir === "desc" ? -1 : 1 })).filter((k) => k.idx >= 0);
    rows = [...rows].sort((a, b) => {
      for (const k of keys) {
        const x = a[k.idx];
        const y = b[k.idx];
        if (x === y) continue;
        if (x === null) return 1;
        if (y === null) return -1;
        const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "pt-BR", { numeric: true });
        if (c) return c * k.dir;
      }
      return 0;
    });
  }
  const cut = !!def.limit && rows.length > def.limit;
  if (cut) rows = rows.slice(0, def.limit!);

  // com filtro de resultado ou limite de linhas, o total é o das linhas exibidas
  if (wantTotals && (resultFilters.length || cut)) {
    let partial = false;
    totals = def.columns.map((c) => {
      if (c.kind !== "field") return null;
      const k = compiled.get(c.id)!;
      if (!k.totalSelect) return null;
      const idx = def.columns.indexOf(c);
      const vals = rows.map((r) => r[idx]).filter((v): v is number => typeof v === "number");
      const agg = k.agg ?? k.field.defaultAgg ?? "sum";
      if (k.field.aggSql && agg === (k.field.defaultAgg ?? "sum")) { partial = true; return null; }
      if (agg === "sum" || agg === "count") return Math.round(vals.reduce((s, v) => s + v, 0) * 1e6) / 1e6;
      if (agg === "min") return vals.length ? Math.min(...vals) : null;
      if (agg === "max") return vals.length ? Math.max(...vals) : null;
      partial = true;
      return null;
    });
    for (const col of orderedFormulas) {
      const node = formulas.get(col.id)!;
      const idx = def.columns.findIndex((c) => c.id === col.id);
      const v = evalFormula(node, (ref) => {
        const cell = totals![refIndex(ref)];
        return typeof cell === "number" ? cell : null;
      });
      totals[idx] = v === null || !Number.isFinite(v) ? null : Math.round(v * 1e6) / 1e6;
    }
    if (partial) warnings.push("A linha de total soma só as linhas exibidas; médias, contagens de distintos e valores por pessoa ficam em branco nela.");
  }
  if (truncated) warnings.push(`O resultado passou de ${REPORT_MAX_ROWS.toLocaleString("pt-BR")} linhas e foi cortado. Agrupe os dados ou use filtros.`);

  // --- metadados das colunas --------------------------------------------------------------
  const columns: ResultColumn[] = def.columns.map((c, i) => {
    if (c.kind === "formula") {
      return { id: c.id, label: c.label, type: c.format === "percent" ? "percent" : c.format === "money" ? "money" : "number", role: "formula", format: c.format ?? "auto", decimals: c.decimals ?? null, hidden: !!c.hidden, bucket: null };
    }
    const k = compiled.get(c.id)!;
    const isCount = k.agg === "count" || k.agg === "count_distinct";
    const type = isCount ? "number" : k.isDim && k.field.type === "date" && c.bucket && c.bucket !== "day" ? "text" : k.field.type;
    return {
      id: c.id,
      label: columnLabel(c, fieldList, def.mode) || labels[i],
      type,
      role: k.isDim ? "dimension" : "measure",
      format: c.format ?? "auto",
      decimals: c.decimals ?? null,
      hidden: !!c.hidden,
      bucket: k.isDim && k.field.type === "date" && c.bucket && c.bucket !== "day" ? c.bucket : null,
    };
  });

  let campusNames: string[] = [];
  if (source.campusScoped) {
    const q = campuses === "all"
      ? await db.prepare(`SELECT name FROM campuses ORDER BY name`).all<{ name: string }>()
      : await db.prepare(`SELECT name FROM campuses WHERE id IN (${campuses.map(() => "?").join(",")}) ORDER BY name`).bind(...campuses).all<{ name: string }>();
    campusNames = q.results.map((r) => r.name);
  }

  return {
    columns,
    rows,
    totals,
    truncated,
    period: source.dateField ? period : { from: null, to: null, label: "" },
    campuses: campusNames,
    generatedAt: new Date().toISOString(),
    warnings,
  };
}

/** Dinheiro sai em reais; números com casas decimais ficam arredondados. */
function normalizeCell(v: CellValue | undefined, c: Compiled): CellValue {
  if (v === undefined || v === null) return null;
  if (typeof v === "number") {
    const n = c.money ? v / 100 : v;
    return Math.round(n * 1e6) / 1e6;
  }
  return v;
}

/** Valores distintos de um campo (para o filtro "é um de"). */
export async function distinctValues(db: D1Database, access: Access, source: ReportSource, field: ServerField): Promise<string[]> {
  const campuses = effectiveCampuses(access, source, null);
  const params: unknown[] = [];
  let where = `WHERE ${field.sql} IS NOT NULL AND ${field.sql} <> ''`;
  if (source.campusScoped && campuses !== "all") {
    where += ` AND t.campus_id IN (${campuses.map(() => "?").join(", ")})`;
    params.push(...campuses);
  }
  const { results } = await db
    .prepare(`SELECT DISTINCT ${field.sql} AS v FROM (${source.from}) t ${where} ORDER BY 1 LIMIT 300`)
    .bind(...params)
    .all<{ v: string | number }>();
  return results.map((r) => String(r.v));
}
