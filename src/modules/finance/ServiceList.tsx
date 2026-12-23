import { Link } from "react-router-dom";
import { ChevronRight, CircleDashed, CircleCheck } from "lucide-react";
import { Badge, cx, fmtNumber } from "@/core/ui";
import { formatDateBR, WEEKDAYS_SHORT, weekdayOf } from "@shared/dates";
import { formatBRL, type FinanceServiceRow } from "@shared/finance";

/** Lista de cultos com a situação da contagem (lançada / pendente). Cada item abre a contagem do culto. */
export function ServiceList({ rows, showDate = true }: { rows: FinanceServiceRow[]; showDate?: boolean }) {
  return (
    <ul className="divide-y divide-slate-100">
      {rows.map((r) => (
        <li key={r.record_id}>
          <Link to={`/financeiro/cultos/${r.record_id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50">
            {r.totals ? <CircleCheck className="size-5 shrink-0 text-green-600" aria-label="Lançado" /> : <CircleDashed className="size-5 shrink-0 text-amber-500" aria-label="Pendente" />}
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-900">
                {showDate && <span className="tabular-nums">{formatDateBR(r.service_date)} <span className="font-normal text-slate-400">{WEEKDAYS_SHORT[weekdayOf(r.service_date)]}</span></span>}
                <span className="tabular-nums">{r.start_time}</span>
                <Badge color={r.service_type_color}>{r.service_type_name}</Badge>
                {r.event_name && <span className="truncate text-xs font-normal text-slate-500">{r.event_name}</span>}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                Público {fmtNumber(r.attendance_total)}
                {r.totals && <> · {fmtNumber(r.totals.envelopes)} envelope(s){r.counted_by && <> · {r.counted_by}</>}</>}
              </p>
            </div>
            <div className="text-right">
              {r.totals ? (
                <>
                  <p className="text-sm font-semibold tabular-nums text-slate-900">{formatBRL(r.totals.total_cents)}</p>
                  <p className="text-xs tabular-nums text-slate-500">
                    {r.attendance_total ? `${formatBRL(Math.round(r.totals.total_cents / r.attendance_total))}/pessoa` : ""}
                  </p>
                </>
              ) : (
                <span className={cx("rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-200")}>Lançar</span>
              )}
            </div>
            <ChevronRight className="size-4 shrink-0 text-slate-300" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
