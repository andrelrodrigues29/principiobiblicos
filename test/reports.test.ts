import { describe, expect, it } from "vitest";
import { csvCell, definitionSchema, displayBucket, evalFormula, formatCell, formulaEvalOrder, parseFormula, resolvePeriod } from "../shared/reports";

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

describe("ordem de avaliação das fórmulas", () => {
  const col = (id: string, deps: string[]) => ({ id, deps });
  const order = (cols: { id: string; deps: string[] }[]) => formulaEvalOrder(cols, (c) => c.deps)?.map((c) => c.id);

  it("fórmula que referencia coluna de fórmula posterior é avaliada depois dela", () => {
    // "dobro" aparece antes de "base", mas depende dela
    expect(order([col("dobro", ["base"]), col("base", []), col("valor", [])])).toEqual(["base", "dobro", "valor"]);
  });
  it("cadeia de dependências sai da mais básica para a mais dependente", () => {
    expect(order([col("c", ["b"]), col("b", ["a"]), col("a", [])])).toEqual(["a", "b", "c"]);
  });
  it("sem dependências, mantém a ordem das colunas", () => {
    expect(order([col("a", []), col("b", [])])).toEqual(["a", "b"]);
  });
  it("referências a colunas de campo não afetam a ordem", () => {
    expect(order([col("a", ["campo1"]), col("b", ["campo2"])])).toEqual(["a", "b"]);
  });
  it("referência circular e autorreferência retornam null", () => {
    expect(formulaEvalOrder([col("a", ["b"]), col("b", ["a"])], (c) => c.deps)).toBeNull();
    expect(formulaEvalOrder([col("a", ["a"])], (c) => c.deps)).toBeNull();
  });
});

describe("CSV", () => {
  it("neutraliza texto com cara de fórmula", () => {
    expect(csvCell("=2+2")).toBe("'=2+2");
    expect(csvCell("+SUM(A1:A2)")).toBe("'+SUM(A1:A2)");
    expect(csvCell("-2+3")).toBe("'-2+3");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell("  =cmd")).toBe("'  =cmd"); // espaços antes não escapam
    expect(csvCell("\t=cmd")).toBe("'\t=cmd");
  });
  it("texto comum passa intacto; aspas só quando precisa", () => {
    expect(csvCell("Maria Silva")).toBe("Maria Silva");
    expect(csvCell("a=b")).toBe("a=b"); // só o início importa
    expect(csvCell("Oferta; dízimo")).toBe('"Oferta; dízimo"');
    expect(csvCell('disse "oi"')).toBe('"disse ""oi"""');
    expect(csvCell("=a;b")).toBe(`"'=a;b"`); // neutraliza e ainda coloca aspas
  });
});
