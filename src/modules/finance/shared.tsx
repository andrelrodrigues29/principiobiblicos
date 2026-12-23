import { api } from "@/core/api";
import { useAsync } from "@/core/hooks";
import { cx } from "@/core/ui";
import type { FinanceOptions } from "@shared/finance";
import type { InputHTMLAttributes } from "react";

export function useFinanceOptions() {
  return useAsync(() => api.get<FinanceOptions>("/finance/options"), []);
}

const base =
  "block w-full rounded-lg border-0 bg-white px-3 py-2 text-right text-sm tabular-nums text-slate-900 shadow-sm ring-1 ring-inset ring-slate-300 placeholder:text-slate-300 focus:ring-2 focus:ring-inset focus:ring-brand-500 disabled:bg-slate-50 disabled:text-slate-500";

/** Quantidade inteira (cédulas, comprovantes, envelopes). */
export function QtyInput({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input type="text" inputMode="numeric" pattern="[0-9]*" placeholder="0" autoComplete="off" {...rest} className={cx(base, className)} />;
}

/** Valor em reais digitado livremente ("668", "668,00", "1.234,56"). */
export function MoneyInput({ className, invalid, ...rest }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs text-slate-400">R$</span>
      <input type="text" inputMode="decimal" placeholder="0,00" autoComplete="off" {...rest}
        className={cx(base, "pl-9", invalid && "ring-2 ring-red-500", className)} />
    </div>
  );
}
