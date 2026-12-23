import { useState } from "react";
import { Link } from "react-router-dom";
import { CalendarX2, Plus } from "lucide-react";
import { api } from "@/core/api";
import { useAuth } from "@/core/auth";
import { useAsync } from "@/core/hooks";
import { Button, Card, EmptyState, ErrorBox, Field, Input, PageHeader, Spinner } from "@/core/ui";
import { addDays, formatDateBR, todayIso, WEEKDAYS, weekdayOf, isValidIsoDate } from "@shared/dates";
import type { FinanceServiceRow } from "@shared/finance";
import { ServiceList } from "./ServiceList";

/**
 * Passo 1 do lançamento: escolher o culto. A contagem financeira é sempre vinculada
 * a um culto registrado no módulo de público (mesma sede, data e horário).
 */
export function LaunchPage() {
  const { campus, can } = useAuth();
  const [date, setDate] = useState(todayIso());
  const valid = isValidIsoDate(date);
  const day = useAsync(
    () => (campus && valid ? api.get<{ items: FinanceServiceRow[] }>("/finance/services", { campus_id: campus.id, from: date, to: date }) : Promise.resolve(null)),
    [campus?.id, date],
  );
  const pending = useAsync(
    () => (campus ? api.get<{ items: FinanceServiceRow[] }>("/finance/services", { campus_id: campus.id, from: addDays(todayIso(), -30), to: todayIso() }) : Promise.resolve(null)),
    [campus?.id],
  );
  const pendingRows = (pending.data?.items ?? []).filter((r) => !r.totals && r.service_date !== date);
  const registerUrl = `/cultos/registros/novo?data=${date}&depois=financeiro`;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Lançar dízimos e ofertas" description={`Escolha o culto da contagem · ${campus?.name ?? ""}`} />
      <div className="space-y-6">
        <Card title="Culto da contagem">
          <Field label="Data do culto" hint={valid ? WEEKDAYS[weekdayOf(date)] : undefined} className="max-w-xs">
            <Input type="date" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <div className="-mx-5 mt-4 border-t border-slate-100">
            {day.error && <div className="p-5"><ErrorBox message={day.error} onRetry={day.reload} /></div>}
            {day.loading && !day.data && <Spinner />}
            {day.data && day.data.items.length > 0 && <ServiceList rows={[...day.data.items].reverse()} showDate={false} />}
            {day.data && day.data.items.length === 0 && (
              <EmptyState
                icon={<CalendarX2 className="size-9" />}
                title={`Nenhum culto registrado em ${valid ? formatDateBR(date) : "—"}`}
                description="A contagem de ofertas fica vinculada ao registro de público do culto. Registre o culto primeiro; em seguida você volta direto para lançar as ofertas."
                action={can("attendance.create") ? (
                  <Link to={registerUrl}><Button icon={<Plus className="size-4" />}>Registrar público deste culto</Button></Link>
                ) : undefined}
              />
            )}
          </div>
          {day.data && day.data.items.length > 0 && can("attendance.create") && (
            <p className="mt-3 text-xs text-slate-500">
              O culto não está na lista? <Link to={registerUrl} className="font-medium text-brand-700 hover:underline">Registre o público dele primeiro</Link>.
            </p>
          )}
        </Card>

        {pendingRows.length > 0 && (
          <Card title={`Cultos sem contagem nos últimos 30 dias (${pendingRows.length})`} padded={false}>
            <ServiceList rows={pendingRows} />
          </Card>
        )}
      </div>
    </div>
  );
}
