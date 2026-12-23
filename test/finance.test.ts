import { describe, expect, it } from "vitest";
import { buildFinanceSummary, buildReportText, countTotals, formatMoney, parseMoney, type FinanceOptions, type FinanceServiceRow, type LinkedService } from "../shared/finance";

const opts: FinanceOptions = {
  funds: [
    { id: 1, name: "Ofertas", color: "#257de0", sort_order: 10, active: true },
    { id: 2, name: "Dízimos", color: "#00b894", sort_order: 20, active: true },
  ],
  denominations: [200, 500, 1000, 2000, 5000, 10000, 20000].map((v, i) => ({ id: i + 1, value_cents: v, kind: "cedula" as const, active: true })),
  methods: [
    { id: 1, name: "Cartão", sort_order: 10, active: true },
    { id: 2, name: "PIX", sort_order: 20, active: false },
  ],
};

// Exemplo real enviado pela igreja: culto de domingo 20/12/2026, 18:00
const exemplo = {
  cash: [
    { fund_id: 1, value_cents: 200, kind: "cedula" as const, quantity: 5 },
    { fund_id: 1, value_cents: 500, kind: "cedula" as const, quantity: 2 },
    { fund_id: 1, value_cents: 1000, kind: "cedula" as const, quantity: 3 },
    { fund_id: 1, value_cents: 2000, kind: "cedula" as const, quantity: 1 },
  ],
  methods: [{ fund_id: 1, method_id: 1, quantity: 9, amount_cents: 66800 }],
  envelopes: [{ fund_id: 1, quantity: 13 }],
};
const culto: LinkedService = {
  record_id: 1, campus_id: 1, campus_name: "Lagoinha Uberlândia", service_date: "2026-12-20", start_time: "18:00",
  service_type_name: "Culto Família", service_type_color: "#257de0", event_name: null, attendance_total: 300,
};

describe("dinheiro", () => {
  it("formata", () => {
    expect(formatMoney(73800)).toBe("738,00");
    expect(formatMoney(123456789)).toBe("1.234.567,89");
    expect(formatMoney(5)).toBe("0,05");
  });
  it("interpreta o que foi digitado", () => {
    expect(parseMoney("668")).toBe(66800);
    expect(parseMoney("668,00")).toBe(66800);
    expect(parseMoney("1.234,56")).toBe(123456);
    expect(parseMoney("1.234")).toBe(123400);
    expect(parseMoney("10.5")).toBe(1050);
    expect(parseMoney("R$ 70,00")).toBe(7000);
    expect(parseMoney("")).toBe(0);
    expect(parseMoney("12,345")).toBeNull();
    expect(parseMoney("abc")).toBeNull();
    expect(parseMoney("-5")).toBeNull();
  });
});

describe("contagem", () => {
  it("totais do exemplo", () => {
    const t = countTotals(exemplo);
    expect(t.cash_cents).toBe(7000);
    expect(t.methods_cents).toBe(66800);
    expect(t.total_cents).toBe(73800);
    expect(t.envelopes).toBe(13);
    expect(t.by_fund[1].total_cents).toBe(73800);
  });

  it("relatório no formato da igreja", () => {
    expect(buildReportText(culto, exemplo, opts)).toBe(
      [
        "*CONTAGEM OFERTAS*",
        "*Culto de domingo - noite - 18:00*",
        "- 20/12/2026",
        "",
        "*LAGOINHA UBERLÂNDIA*",
        "",
        "*ofertas*",
        "  2,00 - 10,00 (Quantidade de cédulas: 5)",
        "  5,00 - 10,00 (Quantidade de cédulas: 2)",
        " 10,00 - 30,00 (Quantidade de cédulas: 3)",
        " 20,00 - 20,00 (Quantidade de cédulas: 1)",
        " 50,00 - 0,00 (Quantidade de cédulas: 0)",
        "100,00 - 0,00 (Quantidade de cédulas: 0)",
        "200,00 - 0,00 (Quantidade de cédulas: 0)",
        "",
        "*TOTAL OFERTAS: 70,00*",
        "",
        "Comprovantes cartão: 9",
        "*TOTAL CARTÃO: 668,00*",
        "",
        "*Total de dinheiro e cartão: 738,00*",
        "",
        "TOTAL ENVELOPES: 13",
      ].join("\n"),
    );
  });

  it("valor total em moedas (exemplo de 20/12/2026, 10:00)", () => {
    const count = {
      cash: [
        { fund_id: 1, value_cents: 200, kind: "cedula" as const, quantity: 13 },
        { fund_id: 1, value_cents: 500, kind: "cedula" as const, quantity: 1 },
        { fund_id: 1, value_cents: 1000, kind: "cedula" as const, quantity: 2 },
        { fund_id: 1, value_cents: 2000, kind: "cedula" as const, quantity: 3 },
        { fund_id: 1, value_cents: 5000, kind: "cedula" as const, quantity: 4 },
      ],
      coins: [{ fund_id: 1, amount_cents: 350 }],
      methods: [{ fund_id: 1, method_id: 1, quantity: 3, amount_cents: 26500 }],
      envelopes: [{ fund_id: 1, quantity: 17 }],
    };
    const t = countTotals(count);
    expect(t.cash_cents).toBe(31450);
    expect(t.by_fund[1].coins_cents).toBe(350);
    expect(t.total_cents).toBe(57950);
    const txt = buildReportText({ ...culto, start_time: "10:00" }, count, opts);
    expect(txt).toContain("*Culto de domingo - manhã - 10:00*");
    expect(txt).toContain(" 50,00 - 200,00 (Quantidade de cédulas: 4)\n100,00 - 0,00 (Quantidade de cédulas: 0)\n200,00 - 0,00 (Quantidade de cédulas: 0)\n\nValor total em moedas: 3,50\n\n*TOTAL OFERTAS: 314,50*");
    expect(txt).toContain("Comprovantes cartão: 3\n*TOTAL CARTÃO: 265,00*");
    expect(txt).toContain("*Total de dinheiro e cartão: 579,50*");
    expect(txt).toContain("TOTAL ENVELOPES: 17");
    // sem moedas, a linha não aparece
    expect(buildReportText(culto, exemplo, opts)).not.toContain("moedas");
  });

  it("com dízimos e PIX", () => {
    const txt = buildReportText(
      { ...culto, start_time: "10:00", service_date: "2026-12-23", event_name: "Santa Ceia" },
      {
        cash: [...exemplo.cash, { fund_id: 2, value_cents: 10000, kind: "cedula", quantity: 2 }],
        methods: [...exemplo.methods, { fund_id: 2, method_id: 2, quantity: 3, amount_cents: 45000 }],
        envelopes: [{ fund_id: 1, quantity: 13 }, { fund_id: 2, quantity: 4 }],
      },
      opts,
    );
    expect(txt).toContain("*Culto de quarta - manhã - 10:00*");
    expect(txt).toContain("- Santa Ceia");
    expect(txt).toContain("*dízimos*");
    expect(txt).toContain("*TOTAL DÍZIMOS: 200,00*");
    expect(txt).toContain("Comprovantes pix: 3");
    expect(txt).toContain("*Total de dinheiro, cartão e pix: 1.388,00*");
    expect(txt).toContain("TOTAL ENVELOPES: 17");
  });
});

describe("painel", () => {
  const row = (date: string, total: number | null, people: number, type = "Culto Família"): FinanceServiceRow => ({
    record_id: Math.random(), service_date: date, start_time: "18:00", service_type_id: 1, service_type_name: type, service_type_color: "#257de0",
    event_name: null, attendance_total: people, count_id: total === null ? null : 1, counted_by: null,
    totals: total === null ? null : countTotals({ cash: [{ fund_id: 1, value_cents: total, kind: "cedula", quantity: 1 }], methods: [], envelopes: [] }),
  });
  it("totais, pendências e valor por pessoa", () => {
    const s = buildFinanceSummary(
      [row("2026-12-06", 50000, 200), row("2026-12-13", 30000, 200), row("2026-12-20", null, 300)],
      [row("2026-11-29", 40000, 100)],
      opts,
      { from: "2026-12-01", to: "2026-12-20" },
      "week",
    );
    expect(s.services).toBe(3);
    expect(s.counted).toBe(2);
    expect(s.pending).toBe(1);
    expect(s.total_cents).toBe(80000);
    expect(s.previous_total_cents).toBe(40000);
    expect(s.average_per_service_cents).toBe(40000);
    expect(s.per_person_cents).toBe(200); // R$ 800 / 400 pessoas (o culto sem contagem não entra)
    expect(s.series.reduce((a, b) => a + b.total_cents, 0)).toBe(80000);
    expect(s.by_fund.find((f) => f.fund_id === 1)!.total_cents).toBe(80000);
  });
});
