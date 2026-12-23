import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Download, HandCoins, Plus } from "lucide-react";
import { api, buildUrl } from "@/core/api";
import { useAuth } from "@/core/auth";
import { useAsync, useLocalStorage } from "@/core/hooks";
import { Button, Card, EmptyState, ErrorBox, PageHeader, Select, Spinner } from "@/core/ui";
import { addDays, todayIso } from "@shared/dates";
import { formatBRL, type FinanceServiceRow } from "@shared/finance";
import { PeriodFilter, ServiceTypeFilter, resolvePeriod, useAttendanceOptions, type PeriodId } from "../attendance/shared";
import { ServiceList } from "./ServiceList";

export function CountsPage() {
  const { campus, can } = useAuth();
  const [period, setPeriod] = useLocalStorage<PeriodId>("fin.counts.period", "90d");
  const [custom, setCustom] = useState({ from: addDays(todayIso(), -89), to: todayIso() });
  const [typeId, setTypeId] = useState("");
  const [status, setStatus] = useState<"" | "lancado" | "pendente">("");
  const range = resolvePeriod(period, custom);
  const types = useAttendanceOptions(campus?.id);
  const list = useAsync(
    () => (campus ? api.get<{ items: FinanceServiceRow[] }>("/finance/services", { campus_id: campus.id, ...range, service_type_id: typeId }) : Promise.resolve(null)),
    [campus?.id, range.from, range.to, typeId],
  );
  const all = list.data?.items ?? [];
  const rows = useMemo(() => all.filter((r) => !status || (status === "lancado" ? r.totals : !r.totals)), [all, status]);
  const counted = all.filter((r) => r.totals);
  const total = counted.reduce((a, r) => a + r.totals!.total_cents, 0);
  const exportUrl = campus ? buildUrl("/finance/services/export.csv", { campus_id: campus.id, ...range, service_type_id: typeId }) : "#";

  return (
    <>
      <PageHeader
        title="Contagens de dízimos e ofertas"
        description={`Cultos registrados e a situação da contagem · ${campus?.name ?? ""}`}
        actions={
          <>
            {can("finance.export") && <a href={exportUrl}><Button variant="secondary" icon={<Download className="size-4" />}>Exportar CSV</Button></a>}
            {can("finance.create") && <Link to="/financeiro/lancar"><Button icon={<Plus className="size-4" />}>Lançar contagem</Button></Link>}
          </>
        }
      />
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <PeriodFilter period={period} onPeriod={setPeriod} custom={custom} onCustom={setCustom} />
        <ServiceTypeFilter types={types.data?.serviceTypes ?? []} value={typeId} onChange={setTypeId} />
        <Select aria-label="Situação" value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="w-auto">
          <option value="">Todas as situações</option>
          <option value="lancado">Lançadas</option>
          <option value="pendente">Pendentes</option>
        </Select>
      </div>
      {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
      {list.loading && !list.data && <Spinner />}
      {list.data && (
        <Card
          padded={false}
          title={`${rows.length} culto(s)`}
          actions={<span className="text-sm text-slate-600">{counted.length} lançado(s) · {all.length - counted.length} pendente(s) · <b className="tabular-nums text-slate-900">{formatBRL(total)}</b></span>}
        >
          {rows.length ? (
            <ServiceList rows={rows} />
          ) : (
            <EmptyState icon={<HandCoins className="size-10" />} title="Nenhum culto neste filtro"
              description="As contagens aparecem aqui para cada culto registrado no módulo de público." />
          )}
        </Card>
      )}
    </>
  );
}
