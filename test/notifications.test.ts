import { describe, expect, it } from "vitest";
import { buildServiceEmail, isEmail } from "../shared/notifications";
import type { FinanceOptions, LinkedService } from "../shared/finance";

const options: FinanceOptions = {
  funds: [{ id: 1, name: "Ofertas", color: "#257de0", sort_order: 10, active: true }],
  denominations: [200, 500, 1000, 2000, 5000, 10000, 20000].map((v, i) => ({ id: i + 1, value_cents: v, kind: "cedula" as const, active: true })),
  methods: [{ id: 1, name: "Cartão", sort_order: 10, active: true }],
};
const service: LinkedService = {
  record_id: 7, campus_id: 1, campus_name: "Lagoinha Uberlândia", service_date: "2026-12-20", start_time: "10:00",
  service_type_name: "Culto Família", service_type_color: "#257de0", event_name: null, attendance_total: 205,
};
const base = {
  appName: "Gestão Igreja",
  service,
  metrics: [
    { key: "pessoas_templo", label: "Pessoas no templo", active: true, sort_order: 10, include_in_total: true },
    { key: "voluntarios", label: "Voluntários", active: true, sort_order: 20, include_in_total: true },
    { key: "criancas", label: "Crianças", active: true, sort_order: 30, include_in_total: false },
  ],
  attendance: { pessoas_templo: 180, voluntarios: 25 },
  count: {
    cash: [{ fund_id: 1, value_cents: 200, kind: "cedula" as const, quantity: 13 }, { fund_id: 1, value_cents: 5000, kind: "cedula" as const, quantity: 4 }],
    coins: [{ fund_id: 1, amount_cents: 350 }],
    methods: [{ fund_id: 1, method_id: 1, quantity: 3, amount_cents: 26500 }],
    envelopes: [{ fund_id: 1, quantity: 17 }],
    counted_by: "Ana <e> Bruno",
    notes: null,
  },
  options,
  corrected: false,
  launchedBy: "Tesoureira",
  url: "https://exemplo.workers.dev/financeiro/cultos/7",
};

describe("e-mail do relatório", () => {
  it("assunto, público e ofertas", () => {
    const e = buildServiceEmail(base);
    expect(e.subject).toBe("Contagem do culto — Culto Família 20/12/2026 10:00 · Lagoinha Uberlândia");
    expect(e.text).toContain("Pessoas no templo: 180");
    expect(e.text).not.toContain("Crianças"); // não contado: fica de fora
    expect(e.text).toContain("Público total: 205");
    expect(e.text).toContain("Valor total em moedas: 3,50");
    expect(e.text).toContain("TOTAL OFERTAS: 229,50"); // sem asteriscos do WhatsApp
    expect(e.text).not.toContain("*TOTAL");
    expect(e.text).toContain("Total arrecadado: R$ 494,50");
    expect(e.text).toContain("Ver no sistema: https://exemplo.workers.dev/financeiro/cultos/7");
    expect(e.html).toContain("Ana &lt;e&gt; Bruno"); // conteúdo escapado no HTML
    expect(e.html).not.toContain("CORRIGIDO");
  });

  it("correção vem marcada", () => {
    const e = buildServiceEmail({ ...base, corrected: true });
    expect(e.subject.startsWith("[CORRIGIDO] ")).toBe(true);
    expect(e.text.startsWith("*** CORRIGIDO")).toBe(true);
    expect(e.html).toContain("CORRIGIDO");
  });

  it("valida remetente", () => {
    expect(isEmail("contagem@igreja.com.br")).toBe(true);
    expect(isEmail("contagem@igreja")).toBe(false);
    expect(isEmail("a b@c.com")).toBe(false);
  });
});
