import type { ReactNode } from "react";

export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-full items-center justify-center bg-gradient-to-br from-brand-900 via-brand-700 to-brand-500 px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-6 flex flex-col items-center text-white">
          <img src="/favicon.svg" alt="" className="mb-3 size-12 rounded-xl ring-2 ring-white/30" />
          <h1 className="text-xl font-semibold">{title}</h1>
          {subtitle && <p className="mt-1 text-center text-sm text-blue-100">{subtitle}</p>}
        </div>
        <div className="rounded-2xl bg-white p-6 shadow-xl sm:p-8">{children}</div>
      </div>
    </div>
  );
}
