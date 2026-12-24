/**
 * Aparência (identidade visual) por sede.
 *
 * A personalização é deliberadamente limitada a pontos que não quebram o
 * desenho do sistema: nome exibido, subtítulo, logo, cor principal e estilo
 * do menu lateral. A cor escolhida é ajustada automaticamente quando
 * necessário para que textos brancos sobre ela continuem legíveis (WCAG AA).
 */

export type SidebarStyle = "brand" | "dark" | "light";

/** Configuração salva (null = herdar do padrão geral / do sistema). */
export interface BrandingSettings {
  display_name: string | null;
  subtitle: string | null;
  primary_color: string | null;
  sidebar_style: SidebarStyle | null;
  logo_version: string | null; // presença de logo + versão para cache
}

/** Aparência efetiva, já com as heranças resolvidas. */
export interface Branding {
  display_name: string;
  subtitle: string;
  primary_color: string | null; // null = cor original do sistema
  sidebar_style: SidebarStyle;
  logo_url: string | null;
}

export const BRANDING_DEFAULTS = {
  display_name: "Gestão Igreja",
  subtitle: "Painel administrativo",
  primary_color: "#1d4ed8",
  sidebar_style: "brand" as SidebarStyle,
};

export const SIDEBAR_STYLES: { value: SidebarStyle; label: string; description: string }[] = [
  { value: "brand", label: "Na cor principal", description: "Menu na cor da igreja, texto claro" },
  { value: "dark", label: "Escuro", description: "Menu grafite, discreto" },
  { value: "light", label: "Claro", description: "Menu branco, destaque na cor principal" },
];

/** Cores sugeridas (todas com bom contraste para texto branco). */
export const CURATED_COLORS: { name: string; hex: string }[] = [
  { name: "Azul", hex: "#1d4ed8" },
  { name: "Índigo", hex: "#4338ca" },
  { name: "Roxo", hex: "#6d28d9" },
  { name: "Vinho", hex: "#9f1239" },
  { name: "Vermelho", hex: "#b91c1c" },
  { name: "Laranja", hex: "#c2410c" },
  { name: "Dourado", hex: "#a16207" },
  { name: "Marrom", hex: "#7c2d12" },
  { name: "Verde", hex: "#15803d" },
  { name: "Petróleo", hex: "#0f766e" },
  { name: "Ciano", hex: "#0e7490" },
  { name: "Grafite", hex: "#334155" },
];

export const LOGO_MAX_BYTES = 400 * 1024;
export const LOGO_MIME = ["image/png", "image/jpeg", "image/webp"] as const;
export const NAME_MAX = 60;
export const SUBTITLE_MAX = 80;

export const isHexColor = (s: string) => /^#[0-9a-f]{6}$/i.test(s);

// ---------------------------------------------------------------------------
// Cores
// ---------------------------------------------------------------------------

type RGB = [number, number, number];

export function hexToRgb(hex: string): RGB {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex([r, g, b]: RGB): string {
  return `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;
}

const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const WHITE: RGB = [255, 255, 255];
const BLACK: RGB = [0, 0, 0];

function luminance([r, g, b]: RGB): number {
  const f = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(hexToRgb(a));
  const lb = luminance(hexToRgb(b));
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * Garante contraste mínimo de texto branco sobre a cor, escurecendo-a aos
 * poucos se preciso. Devolve a cor usada e se houve ajuste.
 */
export function ensureContrast(hex: string, min = 4.5): { hex: string; adjusted: boolean } {
  let rgb = hexToRgb(hex);
  let out = hex.toLowerCase();
  let steps = 0;
  while (contrastRatio(out, "#ffffff") < min && steps < 40) {
    rgb = mix(rgb, BLACK, 0.06);
    out = rgbToHex(rgb);
    steps++;
  }
  return { hex: out, adjusted: steps > 0 };
}

export type BrandScale = Record<"50" | "100" | "200" | "300" | "500" | "600" | "700" | "800" | "900", string>;

/** Escala de tons a partir da cor principal (a cor vira o tom 600). */
export function brandScale(primary: string): BrandScale {
  const base = hexToRgb(ensureContrast(primary).hex);
  return {
    "50": rgbToHex(mix(base, WHITE, 0.93)),
    "100": rgbToHex(mix(base, WHITE, 0.85)),
    "200": rgbToHex(mix(base, WHITE, 0.72)),
    "300": rgbToHex(mix(base, WHITE, 0.55)),
    "500": rgbToHex(mix(base, WHITE, 0.12)),
    "600": rgbToHex(base),
    "700": rgbToHex(mix(base, BLACK, 0.18)),
    "800": rgbToHex(mix(base, BLACK, 0.32)),
    "900": rgbToHex(mix(base, BLACK, 0.45)),
  };
}

/**
 * Variáveis CSS do tema (Tailwind usa var(--color-...)). Aplicadas no :root
 * para o sistema todo, ou num contêiner para a pré-visualização.
 */
export function themeVariables(b: Pick<Branding, "primary_color" | "sidebar_style">): Record<string, string> {
  const vars: Record<string, string> = {};
  const scale = b.primary_color ? brandScale(b.primary_color) : null;
  if (scale) for (const [k, v] of Object.entries(scale)) vars[`--color-brand-${k}`] = v;
  const s900 = scale?.["900"] ?? "#1e3a8a";
  const s50 = scale?.["50"] ?? "#eff6ff";
  const s700 = scale?.["700"] ?? "#1e40af";
  switch (b.sidebar_style) {
    case "dark":
      Object.assign(vars, {
        "--color-sidebar": "#0f172a", "--color-sidebar-fg": "#ffffff", "--color-sidebar-text": "#cbd5e1",
        "--color-sidebar-muted": "#64748b", "--color-sidebar-hover": "rgb(255 255 255 / 0.06)", "--color-sidebar-active": "rgb(255 255 255 / 0.1)",
        "--color-sidebar-border": "transparent",
      });
      break;
    case "light":
      Object.assign(vars, {
        "--color-sidebar": "#ffffff", "--color-sidebar-fg": s700, "--color-sidebar-text": "#475569",
        "--color-sidebar-muted": "#94a3b8", "--color-sidebar-hover": "#f1f5f9", "--color-sidebar-active": s50,
        "--color-sidebar-border": "#e2e8f0",
      });
      break;
    default:
      Object.assign(vars, {
        "--color-sidebar": s900, "--color-sidebar-fg": "#ffffff", "--color-sidebar-text": "rgb(255 255 255 / 0.82)",
        "--color-sidebar-muted": "rgb(255 255 255 / 0.55)", "--color-sidebar-hover": "rgb(255 255 255 / 0.1)", "--color-sidebar-active": "rgb(255 255 255 / 0.16)",
        "--color-sidebar-border": "transparent",
      });
  }
  return vars;
}

/** Resolve a aparência efetiva: sede → padrão geral → padrão do sistema. */
export function resolveBranding(
  campus: BrandingSettings | null,
  global: BrandingSettings | null,
  logoUrl: (scope: "global" | "campus", version: string) => string,
): Branding {
  const pick = <K extends keyof BrandingSettings>(k: K) => campus?.[k] ?? global?.[k] ?? null;
  const logo = campus?.logo_version ? logoUrl("campus", campus.logo_version) : global?.logo_version ? logoUrl("global", global.logo_version) : null;
  return {
    display_name: pick("display_name") || BRANDING_DEFAULTS.display_name,
    subtitle: pick("subtitle") || BRANDING_DEFAULTS.subtitle,
    primary_color: pick("primary_color"),
    sidebar_style: (pick("sidebar_style") as SidebarStyle | null) ?? BRANDING_DEFAULTS.sidebar_style,
    logo_url: logo,
  };
}

/** Confere a assinatura do arquivo (não confia na extensão nem no tipo informado). */
export function sniffImage(bytes: Uint8Array): (typeof LOGO_MIME)[number] | null {
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length > 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}
