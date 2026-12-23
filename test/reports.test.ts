import { describe, expect, it } from "vitest";
import { definitionSchema, displayBucket, evalFormula, formatCell, parseFormula, resolvePeriod } from "../shared/reports";

const calc = (expr: string, vals: Record<string, number | null>) => evalFormula(parseFormula(expr), (r) => vals[r.toLowerCase()] ?? null);

describe("fórmulas", () => {
  it("operações, precedência e referências por nome", () => {
    expect(calc("[Total] / [Público]", { total: 738, "público": 320 })).toBeCloseTo(2.30625);
    expect(calc("2 + 3 * 4", {})).toBe(14);
    expect(calc("(2 + 3) * 4", {})).toBe(20);
    expect(calc("-[a] + 10", { a: 4 })).toBe(6);
    expect(calc("1,5 * 2", {})).toBe(3); // vírgula decimal
    expect(calc("round([a] / [b] * 100, 1)", { a: 1, b: 3 })).toBe(33.3);
  });
  it("divisão por zero e vazios dão vazio", () => {
    expect(calc("[a] / [b]", { a: 1, b: 0 })).toBeNull();
    expect(calc("[a] + 1", { a: null })).toBeNull();
    expect(calc("coalesce([a], 0) + 1", { a: null })).toBe(1);
  });
  it("funções e condições", () => {
    expect(calc("if([a] > 100, 1, 0)", { a: 150 })).toBe(1);
    expect(calc("max([a], [b], 3)", { a: 1, b: 7 })).toBe(7);
    expect(calc("min(2; 5)", {})).toBe(2); // ; como separador (padrão do Excel em português)
    expect(calc("abs(-4)", {})).toBe(4);
  });
  it("erros amigáveis", () => {
    expect(() => parseFormula("[a] / ")).toThrow(/incompleta/);
    expect(() => parseFormula("([a] + 1")).toThrow(/parêntese/);
    expect(() => parseFormula("soma([a])")).toThrow(/Função desconhecida/);
    expect(() => parseFormula("[a")).toThrow(/colchete/);
    expect(() => parseFormula("fetch('x')")).toThrow();
  });
});

describe("períodos", () => {
  const today = "2026-12-23"; // quarta-feira
  it("predefinidos", () => {
    expect(resolvePeriod({ preset: "this_month" }, today)).toMatchObject({ from: "2026-12-01", to: today });
    expect(resolvePeriod({ preset: "last_month" }, today)).toMatchObject({ from: "2026-11-01", to: "2026-11-30" });
    expect(resolvePeriod({ preset: "this_week" }, today)).toMatchObject({ from: "2026-12-21", to: today });
    expect(resolvePeriod({ preset: "last_30" }, today)).toMatchObject({ from: "2026-11-24" });
    expect(resolvePeriod({ preset: "this_quarter" }, today)).toMatchObject({ from: "2026-10-01" });
    expect(resolvePeriod({ preset: "last_year" }, today)).toMatchObject({ from: "2025-01-01", to: "2025-12-31" });
    expect(resolvePeriod({ preset: "last_12_months" }, today)).toMatchObject({ from: "2026-01-01" });
    expect(resolvePeriod({ preset: "all" }, today)).toMatchObject({ from: null, to: null });
  });
  it("virada de ano no mês passado", () => {
    expect(resolvePeriod({ preset: "last_month" }, "2027-01-10")).toMatchObject({ from: "2026-12-01", to: "2026-12-31" });
  });
  it("personalizado", () => {
    expect(resolvePeriod({ preset: "custom", from: "2026-03-01", to: "2026-03-31" }, today).label).toBe("01/03/2026 a 31/03/2026");
  });
});

describe("formatação", () => {
  it("valores e agrupamentos de data", () => {
    expect(formatCell(1234.5, { type: "money", format: "auto", decimals: null })).toBe("R$\u00a01.234,50");
    expect(formatCell(36.0902, { type: "number", format: "percent", decimals: 1 })).toBe("36,1%");
    expect(formatCell(1668, { type: "number", format: "auto", decimals: null })).toBe("1.668");
    expect(formatCell("2026-12-20", { type: "date", format: "auto", decimals: null })).toBe("20/12/2026");
    expect(displayBucket("2026-03", "month")).toBe("mar/2026");
    expect(displayBucket(0, "weekday")).toBe("Domingo");
    expect(displayBucket(12, "monthname")).toBe("Dezembro");
    expect(displayBucket("2026-T4", "quarter")).toBe("2026 · T4");
  });
});

describe("definição", () => {
  it("recusa identificadores e campos fora do padrão", () => {
    const base = { source: "x", mode: "grouped", period: { preset: "all" }, columns: [{ id: "c1", kind: "field", field: "a" }], view: { type: "table" } };
    expect(definitionSchema.safeParse(base).success).toBe(true);
    expect(definitionSchema.safeParse({ ...base, columns: [{ id: 'c1"; DROP', kind: "field", field: "a" }] }).success).toBe(false);
    expect(definitionSchema.safeParse({ ...base, columns: [{ id: "c1", kind: "field", field: "a", agg: "group_concat" }] }).success).toBe(false);
    expect(definitionSchema.safeParse({ ...base, limit: 999999 }).success).toBe(false);
  });
});
