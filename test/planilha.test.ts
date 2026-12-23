import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { classifyService, normalizeRows, parseCount, parseCsv, parseDateBR, parseTime, toSql } from "../scripts/lib/planilha.mjs";

describe("importação da planilha", () => {
  it("corrige datas e horários", () => {
    expect(parseDateBR("30/092026")).toBe("2026-09-30");
    expect(parseDateBR("5/4/2026")).toBe("2026-04-05");
    expect(parseDateBR("31/02/2026")).toBeNull();
    expect(parseTime("18:00:00")).toBe("18:00");
    expect(parseTime("9:30")).toBe("09:30");
    expect(parseTime("Outro")).toBeNull();
  });

  it("interpreta contagens", () => {
    expect(parseCount("03").value).toBe(3);
    expect(parseCount("Nenhuma").value).toBe(0);
    expect(parseCount("").value).toBeUndefined();
    expect(parseCount("Não perguntamos ").value).toBeUndefined();
    expect(parseCount("0&&0").error).toBeTruthy();
  });

  it("unifica os nomes de culto", () => {
    expect(classifyService("culto fé", "2026-04-08").type).toBe("Culto Fé");
    expect(classifyService("Culto Fé ", "2026-04-08").type).toBe("Culto Fé");
    expect(classifyService("Culto Familia ", "2026-04-05").type).toBe("Culto Família");
    expect(classifyService("Crie", "2026-04-06").type).toBe("CRIE");
    expect(classifyService("hero", "2026-06-26").type).toBe("Culto Hero");
    expect(classifyService("Culto Worship Nigth ", "2026-09-19").type).toBe("Worship Night");
    expect(classifyService("Culto de ceia", "2026-10-11").type).toBe("Culto de Ceia");
    const conf = classifyService("Conf. Flame - Culto Familia ", "2026-08-30");
    expect(conf).toMatchObject({ type: "Culto Família", event: "Conf. Flame - Culto Familia" });
    expect(classifyService("Conferência Páscoa X", "2026-04-03")).toMatchObject({ type: "Culto Especial", event: "Conferência Páscoa X" });
    expect(classifyService("culto fé (pós jogo copa)", "2026-06-25")).toMatchObject({ type: "Culto Fé", event: "culto fé (pós jogo copa)" });
    // sem nome: deduz pelo dia da semana
    expect(classifyService("", "2025-04-02")).toMatchObject({ type: "Culto Fé", inferred: true });
    expect(classifyService("", "2025-01-25")).toMatchObject({ type: "Culto Especial", inferred: true });
  });

  it("processa o arquivo de exemplo", () => {
    const rows = parseCsv(readFileSync("test/fixtures/planilha-exemplo.csv", "utf8"));
    const { records, report } = normalizeRows(rows);
    expect(report.total).toBe(21);
    expect(records).toHaveLength(20);
    expect(report.duplicates).toHaveLength(1);
    const dup = records.find((r: { service_date: string }) => r.service_date === "2026-12-06");
    expect(dup.values.motos).toBe(5); // mantido o envio mais recente
    expect(records.find((r: { service_date: string }) => r.service_date === "2026-04-29").responsible_name).toBeNull();
    const sql = toSql(records, 1);
    expect(sql).toContain("INSERT OR IGNORE INTO att_records");
    expect(sql.match(/INSERT OR IGNORE INTO att_records/g)).toHaveLength(20);
  });
});
