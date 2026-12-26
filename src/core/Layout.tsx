import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { Building2, ChevronDown, LogOut, Menu, UserCircle2, X } from "lucide-react";
import { useAuth } from "./auth";
import { BrandLogo, useBranding } from "./branding";
import { webModules } from "@/modules";
import { cx } from "./ui";
import type { NavItem } from "./module";

function useVisibleNav() {
  const { access, campus } = useAuth();
  const visible = (item: NavItem) => {
    if (item.globalPermission) return access.can(item.globalPermission);
    if (item.permission) return access.canAny(Array.isArray(item.permission) ? item.permission : [item.permission], campus?.id ?? null);
    return true;
  };
  return webModules
    .map((m) => ({ ...m, nav: m.nav.filter(visible) }))
    .filter((m) => m.nav.length > 0);
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const groups = useVisibleNav();
  return (
    <nav className="flex flex-1 flex-col gap-6 overflow-y-auto px-3 py-4">
      {groups.map((g) => (
        <div key={g.id}>
          <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-sidebar-muted">{g.label}</p>
          <ul className="space-y-0.5">
            {g.nav.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    cx(
                      "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition",
                      isActive ? "bg-sidebar-active text-sidebar-fg" : "text-sidebar-text hover:bg-sidebar-hover hover:text-sidebar-fg",
                    )
                  }
                >
                  <item.icon className="size-4.5 shrink-0" />
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Brand() {
  const { branding } = useBranding();
  return (
    <div className="flex h-16 min-w-0 items-center gap-2.5 px-6">
      <BrandLogo branding={branding} className={cx("size-9 shrink-0 rounded-lg", branding.logo_url ? "bg-white p-0.5" : "ring-1 ring-white/20")} />
      <div className="min-w-0 leading-tight">
        <p className="truncate text-sm font-semibold text-sidebar-fg" title={branding.display_name}>{branding.display_name}</p>
        <p className="truncate text-[11px] text-sidebar-muted" title={branding.subtitle}>{branding.subtitle}</p>
      </div>
    </div>
  );
}

function CampusSwitcher() {
  const { me, campus, setCampusId } = useAuth();
  if (!me || me.campuses.length === 0) return null;
  if (me.campuses.length === 1)
    return (
      <span className="flex items-center gap-2 text-sm font-medium text-slate-700">
        <Building2 className="size-4 text-slate-400" /> {campus?.name}
      </span>
    );
  return (
    <label className="relative flex items-center gap-2 text-sm">
      <Building2 className="size-4 text-slate-400" />
      <span className="sr-only">Sede</span>
      <select
        value={campus?.id}
        onChange={(e) => setCampusId(Number(e.target.value))}
        className="appearance-none rounded-lg bg-transparent py-1.5 pr-7 pl-1 font-medium text-slate-700 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
      >
        {me.campuses.map((c) => (
          <option key={c.id} value={c.id}>{c.name}</option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-1.5 size-4 text-slate-400" />
    </label>
  );
}

export function Layout() {
  const { me, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const navigate = useNavigate();

  return (
    <div className="flex h-full">
      {/* menu lateral (desktop) */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar lg:flex">
        <Brand />
        <Sidebar />
      </aside>

      {/* menu lateral (celular) */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-72 flex-col bg-sidebar">
            <div className="flex items-center justify-between pr-3">
              <Brand />
              <button onClick={() => setOpen(false)} className="rounded p-1 text-sidebar-text" aria-label="Fechar menu">
                <X className="size-5" />
              </button>
            </div>
            <Sidebar onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-6">
          <button className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setOpen(true)} aria-label="Abrir menu">
            <Menu className="size-5" />
          </button>
          <CampusSwitcher />
          <div className="relative ml-auto">
            <button
              onClick={() => setMenu((v) => !v)}
              className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
            >
              <UserCircle2 className="size-6 text-slate-400" />
              <span className="hidden font-medium sm:inline">{me?.name}</span>
              <ChevronDown className="size-4 text-slate-400" />
            </button>
            {menu && (
              <div
                className="absolute right-0 mt-1 w-56 rounded-xl bg-white py-1 shadow-lg ring-1 ring-slate-200"
                onMouseLeave={() => setMenu(false)}
              >
                <div className="border-b border-slate-100 px-4 py-2.5">
                  <p className="truncate text-sm font-medium">{me?.name}</p>
                  <p className="truncate text-xs text-slate-500">{me?.email}</p>
                </div>
                <button
                  className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm hover:bg-slate-50"
                  onClick={() => { setMenu(false); navigate("/minha-conta"); }}
                >
                  <UserCircle2 className="size-4" /> Minha conta
                </button>
                <button
                  className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-red-600 hover:bg-red-50"
                  onClick={() => void logout()}
                >
                  <LogOut className="size-4" /> Sair
                </button>
              </div>
            )}
          </div>
        </header>
        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
