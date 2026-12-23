import { forwardRef, useMemo } from "react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { AlertTriangle } from "lucide-react";
import { cx } from "@/core/ui";
import { effectiveFormat, formatCell, isNumericColumn, type ReportResult, type ReportView, type ResultColumn } from "@shared/reports";

export const CHART_COLORS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
const OTHER = "#94a3b8";
const MAX_SERIES = 8;

interface Point { [k: string]: string | number | null }
interface Series { key: string; label: string; color: string; col: ResultColumn }

/** Prepara os dados do gráfico a partir do resultado e da configuração. */
function chartData(result: ReportResult, view: ReportView) {
  const cols = result.columns;
  const idx = (id?: string | null) => (id ? cols.findIndex((c) => c.id === id) : -1);
  let xi = idx(view.x);
  if (xi < 0) xi = cols.findIndex((c) => !c.hidden && !isNumericColumn(c));
  const si = view.series && view.series !== view.x ? idx(view.series) : -1;
  let measures = (view.measures ?? []).map(idx).filter((i) => i >= 0 && i !== xi && i !== si);
  if (!measures.length) {
    // automático: só colunas da mesma unidade da primeira (não mistura R$ com pessoas)
    const auto = cols.map((c, i) => ({ c, i })).filter(({ c, i }) => !c.hidden && i !== xi && i !== si && isNumericColumn(c));
    const unit = auto[0] ? effectiveFormat(auto[0].c) : null;
    measures = auto.filter(({ c }) => effectiveFormat(c) === unit).map(({ i }) => i);
  }
  const xCol = xi >= 0 ? cols[xi] : null;
  const xLabel = (v: string | number | null) => (xCol ? formatCell(v, xCol) || "(vazio)" : "");

  if (si >= 0 && measures.length) {
    // uma série por valor da 2ª dimensão (só a 1ª medida)
    const mi = measures[0];
    const sCol = cols[si];
    const totals = new Map<string, number>();
    for (const r of result.rows) {
      const k = formatCell(r[si], sCol) || "(vazio)";
      totals.set(k, (totals.get(k) ?? 0) + Math.abs(Number(r[mi]) || 0));
    }
    const ranked = [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
    const keep = ranked.length > MAX_SERIES ? ranked.slice(0, MAX_SERIES - 1) : ranked;
    const order = [...keep].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));
    const hasOther = ranked.length > keep.length;
    const series: Series[] = order.map((k, n) => ({ key: `s${n}`, label: k, color: CHART_COLORS[n % CHART_COLORS.length], col: cols[mi] }));
    if (hasOther) series.push({ key: "s_other", label: "Outros", color: OTHER, col: cols[mi] });
    const byX = new Map<string, Point>();
    for (const r of result.rows) {
      const xk = xLabel(r[xi]);
      const p = byX.get(xk) ?? { __x: xk };
      const s = formatCell(r[si], sCol) || "(vazio)";
      const key = series.find((x) => x.label === s)?.key ?? "s_other";
      p[key] = ((p[key] as number | null) ?? 0) + (Number(r[mi]) || 0);
      byX.set(xk, p);
    }
    return { data: [...byX.values()], series, xCol };
  }

  const series: Series[] = measures.slice(0, MAX_SERIES).map((i, n) => ({ key: cols[i].id, label: cols[i].label, color: CHART_COLORS[n % CHART_COLORS.length], col: cols[i] }));
  const data = result.rows.map((r) => {
    const p: Point = { __x: xLabel(r[xi]) };
    for (const s of series) p[s.key] = r[cols.findIndex((c) => c.id === s.key)] as number | null;
    return p;
  });
  return { data, series, xCol };
}

const compact = (v: number, col?: ResultColumn) => {
  const money = col && (col.format === "money" || (col.format === "auto" && col.type === "money"));
  const s = Math.abs(v) >= 1000 ? v.toLocaleString("pt-BR", { notation: "compact", maximumFractionDigits: 1 }) : v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  return money ? `R$ ${s}` : s;
};

function ChartTooltip({ active, payload, label, series }: { active?: boolean; payload?: { dataKey: string; value: number }[]; label?: string; series: Series[] }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      {label && <div className="mb-1 font-medium text-slate-900">{label}</div>}
      {payload.map((p) => {
        const s = series.find((x) => x.key === p.dataKey);
        if (!s || p.value === null || p.value === undefined) return null;
        return (
          <div key={p.dataKey} className="flex items-center gap-2 tabular-nums">
            <span className="size-2.5 rounded-sm" style={{ background: s.color }} />
            <span className="text-slate-600">{s.label}</span>
            <span className="ml-auto pl-3 font-medium text-slate-900">{formatCell(p.value, s.col)}</span>
          </div>
        );
      })}
    </div>
  );
}

function LegendRow({ series }: { series: Series[] }) {
  if (series.length < 2) return null;
  return (
    <div data-legend className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
      {series.map((s) => (
        <span key={s.key} data-legend-item data-color={s.color} className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: s.color }} />
          {s.label}
        </span>
      ))}
    </div>
  );
}

export const ReportChart = forwardRef<HTMLDivElement, { result: ReportResult; view: ReportView }>(function ReportChart({ result, view }, ref) {
  const { data, series, xCol } = useMemo(() => chartData(result, view), [result, view]);
  if (!series.length || !data.length) {
    return <p className="py-10 text-center text-sm text-slate-500">Para o gráfico, inclua ao menos uma coluna numérica e uma coluna de categorias.</p>;
  }
  const yCol = series[0].col;
  const axis = { stroke: "#94a3b8", fontSize: 12, tickLine: false, axisLine: false } as const;
  const grid = <CartesianGrid stroke="#e2e8f0" vertical={false} />;
  const tooltip = <Tooltip content={<ChartTooltip series={series} />} cursor={{ fill: "#f1f5f9" }} />;
  const many = data.length > 12;
  const xAxis = <XAxis dataKey="__x" {...axis} interval={data.length <= 6 ? 0 : "preserveStartEnd"} minTickGap={12} angle={many ? -30 : 0} textAnchor={many ? "end" : "middle"} height={many ? 56 : 30} />;
  const yAxis = <YAxis {...axis} width={72} tickFormatter={(v: number) => compact(v, yCol)} />;
  const h = view.type === "hbar" ? Math.max(260, data.length * 30 + 40) : 320;
  let chart: React.ReactElement;
  switch (view.type) {
    case "line":
      chart = (
        <LineChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
          {grid}{xAxis}{yAxis}{tooltip}
          {series.map((s) => <Line key={s.key} dataKey={s.key} name={s.label} stroke={s.color} strokeWidth={2} dot={data.length <= 24 ? { r: 3, fill: s.color, strokeWidth: 0 } : false} connectNulls isAnimationActive={false} />)}
        </LineChart>
      );
      break;
    case "area":
      chart = (
        <AreaChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
          {grid}{xAxis}{yAxis}{tooltip}
          {series.map((s) => <Area key={s.key} dataKey={s.key} name={s.label} stroke={s.color} fill={s.color} fillOpacity={0.15} strokeWidth={2} stackId={series.length > 1 ? "a" : undefined} isAnimationActive={false} />)}
        </AreaChart>
      );
      break;
    case "hbar":
      chart = (
        <BarChart data={data} layout="vertical" margin={{ top: 8, right: 24, left: 8, bottom: 0 }}>
          <CartesianGrid stroke="#e2e8f0" horizontal={false} />
          <XAxis type="number" {...axis} tickFormatter={(v: number) => compact(v, yCol)} />
          <YAxis type="category" dataKey="__x" {...axis} width={140} interval={0} />
          {tooltip}
          {series.map((s) => <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} radius={[0, 3, 3, 0]} isAnimationActive={false} />)}
        </BarChart>
      );
      break;
    case "pie": {
      const s = series[0];
      const sorted = data.map((d) => ({ name: String(d.__x), value: Number(d[s.key]) || 0 })).filter((d) => d.value > 0).sort((a, b) => b.value - a.value);
      const slices = sorted.length > MAX_SERIES ? [...sorted.slice(0, MAX_SERIES - 1), { name: "Outros", value: sorted.slice(MAX_SERIES - 1).reduce((t, d) => t + d.value, 0) }] : sorted;
      const total = slices.reduce((t, d) => t + d.value, 0);
      const pieSeries: Series[] = slices.map((d, n) => ({ key: d.name, label: `${d.name} (${total ? ((d.value / total) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : 0}%)`, color: d.name === "Outros" ? OTHER : CHART_COLORS[n % CHART_COLORS.length], col: s.col }));
      return (
        <div ref={ref}>
          <LegendRow series={pieSeries} />
          <div style={{ height: 300 }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={slices} dataKey="value" nameKey="name" innerRadius="52%" outerRadius="85%" paddingAngle={1} stroke="#fff" strokeWidth={2} isAnimationActive={false}>
                  {slices.map((d, n) => <Cell key={d.name} fill={pieSeries[n].color} />)}
                </Pie>
                <Tooltip formatter={(v) => formatCell(Number(v), s.col)} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      );
    }
    default:
      chart = (
        <BarChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
          {grid}{xAxis}{yAxis}{tooltip}
          {series.map((s) => (
            <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} stackId={view.type === "stacked" ? "a" : undefined}
              stroke={view.type === "stacked" ? "#fff" : undefined} strokeWidth={view.type === "stacked" ? 2 : 0} radius={view.type === "stacked" ? 0 : [3, 3, 0, 0]} isAnimationActive={false} />
          ))}
        </BarChart>
      );
  }
  void Legend;
  void xCol;
  return (
    <div ref={ref}>
      <LegendRow series={series} />
      <div style={{ height: h }}>
        <ResponsiveContainer width="100%" height="100%">{chart}</ResponsiveContainer>
      </div>
    </div>
  );
});

export function ReportTable({ result, maxHeight }: { result: ReportResult; maxHeight?: number }) {
  const cols = result.columns.map((c, i) => ({ c, i })).filter(({ c }) => !c.hidden);
  if (!result.rows.length) return <p className="px-5 py-10 text-center text-sm text-slate-500">Nenhum dado encontrado para o período e os filtros escolhidos.</p>;
  return (
    <div className="overflow-auto" style={maxHeight ? { maxHeight } : undefined}>
      <table className="w-full text-sm">
        <thead className="sticky top-0 z-10 bg-slate-50">
          <tr>
            {cols.map(({ c }) => (
              <th key={c.id} className={cx("whitespace-nowrap border-b border-slate-200 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500", isNumericColumn(c) && !c.bucket ? "text-right" : "text-left")}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {result.rows.map((r, n) => (
            <tr key={n} className="hover:bg-slate-50">
              {cols.map(({ c, i }) => (
                <td key={c.id} className={cx("px-3 py-1.5", isNumericColumn(c) && !c.bucket ? "whitespace-nowrap text-right tabular-nums" : "")}>{formatCell(r[i], c)}</td>
              ))}
            </tr>
          ))}
        </tbody>
        {result.totals && (
          <tfoot className="sticky bottom-0 bg-slate-50">
            <tr>
              {cols.map(({ c, i }, k) => (
                <td key={c.id} className={cx("border-t border-slate-300 px-3 py-2 font-semibold", isNumericColumn(c) && !c.bucket ? "whitespace-nowrap text-right tabular-nums" : "")}>
                  {k === 0 && (result.totals![i] === null || !isNumericColumn(c)) ? "Total" : formatCell(result.totals![i], c)}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

export function ReportKpis({ result }: { result: ReportResult }) {
  const row = result.totals ?? result.rows[0];
  const cols = result.columns.map((c, i) => ({ c, i })).filter(({ c }) => !c.hidden && isNumericColumn(c));
  if (!row || !cols.length) return <p className="py-10 text-center text-sm text-slate-500">Inclua colunas numéricas para os indicadores.</p>;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
      {cols.map(({ c, i }) => (
        <div key={c.id} className="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-200">
          <div className="text-xs font-medium text-slate-500">{c.label}</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{formatCell(row[i], c) || "—"}</div>
        </div>
      ))}
    </div>
  );
}

export function Warnings({ result }: { result: ReportResult }) {
  if (!result.warnings.length) return null;
  return (
    <div className="flex gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
      <div>{result.warnings.map((w) => <p key={w}>{w}</p>)}</div>
    </div>
  );
}
