import { describe, expect, it } from "vitest";
import { CURATED_COLORS, brandScale, contrastRatio, ensureContrast, resolveBranding, sniffImage, themeVariables } from "../shared/branding";

describe("cores da aparência", () => {
  it("cores sugeridas têm contraste AA com texto branco", () => {
    for (const c of CURATED_COLORS) expect(contrastRatio(c.hex, "#ffffff"), c.name).toBeGreaterThanOrEqual(4.5);
  });
  it("cor clara é escurecida até ficar legível", () => {
    const r = ensureContrast("#ffe066"); // amarelo claro
    expect(r.adjusted).toBe(true);
    expect(contrastRatio(r.hex, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(ensureContrast("#1d4ed8")).toEqual({ hex: "#1d4ed8", adjusted: false });
  });
  it("escala: 600 é a cor, tons claros e escuros em ordem", () => {
    const s = brandScale("#15803d");
    expect(s["600"]).toBe("#15803d");
    const lum = (h: string) => contrastRatio(h, "#000000");
    expect(lum(s["50"])).toBeGreaterThan(lum(s["100"]));
    expect(lum(s["100"])).toBeGreaterThan(lum(s["600"]));
    expect(lum(s["600"])).toBeGreaterThan(lum(s["900"]));
    // texto do tom 700 sobre o fundo 50 (item ativo do menu claro) continua legível
    expect(contrastRatio(s["700"], s["50"])).toBeGreaterThanOrEqual(4.5);
  });
  it("sem cor escolhida, não altera as cores originais", () => {
    const v = themeVariables({ primary_color: null, sidebar_style: "brand" });
    expect(Object.keys(v).some((k) => k.startsWith("--color-brand-"))).toBe(false);
    expect(v["--color-sidebar"]).toBe("#1e3a8a");
  });
});

describe("herança da aparência", () => {
  const url = (scope: string, v: string) => `${scope}:${v}`;
  it("sede → padrão geral → sistema", () => {
    const global = { display_name: "Igreja Central", subtitle: null, primary_color: "#6d28d9", sidebar_style: "dark" as const, logo_version: "g1" };
    const campus = { display_name: null, subtitle: "Congregação Norte", primary_color: null, sidebar_style: "light" as const, logo_version: null };
    expect(resolveBranding(campus, global, url)).toEqual({
      display_name: "Igreja Central", subtitle: "Congregação Norte", primary_color: "#6d28d9", sidebar_style: "light", logo_url: "global:g1",
    });
    expect(resolveBranding(null, null, url)).toEqual({
      display_name: "Gestão Igreja", subtitle: "Painel administrativo", primary_color: null, sidebar_style: "brand", logo_url: null,
    });
  });
});

describe("logo", () => {
  it("aceita só PNG, JPG e WebP pela assinatura", () => {
    expect(sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe("image/png");
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImage(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
    expect(sniffImage(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'))).toBeNull();
    expect(sniffImage(new TextEncoder().encode("GIF89a........"))).toBeNull();
  });
});
