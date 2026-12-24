import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { BRANDING_DEFAULTS, themeVariables, type Branding } from "@shared/branding";
import { api } from "./api";
import { useAuth } from "./auth";

const DEFAULT: Branding = { ...BRANDING_DEFAULTS, primary_color: null, logo_url: null };
const CACHE_KEY = "branding";

interface BrandingCtx {
  branding: Branding;
  reload: () => Promise<void>;
}
const Ctx = createContext<BrandingCtx>({ branding: DEFAULT, reload: async () => {} });

/** Aplica a aparência no documento: variáveis de cor, título, ícone e cor do navegador. */
export function applyBranding(b: Branding) {
  const root = document.documentElement;
  // limpa variáveis antigas antes de aplicar as novas
  for (const k of [...root.style]) if (k.startsWith("--color-brand-") || k.startsWith("--color-sidebar")) root.style.removeProperty(k);
  for (const [k, v] of Object.entries(themeVariables(b))) root.style.setProperty(k, v);
  document.title = b.display_name;
  const icon = document.querySelector<HTMLLinkElement>("link[rel=icon]");
  if (icon) {
    icon.href = b.logo_url ?? "/favicon.svg";
    icon.type = b.logo_url ? "" : "image/svg+xml";
  }
  const vars = themeVariables(b);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", vars["--color-sidebar"] ?? "#1e3a8a");
}

function cached(): Branding | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? { ...DEFAULT, ...JSON.parse(raw) } : null;
  } catch {
    return null;
  }
}

// aplica a última aparência conhecida já no carregamento (evita "piscar" a cor padrão)
const initial = cached();
if (initial && typeof document !== "undefined") applyBranding(initial);

export function BrandingProvider({ children }: { children: ReactNode }) {
  const { me, campus, loading } = useAuth();
  const [branding, setBranding] = useState<Branding>(initial ?? DEFAULT);

  const reload = useCallback(async () => {
    try {
      const b = me
        ? await api.get<Branding>("/branding", campus ? { campus_id: campus.id } : undefined)
        : await api.get<Branding>("/branding/public");
      setBranding(b);
      localStorage.setItem(CACHE_KEY, JSON.stringify(b));
    } catch {
      /* mantém a aparência atual */
    }
  }, [me, campus]);

  useEffect(() => {
    if (!loading) void reload();
  }, [loading, reload]);
  useEffect(() => applyBranding(branding), [branding]);

  const value = useMemo(() => ({ branding, reload }), [branding, reload]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useBranding = () => useContext(Ctx);

/** Logo da igreja (ou o ícone do sistema), em um quadrado com cantos arredondados. */
export function BrandLogo({ branding, className }: { branding: Pick<Branding, "logo_url" | "display_name">; className?: string }) {
  return branding.logo_url ? (
    <img src={branding.logo_url} alt={branding.display_name} className={`object-contain ${className ?? ""}`} />
  ) : (
    <img src="/favicon.svg" alt="" className={className} />
  );
}
