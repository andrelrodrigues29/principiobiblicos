import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDownRight, ArrowUpRight, BarChart3, Minus, Plus, Trophy } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "@/core/api";
import { useAuth } from "@/core/auth";
import { useAsync, useLocalStorage } from "@/core/hooks";
import { Button, Card, EmptyState, ErrorBox, PageHeader, Spinner, Table, Td, Th, fmtNumber, Select } from "@/core/ui";
import { formatDateBR, WEEKDAYS, WEEKDAYS_SHORT, todayIso, addDays } from "@shared/dates";
import type { AttendanceSummary, SummaryKpi } from "@shared/types";
import { PeriodFilter, ServiceTypeFilter, resolvePeriod, useAttendanceOptions, type PeriodId } from "./shared";

const SERIES = "#257de0";
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

function bucketLabel(bucket: string, group: string, long = false) {
  if (group === "month") {
    const [y, m] = bucket.split("-");
    return long ? `${MONTHS[Number(m) - 1]}/${y}` : `${MONTHS[Number(m) - 1]}/${y.slice(2)}`;
  }
  const [, m, d] = bucket.split("-");
  if (group === "week") return long ? `Semana de ${formatDateBR(bucket)}` : `${d}/${m}`;
  return long ? formatDateBR(bucket) : `${d}/${m}`;
}

function Delta({ kpi }: { kpi: SummaryKpi }) {
  if (kpi.previousAverage == null || kpi.previousAverage === 0) {
    return <span className="text-xs text-slate-400">sem período anterior</span>;
  }
  const pct = ((kpi.average - kpi.previousAverage) / kpi.previousAverage) * 100;
  const flat = Math.abs(pct) < 0.5;
  const Icon = flat ? Minus : pct > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-medium ${flat ? "text-slate-500" : pct > 0 ? "text-green-700" : "text-red-700"}`}>
      <Icon className="size-3.5" aria-hidden />
      {flat ? "estável" : `${pct > 0 ? "+" : ""}${fmtNumber(pct, 1)}%`}
      <span className="font-normal text-slate-400">&nbsp;vs. anterior</span>
    </span>
  );
}

function KpiTile({ kpi, hero }: { kpi: SummaryKpi; hero?: boolean }) {
  return (
    <div className={`rounded-xl p-4 shadow-sm ring-1 ${hero ? "bg-brand-900 text-white ring-brand-900" : "bg-white ring-slate-200"}`}>
      <p className={`text-xs font-medium ${hero ? "text-blue-200" : "text-slate-500"}`}>{kpi.label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{kpi.counted ? fmtNumber(kpi.average, 1) : "—"}</p>
      <p className={`text-xs ${hero ? "text-blue-200" : "text-slate-500"}`}>
        {kpi.counted ? <>média por culto · {fmtNumber(kpi.total)} no período</> : "não contado no período"}
      </p>
      {kpi.counted > 0 && <div className={`mt-2 ${hero ? "[&_*]:!text-blue-100" : ""}`}><Delta kpi={kpi} /></div>}
    </div>
  );
}

function TrendTooltip({ active, payload, group }: { active?: boolean; payload?: { payload: AttendanceSummary["series"][number] }[]; group: string }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-lg bg-white px-3 py-2 text-xs shadow-lg ring-1 ring-slate-200">
      <p className="font-semibold text-slate-800">{bucketLabel(p.bucket, group, true)}</p>
      <p className="mt-1 text-slate-600">Média por culto: <b className="text-slate-900">{fmtNumber(p.average, 1)}</b></p>
      <p className="text-slate-600">Público somado: {fmtNumber(p.total)} · {p.services} culto(s)</p>
    </div>
  );
}

export function DashboardPage() {
  const { campus, can } = useAuth();
  const [period, setPeriod] = useLocalStorage<PeriodId>("dash.period", "90d");
  const [custom, setCustom] = useState({ from: addDays(todayIso(), -89), to: todayIso() });
  const [typeId, setTypeId] = useState("");
  const [group, setGroup] = useLocalStorage<"week" | "month" | "day">("dash.group", "week");
  const range = resolvePeriod(period, custom);
  const options = useAttendanceOptions(campus?.id);
  const summary = useAsync(
    () =>
      campus
        ? api.get<AttendanceSummary>("/attendance/summary", { campus_id: campus.id, ...range, service_type_id: typeId, group })
        : Promise.resolve(null),
    [campus?.id, range.from, range.to, typeId, group],
  );
  const s = summary.data;

  return (
    <>
      <PageHeader
        title="Painel de público"
        description={`Indicadores de presença nos cultos${campus ? ` · ${campus.name}` : ""}`}
        actions={can("attendance.create") && (
          <Link to="/cultos/registros/novo"><Button icon={<Plus className="size-4" />}>Registrar culto</Button></Link>
        )}
      />

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <PeriodFilter period={period} onPeriod={setPeriod} custom={custom} onCustom={setCustom} />
        <ServiceTypeFilter types={options.data?.serviceTypes ?? []} value={typeId} onChange={setTypeId} />
        <Select aria-label="Agrupar por" value={group} onChange={(e) => setGroup(e.target.value as typeof group)} className="w-auto">
          <option value="day">Por culto</option>
          <option value="week">Por semana</option>
          <option value="month">Por mês</option>
        </Select>
      </div>

      {summary.error && <ErrorBox message={summary.error} onRetry={summary.reload} />}
      {summary.loading && !s && <Spinner />}
      {s && s.recordCount === 0 && (
        <Card>
          <EmptyState
            icon={<BarChart3 className="size-10" />}
            title="Nenhum culto registrado neste período"
            description="Ajuste o período ou registre a contagem do próximo culto."
          />
        </Card>
      )}
      {s && s.recordCount > 0 && (
        <div className={`space-y-6 transition-opacity ${summary.loading ? "opacity-60" : ""}`}>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <KpiTile kpi={s.totalKpi} hero />
            {s.kpis.filter((k) => k.category === "pessoas" && k.counted > 0).slice(0, 5).map((k) => <KpiTile key={k.key} kpi={k} />)}
          </div>

          <Card title={`Evolução da média de público por culto (${group === "month" ? "mensal" : group === "week" ? "semanal" : "por data"})`}>
            <div className="h-72" role="img" aria-label="Gráfico da evolução da média de público por culto">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={s.series} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
                  <defs>
                    <linearGradient id="fillTotal" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={SERIES} stopOpacity={0.18} />
                      <stop offset="100%" stopColor={SERIES} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#e2e8f0" strokeDasharray="0" vertical={false} />
                  <XAxis dataKey="bucket" tickFormatter={(b) => bucketLabel(b, group)} tick={{ fontSize: 12, fill: "#64748b" }} tickLine={false} axisLine={{ stroke: "#cbd5e1" }} minTickGap={16} />
                  <YAxis tick={{ fontSize: 12, fill: "#64748b" }} tickLine={false} axisLine={false} allowDecimals={false} />
                  <Tooltip content={<TrendTooltip group={group} />} cursor={{ stroke: "#94a3b8", strokeWidth: 1 }} />
                  <Area type="monotone" animationDuration={500} dataKey="average" stroke={SERIES} strokeWidth={2} fill="url(#fillTotal)"
                    dot={s.series.length <= 40 ? { r: 3, fill: SERIES, stroke: "#fff", strokeWidth: 2 } : false}
                    activeDot={{ r: 5, stroke: "#fff", strokeWidth: 2 }} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Média de público por tipo de culto">
              <ul className="space-y-3">
                {(() => {
                  const max = Math.max(...s.byServiceType.map((t) => t.average), 1);
                  return s.byServiceType.map((t) => (
                    <li key={t.id} className="group" title={`${t.name}: média ${fmtNumber(t.average, 1)} em ${t.services} culto(s)`}>
                      <div className="mb-1 flex items-center justify-between text-sm">
                        <span className="flex items-center gap-2 font-medium text-slate-700">
                          <span className="size-2.5 rounded-full" style={{ backgroundColor: t.color }} />
                          {t.name}
                        </span>
                        <span className="tabular-nums text-slate-600">
                          <b className="text-slate-900">{fmtNumber(t.average, 1)}</b>
                          <span className="text-xs text-slate-400"> · {t.services} culto(s)</span>
                        </span>
                      </div>
                      <div className="h-2.5 rounded-full bg-slate-100">
                        <div className="h-2.5 rounded-full transition-all group-hover:opacity-80" style={{ width: `${(t.average / max) * 100}%`, backgroundColor: SERIES }} />
                      </div>
                    </li>
                  ));
                })()}
              </ul>
            </Card>

            <Card title="Cultos com maior público" actions={<Trophy className="size-4 text-amber-500" />} padded={false}>
              <Table>
                <thead><tr><Th>Data</Th><Th>Culto</Th><Th className="text-right">Público</Th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {s.topServices.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50">
                      <Td>
                        <Link className="text-brand-600 hover:underline" to={`/cultos/registros/${t.id}`}>{formatDateBR(t.service_date)}</Link>
                        <span className="text-slate-400"> · {t.start_time}</span>
                      </Td>
                      <Td>{t.name}</Td>
                      <Td className="text-right font-semibold tabular-nums">{fmtNumber(t.total)}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Card>
          </div>

          <Card title="Média por dia e horário" padded={false}>
            <Table>
              <thead>
                <tr><Th>Dia</Th><Th>Horário</Th><Th className="text-right">Cultos</Th><Th className="text-right">Média</Th><Th className="text-right">Maior público</Th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {s.bySlot.map((b) => (
                  <tr key={`${b.weekday}${b.start_time}`} className="hover:bg-slate-50">
                    <Td><span className="hidden sm:inline">{WEEKDAYS[b.weekday]}</span><span className="sm:hidden">{WEEKDAYS_SHORT[b.weekday]}</span></Td>
                    <Td>{b.start_time}</Td>
                    <Td className="text-right tabular-nums">{b.services}</Td>
                    <Td className="text-right font-semibold tabular-nums">{fmtNumber(b.average, 1)}</Td>
                    <Td className="text-right tabular-nums">{fmtNumber(b.max)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>

          <Card title="Todas as métricas no período" padded={false}>
            <Table>
              <thead><tr><Th>Métrica</Th><Th className="text-right">Total</Th><Th className="text-right">Média por culto</Th><Th className="text-right">Média anterior</Th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {[s.totalKpi, ...s.kpis].map((k) => (
                  <tr key={k.key} className="hover:bg-slate-50">
                    <Td className={k.key === "total" ? "font-semibold" : ""}>{k.label}</Td>
                    <Td className="text-right tabular-nums">{k.counted ? fmtNumber(k.total) : "—"}</Td>
                    <Td className="text-right font-semibold tabular-nums">{k.counted ? fmtNumber(k.average, 1) : "—"}</Td>
                    <Td className="text-right tabular-nums text-slate-500">{fmtNumber(k.previousAverage, 1)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <p className="border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500">
              {s.recordCount} culto(s) entre {formatDateBR(s.period.from)} e {formatDateBR(s.period.to)}. Médias consideram apenas os cultos em que a métrica foi contada.
            </p>
          </Card>
        </div>
      )}
    </>
  );
}
