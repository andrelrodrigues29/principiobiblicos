/**
 * Registro de fontes de dados para o módulo de relatórios.
 *
 * Qualquer módulo pode publicar fontes: basta declarar `reportSources` no seu
 * ServerModule (veja worker/modules/attendance/reportSources.ts). O construtor
 * de relatórios, as exportações e os filtros funcionam automaticamente.
 */
import type { FieldMeta, SourceMeta } from "../../../shared/reports";

export interface ServerField extends FieldMeta {
  /** Expressão SQL sobre o alias `t` (a linha da fonte). Nunca vem do usuário. */
  sql: string;
  /**
   * Agregação própria para relatórios agrupados (ex.: valor por pessoa =
   * SUM(total) / SUM(público)). Usada quando a agregação escolhida é a padrão.
   */
  aggSql?: string;
}

export interface ReportSource {
  id: string;
  label: string;
  module: string;
  moduleLabel: string;
  description: string;
  /** Permissão para ler os dados. Por sede, ou global (admin.*). */
  permission: string;
  /** A fonte tem a coluna t.campus_id e é filtrada pelas sedes do usuário. */
  campusScoped: boolean;
  /** SELECT que produz uma linha por item da fonte (vira a subconsulta `t`). */
  from: string;
  /** Campo (key) de data usado pelo filtro de período. */
  dateField: string | null;
  /** Campos disponíveis. Pode consultar o banco (ex.: métricas configuráveis). */
  fields(db: D1Database): Promise<ServerField[]> | ServerField[];
}

const sources = new Map<string, ReportSource>();

export function registerReportSource(s: ReportSource) {
  if (sources.has(s.id)) throw new Error(`Fonte de relatório duplicada: ${s.id}`);
  sources.set(s.id, s);
}

export const getReportSource = (id: string) => sources.get(id);
export const allReportSources = () => [...sources.values()];

export function sourceMeta(s: ReportSource, fields: ServerField[]): SourceMeta {
  return {
    id: s.id,
    label: s.label,
    module: s.module,
    moduleLabel: s.moduleLabel,
    description: s.description,
    dateField: s.dateField,
    campusScoped: s.campusScoped,
    fields: fields.map(({ sql: _sql, aggSql: _agg, ...meta }) => meta),
  };
}

// ---------------------------------------------------------------------------
// Ajudantes para declarar campos comuns
// ---------------------------------------------------------------------------

export const dim = (key: string, label: string, sql: string, type: FieldMeta["type"] = "text", extra: Partial<ServerField> = {}): ServerField => ({
  key, label, sql, type, role: "dimension", ...extra,
});
export const measure = (key: string, label: string, sql: string, type: FieldMeta["type"] = "number", extra: Partial<ServerField> = {}): ServerField => ({
  key, label, sql, type, role: "measure", defaultAgg: "sum", ...extra,
});

/** Período do dia a partir de um horário HH:MM. */
export const periodOfDaySql = (col: string) =>
  `CASE WHEN ${col} < '12:00' THEN 'Manhã' WHEN ${col} < '18:00' THEN 'Tarde' ELSE 'Noite' END`;
