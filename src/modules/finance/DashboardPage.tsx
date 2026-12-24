import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDownRight, ArrowUpRight, HandCoins, Minus, Plus } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "@/core/api";
import { useAuth } from "@/core/auth";
import { useAsync, useLocalStorage } from "@/core/hooks";
import { Badge, Button, Card, EmptyState, ErrorBox, PageHeader, Select, Spinner, Table, Td, Th, fmtNumber } from "@/core/ui";
import { addDays, todayIso } from "@shared/dates";
import { formatBRL, type FinanceSummary } from "@shared/finance";
import { PeriodFilter, ServiceTypeFilter, bucketLabel, resolvePeriod, useAttendanceOptions, type PeriodId } from "../attendance/shared";

/** Valor compacto para o eixo: 1.250 -> "1,3 mil" */
const axisMoney = (cents: number) => {
  const v = cents / 100;
  return v >= 1000 ? `${fmtNumber(v / 1000, 1)} mil` : fmtNumber(v);
};

function Delta({ cur, prev }: { cur: number; prev: number | null }) {
  if (!prev) return <span className="text-xs text-white/70">sem período anterior</span>;
  const pct = ((cur - prev) / prev) * 100;
  const flat = Math.abs(pct) < 0.5;
  const Icon = flat ? Minus : pct > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className="inline-flex items-center gap-0.5 text-xs font-medium text-white/85">
      <Icon className="size-3.5" aria-hidden />
      {flat ? "estável" : `${pct > 0 ? "+" : ""}${fmtNumber(pct, 1)}%`}
      <span className="font-normal text-white/70">&nbsp;vs. período anterior ({formatBRL(prev)})</span>
    </span>
  );
}

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{value}</p>
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

type Point = FinanceSummary["series"][number];

function SeriesTooltip({ active, payload, group, funds }: { active?: boolean; payload?: { payload: Point }[]; group: string; funds: FinanceSummary["by_fund"] }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-lg bg-white px-3 py-2 text-xs shadow-lg ring-1 ring-slate-200">
      <p className="font-semibold text-slate-800">{bucketLabel(p.bucket, group, true)}</p>
      {funds.map((f) => (
        <p key={f.fund_id} className="mt-1 flex items-center gap-1.5 text-slate-600">
          <span className="size-2 rounded-full" style={{ backgroundColor: f.color }} />
          {f.name}: <b className="tabular-nums text-slate-900">{formatBRL(p.by_fund[f.fund_id] ?? 0)}</b>
        </p>
      ))}
      <p className="mt-1 border-t border-slate-100 pt-1 text-slate-600">Total: <b className="tabular-nums text-slate-900">{formatBRL(p.total_cents)}</b> · {p.services} culto(s)</p>
    </div>
  );
}

export function FinanceDashboardPage() {
  const { campus, can } = useAuth();
  const [period, setPeriod] = useLocalStorage<PeriodId>("fin.dash.period", "90d");
  const [custom, setCustom] = useState({ from: addDays(todayIso(), -89), to: todayIso() });
  const [typeId, setTypeId] = useState("");
  const [group, setGroup] = useLocalStorage<"week" | "month" | "day">("fin.dash.group", "week");
  const range = resolvePeriod(period, custom);
  const types = useAttendanceOptions(campus?.id);
  const summary = useAsync(
    () => (campus ? api.get<FinanceSummary>("/finance/summary", { campus_id: campus.id, ...range, service_type_id: typeId, group }) : Promise.resolve(null)),
    [campus?.id, range.from, range.to, typeId, group],
  );
  const s = summary.data;
  const funds = s?.by_fund.filter((f) => f.total_cents > 0) ?? [];
  const chart = s?.series.map((p) => ({ ...p, ...Object.fromEntries(funds.map((f) => [`f${f.fund_id}`, (p.by_fund[f.fund_id] ?? 0) / 100])) })) ?? [];

  return (
    <>
      <PageHeader
        title="Painel financeiro"
        description={`Dízimos e ofertas dos cultos${campus ? ` · ${campus.name}` : ""}`}
        actions={can("finance.create") && <Link to="/financeiro/lancar"><Button icon={<Plus className="size-4" />}>Lançar contagem</Button></Link>}
      />
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <PeriodFilter period={period} onPeriod={setPeriod} custom={custom} onCustom={setCustom} />
        <ServiceTypeFilter types={types.data?.serviceTypes ?? []} value={typeId} onChange={setTypeId} />
        <Select aria-label="Agrupar por" value={group} onChange={(e) => setGroup(e.target.value as typeof group)} className="w-auto">
          <option value="day">Por culto</option>
          <option value="week">Por semana</option>
          <option value="month">Por mês</option>
        </Select>
      </div>

      {summary.error && <ErrorBox message={summary.error} onRetry={summary.reload} />}
      {summary.loading && !s && <Spinner />}
      {s && s.counted === 0 && (
        <Card>
          <EmptyState icon={<HandCoins className="size-10" />} title="Nenhuma contagem lançada neste período"
            description={s.services ? `${s.services} culto(s) registrado(s) aguardando a contagem de dízimos e ofertas.` : "Registre os cultos e lance as contagens para ver os indicadores."}
            action={can("finance.create") && s.services ? <Link to="/financeiro/contagens"><Button>Ver cultos pendentes</Button></Link> : undefined} />
        </Card>
      )}
      {s && s.counted > 0 && (
        <div className={`space-y-6 transition-opacity ${summary.loading ? "opacity-60" : ""}`}>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <div className="col-span-2 rounded-xl bg-brand-900 p-4 text-white shadow-sm">
              <p className="text-xs font-medium text-white/70">Total arrecadado</p>
              <p className="mt-1 text-3xl font-semibold tabular-nums">{formatBRL(s.total_cents)}</p>
              <p className="text-xs text-white/70">{s.counted} culto(s) com contagem</p>
              <div className="mt-2"><Delta cur={s.total_cents} prev={s.previous_total_cents} /></div>
            </div>
            <Tile label="Média por culto" value={formatBRL(s.average_per_service_cents)} />
            <Tile label="Valor por pessoa" value={s.per_person_cents !== null ? formatBRL(s.per_person_cents) : "—"} hint="total ÷ público dos cultos" />
            <Tile label="Envelopes" value={fmtNumber(s.envelopes)} />
            <Tile label="Cultos sem contagem" value={fmtNumber(s.pending)} hint={s.pending ? "aguardando lançamento" : "tudo em dia"} />
          </div>

          <Card title={`Arrecadação por fundo (${group === "month" ? "mensal" : group === "week" ? "semanal" : "por data"})`}
            actions={funds.length > 1 && (
              <div className="flex flex-wrap gap-3 text-xs text-slate-600">
                {funds.map((f) => <span key={f.fund_id} className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ backgroundColor: f.color }} />{f.name}</span>)}
              </div>
            )}>
            <div className="h-72" role="img" aria-label="Gráfico de barras da arrecadação por período, empilhada por fundo">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chart} margin={{ top: 8, right: 12, bottom: 0, left: -4 }} barCategoryGap="20%">
                  <CartesianGrid stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="bucket" tickFormatter={(b) => bucketLabel(b, group)} tick={{ fontSize: 12, fill: "#64748b" }} tickLine={false} axisLine={{ stroke: "#cbd5e1" }} minTickGap={16} />
                  <YAxis tickFormatter={(v: number) => axisMoney(v * 100)} tick={{ fontSize: 12, fill: "#64748b" }} tickLine={false} axisLine={false} />
                  <Tooltip content={<SeriesTooltip group={group} funds={funds} />} cursor={{ fill: "#f1f5f9" }} />
                  {funds.map((f, i) => (
                    <Bar key={f.fund_id} dataKey={`f${f.fund_id}`} name={f.name} stackId="a" fill={f.color} stroke="#fff" strokeWidth={2}
                      radius={i === funds.length - 1 ? [4, 4, 0, 0] : 0} maxBarSize={48} animationDuration={500} />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer text-xs font-medium text-slate-500">Ver em tabela</summary>
              <div className="mt-2 max-h-64 overflow-auto">
                <Table>
                  <thead><tr><Th>Período</Th>{funds.map((f) => <Th key={f.fund_id} className="text-right">{f.name}</Th>)}<Th className="text-right">Total</Th><Th className="text-right">Cultos</Th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {s.series.filter((p) => p.services).map((p) => (
                      <tr key={p.bucket}>
                        <Td>{bucketLabel(p.bucket, group, true)}</Td>
                        {funds.map((f) => <Td key={f.fund_id} className="text-right tabular-nums">{formatBRL(p.by_fund[f.fund_id] ?? 0)}</Td>)}
                        <Td className="text-right font-medium tabular-nums">{formatBRL(p.total_cents)}</Td>
                        <Td className="text-right tabular-nums">{p.services}</Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            </details>
          </Card>

          <div className="grid gap-6 2xl:grid-cols-2">
            <Card title="Por fundo e forma de recebimento" padded={false}>
              <Table>
                <thead><tr><Th>Item</Th><Th className="text-right">Valor</Th><Th className="text-right">% do total</Th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {s.by_fund.filter((f) => f.total_cents > 0).map((f) => (
                    <tr key={`f${f.fund_id}`}>
                      <Td><Badge color={f.color}>{f.name}</Badge></Td>
                      <Td className="text-right tabular-nums">{formatBRL(f.total_cents)}</Td>
                      <Td className="text-right tabular-nums text-slate-500">{fmtNumber((f.total_cents / s.total_cents) * 100, 1)}%</Td>
                    </tr>
                  ))}
                  {s.by_method.filter((m) => m.total_cents > 0).map((m, i) => (
                    <tr key={m.key} className={i === 0 ? "border-t-2 border-slate-200" : ""}>
                      <Td>{m.name}{m.quantity > 0 && <span className="ml-1 text-xs text-slate-500">{fmtNumber(m.quantity)} comprovante(s)</span>}</Td>
                      <Td className="text-right tabular-nums">{formatBRL(m.total_cents)}</Td>
                      <Td className="text-right tabular-nums text-slate-500">{fmtNumber((m.total_cents / s.total_cents) * 100, 1)}%</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Card>

            <Card title="Por tipo de culto" padded={false}>
              <Table>
                <thead><tr><Th>Culto</Th><Th className="text-right">Cultos</Th><Th className="text-right">Total</Th><Th className="text-right">Média</Th><Th className="text-right">Por pessoa</Th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {s.by_service_type.map((t) => (
                    <tr key={t.name}>
                      <Td><Badge color={t.color}>{t.name}</Badge></Td>
                      <Td className="text-right tabular-nums">{t.services}</Td>
                      <Td className="text-right tabular-nums">{formatBRL(t.total_cents)}</Td>
                      <Td className="text-right tabular-nums">{formatBRL(t.average_cents)}</Td>
                      <Td className="text-right tabular-nums">{t.per_person_cents !== null ? formatBRL(t.per_person_cents) : "—"}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
