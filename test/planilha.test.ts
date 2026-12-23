import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyzeImport, buildTemplateCsv, parseCount, parseCsv, parseDate, parseTime, resolveService, type ImportContext } from "../shared/importer";
import type { Metric } from "../shared/types";

const metric = (id: number, key: string, label: string, required = false, category: Metric["category"] = "pessoas"): Metric => ({
  id, key, label, description: null, category, include_in_total: key === "pessoas_templo" || key === "voluntarios", required, sort_order: id * 10, active: true,
});
const ctx: ImportContext = {
  metrics: [
    metric(1, "pessoas_templo", "Pessoas no templo", true),
    metric(2, "voluntarios", "Voluntários"),
    metric(3, "criancas", "Crianças"),
    metric(4, "visitantes", "Visitantes"),
    metric(5, "consolidados", "Pessoas consolidadas"),
    metric(6, "carros", "Carros estacionados", false, "veiculos"),
    metric(7, "motos", "Motos estacionadas", false, "veiculos"),
  ],
  serviceTypes: [
    { id: 1, name: "Culto Família", active: true },
    { id: 2, name: "Culto Fé", active: true },
    { id: 3, name: "CRIE", active: true },
    { id: 4, name: "Culto Hero", active: true },
    { id: 5, name: "Worship Night", active: true },
    { id: 6, name: "Culto Especial", active: true },
  ],
  schedules: [
    { service_type_id: 1, weekday: 0, start_time: "10:00", active: true },
    { service_type_id: 2, weekday: 3, start_time: "20:00", active: true },
  ],
};

describe("leitura de valores", () => {
  it("datas e horários", () => {
    expect(parseDate("30/092026")).toBe("2026-09-30");
    expect(parseDate("5/4/2026")).toBe("2026-04-05");
    expect(parseDate("2026-04-05")).toBe("2026-04-05");
    expect(parseDate("31/02/2026")).toBeNull();
    expect(parseTime("18:00:00")).toBe("18:00");
    expect(parseTime("9:30")).toBe("09:30");
    expect(parseTime("19h30")).toBe("19:30");
    expect(parseTime("19h")).toBe("19:00");
    expect(parseTime("Outro")).toBeNull();
  });

  it("contagens", () => {
    expect(parseCount("03").value).toBe(3);
    expect(parseCount("12,0").value).toBe(12);
    expect(parseCount("Nenhuma").value).toBe(0);
    expect(parseCount("").value).toBeUndefined();
    expect(parseCount("Não perguntamos ").value).toBeUndefined();
    expect(parseCount("0&&0").error).toBeTruthy();
  });

  it("CSV com ponto e vírgula e aspas", () => {
    const { headers, rows } = parseCsv('\uFEFFData;Obs\r\n01/01/2026;"texto; com ""aspas"""\r\n');
    expect(headers).toEqual(["Data", "Obs"]);
    expect(rows[0][1]).toBe('texto; com "aspas"');
  });
});

describe("nome do culto", () => {
  const r = (raw: string, date = "2026-04-08", time = "20:00") => resolveService(raw, date, time, ctx);
  it("unifica variações e reaproveita os tipos cadastrados", () => {
    expect(r("culto fé")).toMatchObject({ name: "Culto Fé", id: 2 });
    expect(r("Culto Fé ")).toMatchObject({ name: "Culto Fé", id: 2 });
    expect(r("Culto Familia ")).toMatchObject({ name: "Culto Família", id: 1 });
    expect(r("Crie")).toMatchObject({ name: "CRIE", id: 3 });
    expect(r("hero")).toMatchObject({ name: "Culto Hero", id: 4 });
    expect(r("Culto Worship Nigth ")).toMatchObject({ name: "Worship Night", id: 5 });
  });
  it("tipos novos e eventos", () => {
    expect(r("Culto de ceia")).toMatchObject({ name: "Culto de Ceia", id: null });
    expect(r("Culto Shine")).toMatchObject({ name: "Culto Shine", id: null });
    expect(r("Conf. Flame - Culto Familia ")).toMatchObject({ name: "Culto Família", event: "Conf. Flame - Culto Familia" });
    expect(r("Conferência Páscoa X")).toMatchObject({ name: "Culto Especial", event: "Conferência Páscoa X" });
    expect(r("culto fé (pós jogo copa)")).toMatchObject({ name: "Culto Fé", event: "culto fé (pós jogo copa)" });
  });
  it("em branco: usa a agenda, depois o dia da semana", () => {
    expect(r("", "2026-12-13", "10:00")).toMatchObject({ name: "Culto Família", inferred: true }); // agenda
    expect(r("", "2025-04-02", "19:00")).toMatchObject({ name: "Culto Fé", inferred: true }); // quarta
    expect(r("", "2025-01-25", "18:00")).toMatchObject({ name: "Culto Especial", inferred: true }); // sábado
  });
});

describe("análise do arquivo", () => {
  it("exportação do Google Forms", () => {
    const a = analyzeImport(readFileSync("test/fixtures/planilha-exemplo.csv", "utf8"), ctx);
    expect(a.format).toBe("google-forms");
    expect(a.missingRequired).toEqual([]);
    expect(a.totalRows).toBe(21);
    expect(a.records).toHaveLength(20);
    expect(a.duplicates).toHaveLength(1);
    expect(a.records.find((r) => r.service_date === "2026-12-06")!.values.motos).toBe(5); // envio mais recente
    expect(a.records.find((r) => r.service_date === "2026-04-29")!.responsible_name).toBeNull();
    expect(a.newServiceTypes.sort()).toEqual(["Culto de Ceia"]);
    expect(a.warnings.some((w) => w.message.includes("0&&0"))).toBe(true);
  });

  it("modelo do sistema: gera e reimporta sem perdas", () => {
    const csv = buildTemplateCsv(ctx.metrics, ctx.serviceTypes);
    const a = analyzeImport(csv, ctx);
    expect(a.format).toBe("modelo");
    expect(a.columns.every((c) => c.mappedTo)).toBe(true);
    expect(a.errors).toEqual([]);
    expect(a.records).toHaveLength(3);
    expect(a.records[2]).toMatchObject({ service_date: "2025-01-12", start_time: "18:00", service_type_id: 1, event_name: "Santa Ceia" });
  });

  it("aponta colunas obrigatórias ausentes e linhas inválidas", () => {
    expect(analyzeImport("Culto;Visitantes\nCulto Fé;3\n", ctx).missingRequired).toEqual(["Data", "Horário", "Pessoas no templo"]);
    const a = analyzeImport("Data;Horário;Pessoas no templo\n01/01/2026;10:00;100\n32/01/2026;10:00;5\n02/01/2026;19:00;\n", ctx);
    expect(a.records).toHaveLength(1);
    expect(a.errors.map((e) => e.line)).toEqual([3, 4]);
  });
});
