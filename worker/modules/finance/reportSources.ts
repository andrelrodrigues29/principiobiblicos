import { dim, measure, type ReportSource } from "../reports/registry";
import { serviceFields } from "../attendance/reportSources";

const totalSql = "(t.cash_cents + t.coins_cents + t.methods_cents)";

export const financeReportSources: ReportSource[] = [
  {
    id: "finance.counts",
    label: "Contagens de dízimos e ofertas",
    module: "finance",
    moduleLabel: "Financeiro",
    description: "Uma linha por culto contado: totais em dinheiro, moedas, cada forma de recebimento, cada fundo, envelopes e público.",
    permission: "finance.view",
    campusScoped: true,
    dateField: "service_date",
    from: `
      SELECT fc.id, fc.campus_id, r.service_date, r.start_time, r.event_name, st.name AS service_type, cp.name AS campus_name,
             fc.counted_by, fc.notes, u.name AS created_by_name,
             COALESCE((SELECT SUM(value_cents * quantity) FROM fin_count_cash WHERE count_id = fc.id), 0) AS cash_cents,
             COALESCE((SELECT SUM(quantity) FROM fin_count_cash WHERE count_id = fc.id), 0) AS bills,
             COALESCE((SELECT SUM(amount_cents) FROM fin_count_coins WHERE count_id = fc.id), 0) AS coins_cents,
             COALESCE((SELECT SUM(amount_cents) FROM fin_count_methods WHERE count_id = fc.id), 0) AS methods_cents,
             COALESCE((SELECT SUM(quantity) FROM fin_count_methods WHERE count_id = fc.id), 0) AS receipts,
             COALESCE((SELECT SUM(quantity) FROM fin_count_envelopes WHERE count_id = fc.id), 0) AS envelopes,
             (SELECT COALESCE(SUM(v.value), 0) FROM att_record_values v JOIN att_metrics m ON m.id = v.metric_id
               WHERE v.record_id = r.id AND m.include_in_total = 1) AS attendance_total
        FROM fin_counts fc
        JOIN att_records r ON r.id = fc.record_id
        JOIN att_service_types st ON st.id = r.service_type_id
        JOIN campuses cp ON cp.id = fc.campus_id
        LEFT JOIN users u ON u.id = fc.created_by`,
    async fields(db) {
      const [funds, methods] = await Promise.all([
        db.prepare(`SELECT id, name FROM fin_funds ORDER BY sort_order, id`).all<{ id: number; name: string }>(),
        db.prepare(`SELECT id, name FROM fin_methods ORDER BY sort_order, id`).all<{ id: number; name: string }>(),
      ]);
      return [
        ...serviceFields(),
        dim("counted_by", "Contado / conferido por", "t.counted_by", "text", { group: "Contagem" }),
        dim("notes", "Observações", "t.notes", "text", { group: "Contagem" }),
        dim("created_by_name", "Lançado por", "t.created_by_name", "text", { group: "Contagem" }),
        measure("total", "Total arrecadado", totalSql, "money", { group: "Totais" }),
        measure("counts", "Cultos contados", "t.id", "number", { group: "Totais", defaultAgg: "count" }),
        measure("cash", "Dinheiro (cédulas + moedas)", "(t.cash_cents + t.coins_cents)", "money", { group: "Totais" }),
        measure("bills_value", "Cédulas (valor)", "t.cash_cents", "money", { group: "Totais" }),
        measure("bills", "Cédulas (quantidade)", "t.bills", "number", { group: "Totais" }),
        measure("coins", "Moedas (valor)", "t.coins_cents", "money", { group: "Totais" }),
        measure("methods", "Cartão / PIX / outras formas (valor)", "t.methods_cents", "money", { group: "Totais" }),
        measure("receipts", "Comprovantes (quantidade)", "t.receipts", "number", { group: "Totais" }),
        measure("envelopes", "Envelopes", "t.envelopes", "number", { group: "Totais" }),
        measure("attendance_total", "Público total do culto", "t.attendance_total", "number", { group: "Público" }),
        measure("per_person", "Valor por pessoa", `(${totalSql} * 1.0 / NULLIF(t.attendance_total, 0))`, "money", {
          group: "Público",
          aggSql: `(SUM(${totalSql}) * 1.0 / NULLIF(SUM(t.attendance_total), 0))`,
          description: "Total arrecadado ÷ público. Agrupado: soma dos totais ÷ soma do público.",
        }),
        ...funds.results.flatMap((f) => [
          measure(`fund_${f.id}_total`, `${f.name} — total`, `(COALESCE((SELECT SUM(value_cents * quantity) FROM fin_count_cash WHERE count_id = t.id AND fund_id = ${f.id}), 0)
              + COALESCE((SELECT SUM(amount_cents) FROM fin_count_coins WHERE count_id = t.id AND fund_id = ${f.id}), 0)
              + COALESCE((SELECT SUM(amount_cents) FROM fin_count_methods WHERE count_id = t.id AND fund_id = ${f.id}), 0))`, "money", { group: `Fundo: ${f.name}` }),
          measure(`fund_${f.id}_cash`, `${f.name} — dinheiro`, `(COALESCE((SELECT SUM(value_cents * quantity) FROM fin_count_cash WHERE count_id = t.id AND fund_id = ${f.id}), 0)
              + COALESCE((SELECT SUM(amount_cents) FROM fin_count_coins WHERE count_id = t.id AND fund_id = ${f.id}), 0))`, "money", { group: `Fundo: ${f.name}` }),
          measure(`fund_${f.id}_envelopes`, `${f.name} — envelopes`, `COALESCE((SELECT SUM(quantity) FROM fin_count_envelopes WHERE count_id = t.id AND fund_id = ${f.id}), 0)`, "number", { group: `Fundo: ${f.name}` }),
        ]),
        ...methods.results.flatMap((m) => [
          measure(`method_${m.id}_amount`, `${m.name} (valor)`, `COALESCE((SELECT SUM(amount_cents) FROM fin_count_methods WHERE count_id = t.id AND method_id = ${m.id}), 0)`, "money", { group: "Formas de recebimento" }),
          measure(`method_${m.id}_qty`, `${m.name} (comprovantes)`, `COALESCE((SELECT SUM(quantity) FROM fin_count_methods WHERE count_id = t.id AND method_id = ${m.id}), 0)`, "number", { group: "Formas de recebimento" }),
        ]),
      ];
    },
  },
  {
    id: "finance.lines",
    label: "Lançamentos por fundo e forma",
    module: "finance",
    moduleLabel: "Financeiro",
    description: "Uma linha por lançamento: cada cédula, moedas e cada forma de recebimento, por fundo. Ideal para cruzar fundo × forma.",
    permission: "finance.view",
    campusScoped: true,
    dateField: "service_date",
    from: `
      SELECT x.*, fc.campus_id, r.service_date, r.start_time, r.event_name, st.name AS service_type, cp.name AS campus_name, f.name AS fund
        FROM (
          SELECT count_id, fund_id, 'Dinheiro' AS method, 'Cédulas' AS kind, value_cents AS denomination, quantity, value_cents * quantity AS amount FROM fin_count_cash
          UNION ALL
          SELECT count_id, fund_id, 'Dinheiro', 'Moedas', NULL, NULL, amount_cents FROM fin_count_coins
          UNION ALL
          SELECT cm.count_id, cm.fund_id, m.name, 'Comprovantes', NULL, cm.quantity, cm.amount_cents FROM fin_count_methods cm JOIN fin_methods m ON m.id = cm.method_id
        ) x
        JOIN fin_counts fc ON fc.id = x.count_id
        JOIN att_records r ON r.id = fc.record_id
        JOIN att_service_types st ON st.id = r.service_type_id
        JOIN campuses cp ON cp.id = fc.campus_id
        JOIN fin_funds f ON f.id = x.fund_id`,
    fields: () => [
      ...serviceFields(),
      dim("fund", "Fundo", "t.fund", "text", { group: "Lançamento" }),
      dim("method", "Forma de recebimento", "t.method", "text", { group: "Lançamento" }),
      dim("kind", "Tipo", "t.kind", "text", { group: "Lançamento", options: ["Cédulas", "Moedas", "Comprovantes"] }),
      dim("denomination", "Cédula", "t.denomination", "money", { group: "Lançamento" }),
      measure("amount", "Valor", "t.amount", "money", { group: "Valores" }),
      measure("quantity", "Quantidade (cédulas / comprovantes)", "t.quantity", "number", { group: "Valores" }),
      measure("services", "Cultos", "t.count_id", "number", { group: "Valores", defaultAgg: "count_distinct" }),
    ],
  },
];
