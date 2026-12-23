#!/usr/bin/env node
/**
 * Importa o histórico da planilha do Google Forms para o banco (D1).
 *
 * 1. No Google Sheets, abra a aba "Respostas ao formulário 1" e use
 *    Arquivo → Fazer download → Valores separados por vírgula (.csv)
 * 2. Salve o arquivo em data/planilha.csv (a pasta data/ não vai para o GitHub)
 * 3. Gere o SQL e confira o relatório:
 *      npm run import:planilha -- data/planilha.csv --campus 1
 * 4. Aplique no banco:
 *      npx wrangler d1 execute gestao-igreja --remote --file data/planilha.import.sql
 *    (use --local para testar no banco de desenvolvimento)
 *
 * Opções:
 *   --campus <id>   ID da sede de destino (padrão 1)
 *   --out <arq>     arquivo SQL de saída (padrão: <csv>.import.sql ao lado do CSV)
 *   --replace       substitui registros já existentes no mesmo dia/horário
 */
import { readFileSync, writeFileSync } from "node:fs";
import { normalizeRows, parseCsv, toSql } from "./lib/planilha.mjs";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--") && !/^\d+$/.test(a));
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
if (!file) {
  console.error("Uso: npm run import:planilha -- <arquivo.csv> [--campus 1] [--out saida.sql] [--replace]");
  process.exit(1);
}
const campusId = Number(opt("campus", "1"));
const out = opt("out", file.replace(/\.csv$/i, "") + ".import.sql");

const rows = parseCsv(readFileSync(file, "utf8"));
const { records, report } = normalizeRows(rows);
writeFileSync(out, toSql(records, campusId, { replace: args.includes("--replace") }));

const line = (s = "") => console.log(s);
line(`\n📊 Relatório da importação`);
line(`   Linhas lidas:          ${report.total}`);
line(`   Registros gerados:     ${report.imported}`);
line(`   Linhas descartadas:    ${report.skipped.length}`);
line(`   Duplicados resolvidos: ${report.duplicates.length}`);
line(`   Culto deduzido pelo dia da semana (sem "Qual Culto"): ${report.inferredService}`);
line(`\n   Registros por tipo de culto:`);
for (const [t, n] of Object.entries(report.typeCounts).sort((a, b) => b[1] - a[1])) line(`     ${String(n).padStart(4)}  ${t}`);
if (report.skipped.length) {
  line(`\n⛔ Descartadas:`);
  report.skipped.forEach((s) => line(`   linha ${s.line}: ${s.reason}`));
}
if (report.duplicates.length) {
  line(`\n🔁 Mesmo dia e horário lançados mais de uma vez (mantido o envio mais recente):`);
  report.duplicates.forEach((d) => line(`   ${d.slot}: linhas ${d.lines.join(" e ")} → mantida ${d.kept}${d.identical ? " (valores iguais)" : " (valores diferentes — confira)"}`));
}
if (report.warnings.length) {
  line(`\n⚠️  Avisos:`);
  report.warnings.forEach((w) => line(`   linha ${w.line}: ${w.msg}`));
}
line(`\n✅ SQL gerado em ${out}`);
line(`   Aplique com: npx wrangler d1 execute gestao-igreja --remote --file ${out}\n`);
