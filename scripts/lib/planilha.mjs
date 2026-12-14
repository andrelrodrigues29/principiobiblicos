/**
 * Normalização dos dados da planilha "Relatório do culto (respostas)" do Google Forms.
 * Funções puras — testadas em test/planilha.test.ts.
 */

/** Colunas da planilha (cabeçalho exato do Google Forms) -> chave de métrica no sistema. */
export const METRIC_COLUMNS = {
  "Quantidade pessoas no Templo": "pessoas_templo",
  "Quantidade Voluntários": "voluntarios",
  "Quantidade Crianças": "criancas",
  "Numero de pessoas consolidadas": "consolidados",
  "Numero de Carros Estacionados": "carros",
  "Numero de Motos Estacionados": "motos",
  "Numero de Visitantes": "visitantes",
};

export const COL = {
  timestamp: "Carimbo de data/hora",
  volunteer: "Nome do voluntário",
  date: "Qual a data do Culto",
  time: "Qual o horário do Culto?",
  weekday: "Qual o dia do Culto",
  service: "Qual Culto",
};

/**
 * Regras para unificar o nome do culto ("culto fé", "Culto Fé ", "Culto fe" -> "Culto Fé").
 * O que não casar com nenhuma regra vira um tipo de culto próprio (nome limpo).
 * Conferências e eventos ficam como "Culto Especial" e o nome original vai para "Evento".
 */
export const SERVICE_RULES = [
  { test: /^(culto )?(de )?fam[ií]lia$/, type: "Culto Família" },
  { test: /^(culto )?f[eé]( \(.*\))?$/, type: "Culto Fé", keepEventIfExtra: true },
  { test: /^(culto )?crie$/, type: "CRIE" },
  { test: /^(culto )?hero$/, type: "Culto Hero" },
  { test: /^(culto )?worship (night|nigth)$/, type: "Worship Night" },
  { test: /^(culto )?(de )?(santa )?ceia$/, type: "Culto de Ceia" },
  { test: /^(culto )?shine$/, type: "Culto Shine" },
  { test: /^conf(\.|er[eê]ncia)?\b.*culto fam[ií]lia/, type: "Culto Família", event: true },
  { test: /^conf(\.|er[eê]ncia)?\b/, type: "Culto Especial", event: true },
  { test: /especial/, type: "Culto Especial", event: true },
];

/** Quando a planilha não informa o culto (registros antigos), deduz pelo dia da semana. */
export const WEEKDAY_FALLBACK = {
  0: "Culto Família",
  1: "CRIE",
  3: "Culto Fé",
  5: "Culto Hero",
};
export const DEFAULT_SERVICE = "Culto Especial";

const strip = (s) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Parser CSV (RFC 4180) — aceita vírgula ou ponto e vírgula. */
export function parseCsv(text) {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.split(/\r?\n/, 1)[0];
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  const [header, ...data] = rows.filter((r) => r.some((c) => c.trim() !== ""));
  return data.map((r) => Object.fromEntries(header.map((h, i) => [h.trim(), (r[i] ?? "").trim()])));
}

/** "30/092026" e "30/09/2026" -> "2026-09-30"; retorna null se inválida. */
export function parseDateBR(raw) {
  const m = String(raw ?? "").trim().match(/^(\d{1,2})\/(\d{1,2})\/?(\d{4})$/);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** "18:00:00" -> "18:00", "9:30" -> "09:30", "Outro" -> null */
export function parseTime(raw) {
  const m = String(raw ?? "").trim().match(/^(\d{1,2}):(\d{2})(:\d{2})?$/);
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  return `${String(h).padStart(2, "0")}:${m[2]}`;
}

/**
 * Converte o valor de uma contagem.
 *   "" -> undefined (não contado)   "03" -> 3   "Nenhuma" -> 0
 *   "Não perguntamos" -> undefined (não contado)   "0&&0" -> erro
 */
export function parseCount(raw) {
  const s = String(raw ?? "").trim();
  if (s === "") return { value: undefined };
  if (/^\d+$/.test(s)) return { value: Number(s) };
  const n = strip(s);
  if (/^(nenhum|nenhuma|zero)$/.test(n)) return { value: 0 };
  if (/nao (perguntamos|contamos|contado)|^n\/?a$|^-+$/.test(n)) return { value: undefined };
  return { value: undefined, error: `valor não numérico "${s}"` };
}

export function weekdayOf(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

const titleCase = (s) =>
  s.trim().replace(/\s+/g, " ").toLowerCase()
    .replace(/(^|\s)(\p{L})/gu, (_, sp, ch) => sp + ch.toUpperCase())
    .replace(/ (De|Da|Do|Dos|Das) /g, (w) => w.toLowerCase());

/** Retorna { type, event } a partir do texto livre "Qual Culto". */
export function classifyService(raw, isoDate) {
  const original = String(raw ?? "").trim().replace(/\s+/g, " ");
  if (!original) {
    return { type: WEEKDAY_FALLBACK[weekdayOf(isoDate)] ?? DEFAULT_SERVICE, event: null, inferred: true };
  }
  const n = strip(original);
  for (const rule of SERVICE_RULES) {
    if (rule.test.test(n)) {
      const extra = rule.keepEventIfExtra && /\(/.test(original);
      return { type: rule.type, event: rule.event || extra ? original : null, inferred: false };
    }
  }
  return { type: titleCase(original), event: null, inferred: false };
}

export function cleanName(raw) {
  const s = String(raw ?? "").trim();
  if (!s || /^[.\-_]+$/.test(s)) return null;
  return titleCase(s);
}

function parseTimestamp(raw) {
  const m = String(raw ?? "").match(/^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2}):(\d{2})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}T${m[4]}:${m[5]}:${m[6]}` : "";
}

/**
 * Normaliza todas as linhas. Retorna os registros prontos, as linhas descartadas
 * e um relatório de tudo que foi corrigido.
 */
export function normalizeRows(rows, { unknownTime = "00:00" } = {}) {
  const report = { total: rows.length, imported: 0, skipped: [], warnings: [], duplicates: [], inferredService: 0, typeCounts: {} };
  const bySlot = new Map();

  rows.forEach((row, idx) => {
    const line = idx + 2; // linha na planilha (1 = cabeçalho)
    const date = parseDateBR(row[COL.date]);
    if (!date) {
      report.skipped.push({ line, reason: `data inválida "${row[COL.date]}"` });
      return;
    }
    let time = parseTime(row[COL.time]);
    if (!time) {
      report.warnings.push({ line, msg: `horário "${row[COL.time]}" não reconhecido; usado ${unknownTime}` });
      time = unknownTime;
    }
    const values = {};
    for (const [col, key] of Object.entries(METRIC_COLUMNS)) {
      const { value, error } = parseCount(row[col]);
      if (error) report.warnings.push({ line, msg: `${col}: ${error} (ignorado)` });
      if (value !== undefined) values[key] = value;
    }
    if (values.pessoas_templo === undefined) {
      report.skipped.push({ line, reason: "sem contagem de pessoas no templo" });
      return;
    }
    const svc = classifyService(row[COL.service], date);
    if (svc.inferred) report.inferredService++;
    const typed = String(row[COL.weekday] ?? "").trim();
    const notes = [];
    if (time === unknownTime && !parseTime(row[COL.time])) notes.push(`Horário informado na planilha: ${row[COL.time] || "(vazio)"}`);
    const WEEK = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
    if (typed && !strip(typed).startsWith(WEEK[weekdayOf(date)]) && strip(typed) !== "outro") {
      notes.push(`Planilha indicava "${typed}", mas ${row[COL.date]} cai em outro dia`);
      report.warnings.push({ line, msg: `dia da semana "${typed}" não confere com a data ${row[COL.date]}` });
    }
    const rec = {
      line,
      service_date: date,
      start_time: time,
      service_type: svc.type,
      event_name: svc.event,
      responsible_name: cleanName(row[COL.volunteer]),
      notes: notes.length ? notes.join(". ") : null,
      values,
      submittedAt: parseTimestamp(row[COL.timestamp]),
    };
    const key = `${date}|${time}`;
    const prev = bySlot.get(key);
    if (prev) {
      const same = JSON.stringify(prev.values) === JSON.stringify(rec.values);
      // mantém o envio mais recente (correção) e registra a ocorrência
      const keepNew = rec.submittedAt >= prev.submittedAt;
      report.duplicates.push({
        lines: [prev.line, line],
        slot: key,
        identical: same,
        kept: keepNew ? line : prev.line,
      });
      if (keepNew) bySlot.set(key, rec);
      return;
    }
    bySlot.set(key, rec);
  });

  const records = [...bySlot.values()].sort((a, b) => (a.service_date + a.start_time).localeCompare(b.service_date + b.start_time));
  for (const r of records) report.typeCounts[r.service_type] = (report.typeCounts[r.service_type] ?? 0) + 1;
  report.imported = records.length;
  return { records, report };
}

const q = (v) => (v === null || v === undefined ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);

/** Gera SQL idempotente para `wrangler d1 execute --file`. */
export function toSql(records, campusId, { replace = false } = {}) {
  // Paleta categórica (segura para daltonismo): cada tipo novo recebe a próxima cor livre da sequência
  const PALETTE = "#257de0#f47230#00b894#f2a600#ee7fac#008a17#6a4ce2#ec4647";
  const types = [...new Set(records.map((r) => r.service_type))];
  const out = [`-- Importação da planilha de cultos (${records.length} registros) para a sede ${campusId}`];
  types.forEach((t, i) => {
    out.push(
      `INSERT OR IGNORE INTO att_service_types (campus_id, name, color, sort_order) VALUES (${campusId}, ${q(t)}, ` +
        `substr('${PALETTE}', ((SELECT COUNT(*) FROM att_service_types WHERE campus_id = ${campusId}) % 8) * 7 + 1, 7), ${100 + i});`,
    );
  });
  const conflict = replace ? "OR REPLACE" : "OR IGNORE";
  for (const r of records) {
    out.push(
      `INSERT ${conflict} INTO att_records (campus_id, service_type_id, service_date, start_time, event_name, responsible_name, notes) ` +
        `VALUES (${campusId}, (SELECT id FROM att_service_types WHERE campus_id = ${campusId} AND name = ${q(r.service_type)}), ` +
        `${q(r.service_date)}, ${q(r.start_time)}, ${q(r.event_name)}, ${q(r.responsible_name)}, ${q(r.notes)});`,
    );
    const rid = `(SELECT id FROM att_records WHERE campus_id = ${campusId} AND service_date = ${q(r.service_date)} AND start_time = ${q(r.start_time)})`;
    for (const [k, v] of Object.entries(r.values)) {
      out.push(
        `INSERT OR REPLACE INTO att_record_values (record_id, metric_id, value) SELECT ${rid}, id, ${Number(v)} FROM att_metrics WHERE key = ${q(k)};`,
      );
    }
  }
  return out.join("\n") + "\n";
}
