import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChevronLeft, ChevronRight, ClipboardList, Download, FileUp, Plus } from "lucide-react";
import { api, buildUrl } from "@/core/api";
import { useAuth } from "@/core/auth";
import { useAsync, useLocalStorage } from "@/core/hooks";
import { Badge, Button, Card, EmptyState, ErrorBox, PageHeader, Spinner, Table, Td, Th, fmtNumber } from "@/core/ui";
import { formatDateBR, WEEKDAYS_SHORT, addDays, todayIso } from "@shared/dates";
import type { AttendanceRecord, Paginated } from "@shared/types";
import { PeriodFilter, ServiceTypeFilter, resolvePeriod, useAttendanceOptions, useSortedMetrics, type PeriodId } from "./shared";

export function RecordsPage() {
  const { campus, can } = useAuth();
  const navigate = useNavigate();
  const [period, setPeriod] = useLocalStorage<PeriodId>("records.period", "90d");
  const [custom, setCustom] = useState({ from: addDays(todayIso(), -89), to: todayIso() });
  const [typeId, setTypeId] = useState("");
  const [page, setPage] = useState(1);
  const range = resolvePeriod(period, custom);
  const options = useAttendanceOptions(campus?.id);
  const metrics = useSortedMetrics(options.data?.metrics);
  const list = useAsync(
    () =>
      campus
        ? api.get<Paginated<AttendanceRecord>>("/attendance/records", { campus_id: campus.id, ...range, service_type_id: typeId, page, pageSize: 25 })
        : Promise.resolve(null),
    [campus?.id, range.from, range.to, typeId, page],
  );
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.pageSize)) : 1;
  const exportUrl = campus ? buildUrl("/attendance/records/export.csv", { campus_id: campus.id, ...range, service_type_id: typeId }) : "#";

  return (
    <>
      <PageHeader
        title="Registros de culto"
        description="Contagem de pessoas em cada culto"
        actions={
          <>
            {can("attendance.import") && (
              <Link to="/cultos/importar"><Button variant="secondary" icon={<FileUp className="size-4" />}>Importar histórico</Button></Link>
            )}
            {can("attendance.export") && (
              <a href={exportUrl}><Button variant="secondary" icon={<Download className="size-4" />}>Exportar CSV</Button></a>
            )}
            {can("attendance.create") && (
              <Link to="/cultos/registros/novo"><Button icon={<Plus className="size-4" />}>Registrar culto</Button></Link>
            )}
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <PeriodFilter period={period} onPeriod={(p) => { setPeriod(p); setPage(1); }} custom={custom} onCustom={(c) => { setCustom(c); setPage(1); }} />
        <ServiceTypeFilter types={options.data?.serviceTypes ?? []} value={typeId} onChange={(v) => { setTypeId(v); setPage(1); }} />
      </div>

      {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
      <Card padded={false}>
        {list.loading && !list.data ? (
          <Spinner />
        ) : !list.data?.items.length ? (
          <EmptyState icon={<ClipboardList className="size-10" />} title="Nenhum registro no período" description="Altere os filtros ou registre um novo culto." />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Data</Th>
                  <Th>Culto</Th>
                  {metrics.map((m) => <Th key={m.id} className="text-right">{m.label}</Th>)}
                  <Th className="text-right">Público total</Th>
                  <Th>Responsável</Th>
                </tr>
              </thead>
              <tbody className={`divide-y divide-slate-100 ${list.loading ? "opacity-60" : ""}`}>
                {list.data.items.map((r) => (
                  <tr key={r.id} className="cursor-pointer hover:bg-slate-50" onClick={() => navigate(`/cultos/registros/${r.id}`)}>
                    <Td>
                      <span className="font-medium text-slate-900">{formatDateBR(r.service_date)}</span>
                      <span className="text-slate-400"> {WEEKDAYS_SHORT[r.weekday]} · {r.start_time}</span>
                    </Td>
                    <Td>
                      <Badge color={r.service_type_color}>{r.service_type_name}</Badge>
                      {r.event_name && <span className="ml-1.5 text-xs text-slate-500">{r.event_name}</span>}
                    </Td>
                    {metrics.map((m) => (
                      <Td key={m.id} className="text-right tabular-nums">
                        {r.values[m.key] === undefined ? <span className="text-slate-300" title="Não contado">—</span> : fmtNumber(r.values[m.key])}
                      </Td>
                    ))}
                    <Td className="text-right font-semibold tabular-nums">{fmtNumber(r.total)}</Td>
                    <Td className="text-slate-500">{r.responsible_name ?? "—"}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm text-slate-600">
              <span>{list.data.total} registro(s)</span>
              <div className="flex items-center gap-2">
                <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Página anterior"><ChevronLeft className="size-4" /></Button>
                <span className="tabular-nums">{page} / {pages}</span>
                <Button variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)} aria-label="Próxima página"><ChevronRight className="size-4" /></Button>
              </div>
            </div>
          </>
        )}
      </Card>
    </>
  );
}
