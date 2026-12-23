import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowDown, ArrowLeft, ArrowUp, BarChart3, Calculator, ChevronDown, ChevronRight, Copy, Eye, EyeOff, Filter, Plus, Save, Table2, Trash2, X,
} from "lucide-react";
import { api } from "@/core/api";
import { useAuth } from "@/core/auth";
import { Badge, Button, Card, ErrorBox, Field, Input, Modal, PageHeader, Select, Spinner, Textarea, Toggle, cx, useFeedback } from "@/core/ui";
import {
  AGGS, DATE_BUCKETS, FILTER_OPS, FORMATS, PERIOD_PRESETS, VIEW_TYPES,
  columnLabel, effectiveFormat, isNumericColumn, nextColumnId, parseFormula,
  type FieldMeta, type ReportColumn, type ReportDefinition, type ReportFilter, type ReportResult, type SavedReport, type SourceMeta,
} from "@shared/reports";
import { blankDefinition, useSources } from "./shared";
import { ReportChart, ReportKpis, ReportTable, Warnings } from "./ReportOutput";

/* ------------------------------------------------------------------ */
/* Seções recolhíveis do painel de configuração                         */
/* ------------------------------------------------------------------ */

function Section({ title, icon, children, defaultOpen = true, badge }: { title: string; icon: React.ReactNode; children: React.ReactNode; defaultOpen?: boolean; badge?: React.ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="border-b border-slate-200 last:border-0">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-semibold text-slate-800 hover:bg-slate-50" aria-expanded={open}>
        {open ? <ChevronDown className="size-4 text-slate-400" /> : <ChevronRight className="size-4 text-slate-400" />}
        <span className="text-slate-500">{icon}</span>
        {title}
        {badge && <span className="ml-auto">{badge}</span>}
      </button>
      {open && <div className="space-y-3 px-4 pb-4">{children}</div>}
    </section>
  );
}

/** Seletor de campo agrupado por categoria. */
function FieldSelect({ fields, value, onChange, placeholder, filter }: { fields: FieldMeta[]; value: string; onChange: (k: string) => void; placeholder?: string; filter?: (f: FieldMeta) => boolean }) {
  const list = filter ? fields.filter(filter) : fields;
  const groups = new Map<string, FieldMeta[]>();
  for (const f of list) {
    const g = f.group ?? (f.role === "measure" ? "Valores" : "Informações");
    groups.set(g, [...(groups.get(g) ?? []), f]);
  }
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} aria-label={placeholder ?? "Campo"}>
      <option value="">{placeholder ?? "Escolha um campo..."}</option>
      {[...groups].map(([g, fs]) => (
        <optgroup key={g} label={g}>
          {fs.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
        </optgroup>
      ))}
    </Select>
  );
}

/* ------------------------------------------------------------------ */
/* Colunas                                                              */
/* ------------------------------------------------------------------ */

function ColumnEditor({ col, index, total, def, source, onChange, onMove, onRemove }: {
  col: ReportColumn; index: number; total: number; def: ReportDefinition; source: SourceMeta;
  onChange: (c: ReportColumn) => void; onMove: (dir: -1 | 1) => void; onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  const field = col.kind === "field" ? source.fields.find((f) => f.key === col.field) : undefined;
  const label = columnLabel(col, source.fields, def.mode);
  let formulaError: string | null = null;
  if (col.kind === "formula") {
    try { parseFormula(col.expr); } catch (e) { formulaError = (e as Error).message; }
  }
  const numeric = field && (field.type === "number" || field.type === "money");
  const aggregated = col.kind === "field" && def.mode === "grouped" && (field?.role === "measure" || !!col.agg);
  const role = col.kind === "formula" ? "Fórmula" : aggregated ? "Valor" : def.mode === "grouped" ? "Agrupar por" : "Coluna";
  return (
    <div className={cx("rounded-lg ring-1", col.hidden ? "bg-slate-50 ring-slate-200" : "bg-white ring-slate-300")}>
      <div className="flex items-center gap-1 px-2.5 py-2">
        <button type="button" onClick={() => setOpen(!open)} className="flex min-w-0 flex-1 items-center gap-2 text-left" aria-expanded={open} aria-label={`Configurar coluna ${label}`}>
          {open ? <ChevronDown className="size-4 shrink-0 text-slate-400" /> : <ChevronRight className="size-4 shrink-0 text-slate-400" />}
          <span className="min-w-0">
            <span className={cx("block truncate text-sm font-medium", col.hidden ? "text-slate-400 line-through" : "text-slate-900")}>{label}</span>
            <span className="block text-xs text-slate-500">{role}{field ? ` · ${field.label}` : ""}{formulaError ? " · com erro" : ""}</span>
          </span>
        </button>
        <button type="button" title={col.hidden ? "Mostrar coluna" : "Ocultar coluna (continua disponível para fórmulas)"} onClick={() => onChange({ ...col, hidden: !col.hidden })} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
          {col.hidden ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
        <button type="button" title="Mover para cima" disabled={index === 0} onClick={() => onMove(-1)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"><ArrowUp className="size-4" /></button>
        <button type="button" title="Mover para baixo" disabled={index === total - 1} onClick={() => onMove(1)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"><ArrowDown className="size-4" /></button>
        <button type="button" title="Remover coluna" onClick={onRemove} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"><X className="size-4" /></button>
      </div>
      {formulaError && !open && <p className="px-3 pb-2 text-xs text-red-600">{formulaError}</p>}
      {open && (
        <div className="space-y-3 border-t border-slate-100 px-3 py-3">
          {col.kind === "field" ? (
            <>
              <Field label="Campo">
                <FieldSelect fields={source.fields} value={col.field} onChange={(k) => k && onChange({ ...col, field: k, agg: null, bucket: null })} />
              </Field>
              {field?.type === "date" && !aggregated && (
                <Field label="Agrupar data por">
                  <Select value={col.bucket ?? "day"} onChange={(e) => onChange({ ...col, bucket: e.target.value as never })}>
                    {DATE_BUCKETS.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
                  </Select>
                </Field>
              )}
              {def.mode === "grouped" && (
                <Field label={field?.role === "measure" ? "Cálculo" : "Usar como"} hint={field?.role === "measure" ? undefined : "“Agrupar” cria uma linha para cada valor. Escolha uma contagem para resumir."}>
                  <Select
                    value={col.agg ?? (field?.role === "measure" ? field.defaultAgg ?? "sum" : "")}
                    onChange={(e) => onChange({ ...col, agg: (e.target.value || null) as never, bucket: e.target.value ? null : col.bucket })}
                  >
                    {field?.role !== "measure" && <option value="">Agrupar (uma linha por valor)</option>}
                    {AGGS.filter((a) => numeric || !a.numeric).map((a) => (
                      <option key={a.value} value={a.value}>{a.label}{field?.defaultAgg === a.value && field.role === "measure" ? " (padrão)" : ""}</option>
                    ))}
                  </Select>
                </Field>
              )}
            </>
          ) : (
            <FormulaEditor col={col} def={def} source={source} onChange={onChange} error={formulaError} />
          )}
          <Field label="Título da coluna">
            <Input value={col.kind === "formula" ? col.label : col.label ?? ""} placeholder={label} maxLength={80}
              onChange={(e) => onChange(col.kind === "formula" ? { ...col, label: e.target.value } : { ...col, label: e.target.value || null })} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Formato">
              <Select value={col.format ?? "auto"} onChange={(e) => onChange({ ...col, format: e.target.value as never })}>
                {FORMATS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
              </Select>
            </Field>
            <Field label="Casas decimais">
              <Select value={col.decimals ?? ""} onChange={(e) => onChange({ ...col, decimals: e.target.value === "" ? null : Number(e.target.value) })}>
                <option value="">Automático</option>
                {[0, 1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
              </Select>
            </Field>
          </div>
          {field?.description && <p className="text-xs text-slate-500">{field.description}</p>}
        </div>
      )}
    </div>
  );
}

function FormulaEditor({ col, def, source, onChange, error }: { col: Extract<ReportColumn, { kind: "formula" }>; def: ReportDefinition; source: SourceMeta; onChange: (c: ReportColumn) => void; error: string | null }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const others = def.columns.filter((c) => c.id !== col.id);
  const insert = (text: string) => {
    const el = ref.current;
    const start = el?.selectionStart ?? col.expr.length;
    const end = el?.selectionEnd ?? col.expr.length;
    const next = col.expr.slice(0, start) + text + col.expr.slice(end);
    onChange({ ...col, expr: next });
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(start + text.length, start + text.length); });
  };
  return (
    <div className="space-y-2">
      <Field label="Fórmula" error={error} hint="Use as colunas entre colchetes e + − × ÷: [Total arrecadado] / [Público total]. Funções: round, abs, min, max, coalesce, if.">
        <Textarea ref={ref} rows={2} value={col.expr} onChange={(e) => onChange({ ...col, expr: e.target.value })} className="font-mono text-xs" />
      </Field>
      <div className="flex flex-wrap gap-1">
        {others.map((o) => {
          const l = columnLabel(o, source.fields, def.mode);
          return <button key={o.id} type="button" onClick={() => insert(`[${l}]`)} className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700 hover:bg-brand-50 hover:text-brand-700">{l}</button>;
        })}
        {["+", "-", "*", "/", "100", "(", ")"].map((t) => (
          <button key={t} type="button" onClick={() => insert(` ${t} `)} className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700 hover:bg-slate-200">{t}</button>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Filtros                                                              */
/* ------------------------------------------------------------------ */

function FilterEditor({ f, def, source, result, onChange, onRemove }: {
  f: ReportFilter; def: ReportDefinition; source: SourceMeta; result: ReportResult | null; onChange: (f: ReportFilter) => void; onRemove: () => void;
}) {
  const field = f.target === "field" ? source.fields.find((x) => x.key === f.ref) : undefined;
  const column = f.target === "column" ? def.columns.find((c) => c.id === f.ref) : undefined;
  const rcol = f.target === "column" ? result?.columns.find((c) => c.id === f.ref) : undefined;
  const type = field?.type ?? (rcol && isNumericColumn(rcol) ? "number" : "text");
  const numeric = type === "number" || type === "money";
  const op = FILTER_OPS.find((o) => o.value === f.op)!;
  const ops = FILTER_OPS.filter((o) => (numeric || type === "date" || type === "time" ? !["contains", "not_contains"].includes(o.value) : !["gt", "gte", "lt", "lte", "between"].includes(o.value) || type === "text"));
  const [fetched, setFetched] = useState<{ key: string; values: string[] } | null>(null);
  useEffect(() => {
    if (f.target !== "field" || !field || field.options || (f.op !== "in" && f.op !== "not_in")) return;
    if (fetched?.key === field.key) return;
    let alive = true;
    api.get<{ values: string[] }>(`/reports/sources/${source.id}/values/${field.key}`).then((r) => alive && setFetched({ key: field.key, values: r.values })).catch(() => {});
    return () => { alive = false; };
  }, [f.target, f.op, field, source.id, fetched]);
  // opções fixas do campo, ou valores existentes nos dados
  const values = field?.options ?? (fetched && fetched.key === field?.key ? fetched.values : null);
  const inputType = type === "date" ? "date" : type === "time" ? "time" : numeric ? "text" : "text";
  const ph = type === "money" ? "Valor em R$, ex.: 100,00" : numeric ? "Número" : "Valor";
  return (
    <div className="space-y-2 rounded-lg bg-white p-2.5 ring-1 ring-slate-300">
      <div className="flex gap-1.5">
        <Select aria-label="Aplicar em" className="w-28 shrink-0" value={f.target} onChange={(e) => onChange({ ...f, target: e.target.value as "field" | "column", ref: "" })}>
          <option value="field">Dados</option>
          <option value="column">Resultado</option>
        </Select>
        {f.target === "field" ? (
          <FieldSelect fields={source.fields} value={f.ref} onChange={(k) => onChange({ ...f, ref: k, values: [], value: null })} />
        ) : (
          <Select aria-label="Coluna" value={f.ref} onChange={(e) => onChange({ ...f, ref: e.target.value })}>
            <option value="">Escolha uma coluna...</option>
            {def.columns.map((c) => <option key={c.id} value={c.id}>{columnLabel(c, source.fields, def.mode)}</option>)}
          </Select>
        )}
        <button type="button" title="Remover filtro" onClick={onRemove} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"><X className="size-4" /></button>
      </div>
      {(field || column) && (
        <div className="flex flex-wrap gap-1.5">
          <Select aria-label="Condição" className="w-auto" value={f.op} onChange={(e) => onChange({ ...f, op: e.target.value as ReportFilter["op"] })}>
            {ops.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
          {op.arity === 1 && <Input aria-label="Valor" className="min-w-0 flex-1" type={inputType} placeholder={ph} value={f.value ?? ""} onChange={(e) => onChange({ ...f, value: e.target.value })} />}
          {op.arity === 2 && (
            <>
              <Input aria-label="De" className="min-w-0 flex-1" type={inputType} placeholder={ph} value={f.value ?? ""} onChange={(e) => onChange({ ...f, value: e.target.value })} />
              <Input aria-label="Até" className="min-w-0 flex-1" type={inputType} placeholder={ph} value={f.value2 ?? ""} onChange={(e) => onChange({ ...f, value2: e.target.value })} />
            </>
          )}
        </div>
      )}
      {op.arity === "list" && (field || column) && (
        values && values.length ? (
          <div className="max-h-40 space-y-0.5 overflow-auto rounded-md bg-slate-50 p-2">
            {values.map((v) => {
              const on = (f.values ?? []).map(String).includes(v);
              return (
                <label key={v} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" className="rounded border-slate-300 text-brand-600" checked={on}
                    onChange={() => onChange({ ...f, values: on ? (f.values ?? []).filter((x) => String(x) !== v) : [...(f.values ?? []), v] })} />
                  <span className="truncate">{v}</span>
                </label>
              );
            })}
          </div>
        ) : (
          <Input aria-label="Valores" placeholder="Valores separados por vírgula" value={(f.values ?? []).join(", ")}
            onChange={(e) => onChange({ ...f, values: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} />
        )
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Página                                                               */
/* ------------------------------------------------------------------ */

export function ReportBuilderPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { me, access } = useAuth();
  const { toast, confirm } = useFeedback();
  const sources = useSources();
  const [def, setDef] = useState<ReportDefinition | null>(null);
  const [saved, setSaved] = useState<SavedReport | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [result, setResult] = useState<ReportResult | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [saveOpen, setSaveOpen] = useState<null | "save" | "copy">(null);
  const [meta, setMeta] = useState({ name: "", description: "", visibility: "private" as "private" | "shared", is_template: false });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const chartRef = useRef<HTMLDivElement>(null);
  const manage = access.can("reports.manage");

  // carrega relatório existente (editar) ou origem de cópia (?de=)
  useEffect(() => {
    const from = id ?? params.get("de");
    if (!from) return;
    api.get<SavedReport>(`/reports/saved/${from}`).then((r) => {
      setDef(r.definition);
      if (id) {
        setSaved(r);
        setMeta({ name: r.name, description: r.description ?? "", visibility: r.visibility, is_template: r.is_template });
      } else {
        setMeta({ name: `${r.name} (cópia)`, description: r.description ?? "", visibility: "private", is_template: false });
      }
    }).catch((e) => setLoadError(e instanceof Error ? e.message : "Erro ao carregar."));
  }, [id, params]);

  // novo relatório: primeira fonte (ou ?fonte=)
  useEffect(() => {
    if (id || params.get("de") || def || !sources.data?.sources.length) return;
    const wanted = params.get("fonte");
    const s = sources.data.sources.find((x) => x.id === wanted) ?? sources.data.sources[0];
    setDef(blankDefinition(s));
  }, [id, params, def, sources.data]);

  const source = sources.data?.sources.find((s) => s.id === def?.source);

  // pré-visualização ao vivo
  const defKey = JSON.stringify(def);
  useEffect(() => {
    if (!def || !source) return;
    const t = setTimeout(async () => {
      setRunning(true);
      try {
        setResult(await api.post<ReportResult>("/reports/run", def));
        setRunError(null);
      } catch (e) {
        setRunError(e instanceof Error ? e.message : "Erro ao gerar o relatório.");
      } finally {
        setRunning(false);
      }
    }, 450);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defKey, source]);

  const bySource = useMemo(() => {
    const m = new Map<string, SourceMeta[]>();
    for (const s of sources.data?.sources ?? []) m.set(s.moduleLabel, [...(m.get(s.moduleLabel) ?? []), s]);
    return [...m];
  }, [sources.data]);

  if (sources.loading && !sources.data) return <Spinner />;
  if (sources.error) return <ErrorBox message={sources.error} onRetry={sources.reload} />;
  if (loadError) return <ErrorBox message={loadError} />;
  if (!sources.data?.sources.length) return <ErrorBox message="Você não tem acesso a nenhuma fonte de dados. Peça ao administrador permissão de consulta em algum módulo." />;
  if (!def || !source) return <Spinner />;

  const update = (patch: Partial<ReportDefinition>) => setDef({ ...def, ...patch });
  const setColumns = (columns: ReportColumn[]) => {
    const ids = new Set(columns.map((c) => c.id));
    update({
      columns,
      sort: def.sort.filter((s) => ids.has(s.column)),
      filters: def.filters.filter((f) => f.target === "field" || ids.has(f.ref) || !f.ref),
      view: { ...def.view, x: def.view.x && ids.has(def.view.x) ? def.view.x : null, series: def.view.series && ids.has(def.view.series) ? def.view.series : null, measures: (def.view.measures ?? []).filter((m) => ids.has(m)) },
    });
  };
  const changeSource = async (sid: string) => {
    const s = sources.data!.sources.find((x) => x.id === sid);
    if (!s || s.id === def.source) return;
    if (!(await confirm({ title: "Trocar a fonte de dados?", message: "As colunas, filtros e o gráfico serão reiniciados para a nova fonte.", confirmLabel: "Trocar" }))) return;
    setDef(blankDefinition(s));
  };
  const addField = (key: string) => {
    if (!key) return;
    const f = source.fields.find((x) => x.key === key)!;
    const col: ReportColumn = { id: nextColumnId(def.columns), kind: "field", field: key, bucket: f.type === "date" && def.mode === "grouped" ? "month" : null };
    setColumns([...def.columns, col]);
  };
  const addFormula = () => {
    const nums = def.columns.filter((c) => (c.kind === "field" && source.fields.find((f) => f.key === c.field)?.role === "measure") || c.kind === "formula");
    const expr = nums.length >= 2 ? `[${columnLabel(nums[0], source.fields, def.mode)}] / [${columnLabel(nums[1], source.fields, def.mode)}]` : "";
    setColumns([...def.columns, { id: nextColumnId(def.columns), kind: "formula", expr: expr || "0", label: "Nova fórmula", format: "auto" }]);
  };
  const dimCols = def.columns.filter((c) => c.kind === "field" && !(def.mode === "grouped" && (source.fields.find((f) => f.key === c.field)?.role === "measure" || c.agg)));
  const numCols = result ? result.columns.filter((c) => isNumericColumn(c) && !c.hidden) : [];

  async function save(mode: "save" | "copy") {
    setSaving(true);
    setSaveError(null);
    try {
      const body = { name: meta.name, description: meta.description || null, visibility: meta.visibility, is_template: manage ? meta.is_template : undefined, definition: def };
      const r = mode === "save" && saved ? await api.put<SavedReport>(`/reports/saved/${saved.id}`, body) : await api.post<SavedReport>("/reports/saved", body);
      toast(mode === "save" && saved ? "Relatório atualizado." : "Relatório salvo.");
      navigate(`/relatorios/${r.id}`);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Erro ao salvar.");
    } finally {
      setSaving(false);
    }
  }

  const showChart = def.view.type !== "table" && def.view.type !== "kpi";

  return (
    <div>
      <PageHeader
        title={saved ? `Editar: ${saved.name}` : "Novo relatório"}
        description="Escolha a fonte, as colunas, os filtros e a visualização. A prévia atualiza sozinha."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to={saved ? `/relatorios/${saved.id}` : "/relatorios"}><Button variant="ghost" icon={<ArrowLeft className="size-4" />}>Voltar</Button></Link>
            {saved && <Button variant="secondary" icon={<Copy className="size-4" />} onClick={() => { setMeta({ ...meta, name: `${saved.name} (cópia)`, is_template: false }); setSaveOpen("copy"); }}>Salvar como novo</Button>}
            <Button icon={<Save className="size-4" />} onClick={() => setSaveOpen("save")}>Salvar</Button>
          </div>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[400px_minmax(0,1fr)] lg:items-start">
        {/* ---------------- painel de configuração ---------------- */}
        <div className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200 lg:sticky lg:top-4 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto">
          <Section title="Dados" icon={<Table2 className="size-4" />}>
            <Field label="Fonte de dados" hint={source.description}>
              <Select value={def.source} onChange={(e) => changeSource(e.target.value)}>
                {bySource.map(([mod, list]) => (
                  <optgroup key={mod} label={mod}>
                    {list.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                  </optgroup>
                ))}
              </Select>
            </Field>
            <div>
              <span className="mb-1 block text-sm font-medium text-slate-700">Tipo de relatório</span>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
                {([["grouped", "Resumo agrupado"], ["rows", "Lista detalhada"]] as const).map(([v, l]) => (
                  <button key={v} type="button" onClick={() => update({ mode: v })} className={cx("rounded-md px-2 py-1.5 text-sm font-medium", def.mode === v ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900")}>{l}</button>
                ))}
              </div>
              <p className="mt-1 text-xs text-slate-500">{def.mode === "grouped" ? "Agrupa as linhas e soma, conta ou tira a média dos valores." : "Mostra cada registro, um por linha."}</p>
            </div>
            {source.dateField && (
              <div className="space-y-2">
                <Field label="Período">
                  <Select value={def.period.preset} onChange={(e) => update({ period: { ...def.period, preset: e.target.value as never } })}>
                    {PERIOD_PRESETS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                  </Select>
                </Field>
                {def.period.preset === "custom" && (
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="De"><Input type="date" value={def.period.from ?? ""} onChange={(e) => update({ period: { ...def.period, from: e.target.value || null } })} /></Field>
                    <Field label="Até"><Input type="date" value={def.period.to ?? ""} onChange={(e) => update({ period: { ...def.period, to: e.target.value || null } })} /></Field>
                  </div>
                )}
              </div>
            )}
            {source.campusScoped && (me?.campuses.length ?? 0) > 1 && (
              <div>
                <span className="mb-1 block text-sm font-medium text-slate-700">Sedes</span>
                <div className="space-y-1 rounded-lg bg-slate-50 p-2">
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" className="rounded border-slate-300 text-brand-600" checked={!def.campusIds?.length} onChange={() => update({ campusIds: null })} />
                    Todas as minhas sedes
                  </label>
                  {me!.campuses.map((c) => {
                    const on = !!def.campusIds?.includes(c.id);
                    return (
                      <label key={c.id} className="flex items-center gap-2 text-sm">
                        <input type="checkbox" className="rounded border-slate-300 text-brand-600" checked={on}
                          onChange={() => { const next = on ? (def.campusIds ?? []).filter((x) => x !== c.id) : [...(def.campusIds ?? []), c.id]; update({ campusIds: next.length ? next : null }); }} />
                        {c.name}
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </Section>

          <Section title="Colunas" icon={<Table2 className="size-4" />} badge={<Badge>{def.columns.length}</Badge>}>
            <div className="space-y-2">
              {def.columns.map((c, i) => (
                <ColumnEditor key={c.id} col={c} index={i} total={def.columns.length} def={def} source={source}
                  onChange={(nc) => setColumns(def.columns.map((x) => (x.id === c.id ? nc : x)))}
                  onMove={(d) => { const a = [...def.columns]; [a[i], a[i + d]] = [a[i + d], a[i]]; setColumns(a); }}
                  onRemove={() => def.columns.length > 1 && setColumns(def.columns.filter((x) => x.id !== c.id))} />
              ))}
            </div>
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <FieldSelect fields={source.fields} value="" onChange={addField} placeholder="+ Adicionar coluna..." />
              <Button variant="secondary" icon={<Calculator className="size-4" />} onClick={addFormula} title="Coluna calculada a partir de outras">Fórmula</Button>
            </div>
          </Section>

          <Section title="Filtros" icon={<Filter className="size-4" />} badge={def.filters.length ? <Badge tone="blue">{def.filters.length}</Badge> : undefined} defaultOpen={def.filters.length > 0}>
            {def.filters.map((f, i) => (
              <FilterEditor key={i} f={f} def={def} source={source} result={result}
                onChange={(nf) => update({ filters: def.filters.map((x, k) => (k === i ? nf : x)) })}
                onRemove={() => update({ filters: def.filters.filter((_, k) => k !== i) })} />
            ))}
            <Button variant="secondary" icon={<Plus className="size-4" />} onClick={() => update({ filters: [...def.filters, { target: "field", ref: "", op: "eq", value: null }] })}>Adicionar filtro</Button>
            <p className="text-xs text-slate-500"><b>Dados</b> filtra os registros antes de agrupar; <b>Resultado</b> filtra as linhas prontas (ex.: só meses com total acima de R$ 10.000).</p>
          </Section>

          <Section title="Ordenação e limite" icon={<ArrowDown className="size-4" />} defaultOpen={def.sort.length > 0 || !!def.limit}>
            {def.sort.map((s, i) => (
              <div key={i} className="flex gap-1.5">
                <Select aria-label="Ordenar por" value={s.column} onChange={(e) => update({ sort: def.sort.map((x, k) => (k === i ? { ...x, column: e.target.value } : x)) })}>
                  {def.columns.map((c) => <option key={c.id} value={c.id}>{columnLabel(c, source.fields, def.mode)}</option>)}
                </Select>
                <Select aria-label="Direção" className="w-36 shrink-0" value={s.dir} onChange={(e) => update({ sort: def.sort.map((x, k) => (k === i ? { ...x, dir: e.target.value as "asc" | "desc" } : x)) })}>
                  <option value="asc">Crescente</option>
                  <option value="desc">Decrescente</option>
                </Select>
                <button type="button" title="Remover" onClick={() => update({ sort: def.sort.filter((_, k) => k !== i) })} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"><X className="size-4" /></button>
              </div>
            ))}
            {def.sort.length < 3 && (
              <Button variant="secondary" icon={<Plus className="size-4" />} onClick={() => update({ sort: [...def.sort, { column: def.columns[0].id, dir: "asc" }] })}>Adicionar ordenação</Button>
            )}
            <Field label="Mostrar no máximo" hint="Ex.: ordene por valor decrescente e limite a 10 para um “top 10”.">
              <Select value={def.limit ?? ""} onChange={(e) => update({ limit: e.target.value ? Number(e.target.value) : null })}>
                <option value="">Todas as linhas</option>
                {[5, 10, 20, 50, 100, 500].map((n) => <option key={n} value={n}>{n} linhas</option>)}
              </Select>
            </Field>
            <Toggle checked={def.totals} onChange={(v) => update({ totals: v })} label="Linha de total" />
          </Section>

          <Section title="Visualização" icon={<BarChart3 className="size-4" />}>
            <div className="grid grid-cols-2 gap-1.5">
              {VIEW_TYPES.map((v) => (
                <button key={v.value} type="button" onClick={() => update({ view: { ...def.view, type: v.value } })}
                  className={cx("rounded-lg px-2 py-1.5 text-left text-sm ring-1", def.view.type === v.value ? "bg-brand-50 font-medium text-brand-800 ring-brand-300" : "text-slate-700 ring-slate-200 hover:bg-slate-50")}>{v.label}</button>
              ))}
            </div>
            {showChart && (
              <>
                <Field label={def.view.type === "pie" ? "Fatias" : def.view.type === "hbar" ? "Categorias (eixo vertical)" : "Eixo horizontal"}>
                  <Select value={def.view.x ?? ""} onChange={(e) => update({ view: { ...def.view, x: e.target.value || null } })}>
                    <option value="">Automático</option>
                    {dimCols.map((c) => <option key={c.id} value={c.id}>{columnLabel(c, source.fields, def.mode)}</option>)}
                  </Select>
                </Field>
                {def.view.type !== "pie" && (
                  <Field label="Separar em séries por" hint="Uma cor para cada valor desta coluna (ex.: uma barra por fundo).">
                    <Select value={def.view.series ?? ""} onChange={(e) => update({ view: { ...def.view, series: e.target.value || null } })}>
                      <option value="">Nenhuma</option>
                      {dimCols.filter((c) => c.id !== def.view.x).map((c) => <option key={c.id} value={c.id}>{columnLabel(c, source.fields, def.mode)}</option>)}
                    </Select>
                  </Field>
                )}
                {numCols.length > 0 && (
                  <div>
                    <span className="mb-1 block text-sm font-medium text-slate-700">Valores no gráfico</span>
                    <div className="space-y-1 rounded-lg bg-slate-50 p-2">
                      {numCols.map((c) => {
                        const sel = def.view.measures ?? [];
                        const autoUnit = numCols[0] ? effectiveFormat(numCols[0]) : null;
                        const on = sel.length ? sel.includes(c.id) : effectiveFormat(c) === autoUnit;
                        return (
                          <label key={c.id} className="flex items-center gap-2 text-sm">
                            <input type="checkbox" className="rounded border-slate-300 text-brand-600" checked={on}
                              onChange={() => {
                                const base = sel.length ? sel : numCols.filter((x) => effectiveFormat(x) === autoUnit).map((x) => x.id);
                                const next = on ? base.filter((x) => x !== c.id) : [...base, c.id];
                                update({ view: { ...def.view, measures: next } });
                              }} />
                            {c.label}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
            {def.view.type !== "table" && <Toggle checked={def.view.showTable !== false} onChange={(v) => update({ view: { ...def.view, showTable: v } })} label="Mostrar a tabela também" />}
          </Section>
        </div>

        {/* ---------------- prévia ---------------- */}
        <div className="min-w-0 space-y-4">
          {runError && <ErrorBox message={runError} />}
          {result && <Warnings result={result} />}
          <Card title={<span className="flex items-center gap-2">Prévia {running && <span className="text-xs font-normal text-slate-400">atualizando...</span>}</span>}
            actions={result && <span className="text-xs text-slate-500">{result.rows.length.toLocaleString("pt-BR")} linha(s){result.period.label ? ` · ${result.period.label}` : ""}</span>}>
            {!result ? <Spinner label="Gerando prévia..." /> : (
              <div className={cx("space-y-4 transition-opacity", running && "opacity-60")}>
                {def.view.type === "kpi" && <ReportKpis result={result} />}
                {showChart && <ReportChart ref={chartRef} result={result} view={def.view} />}
                {(def.view.type === "table" || def.view.showTable !== false) && (
                  <div className="-mx-5 border-t border-slate-100"><ReportTable result={result} maxHeight={520} /></div>
                )}
              </div>
            )}
          </Card>
        </div>
      </div>

      <Modal open={!!saveOpen} title={saveOpen === "copy" ? "Salvar como novo relatório" : saved ? "Salvar alterações" : "Salvar relatório"} onClose={() => setSaveOpen(null)}
        footer={<><Button variant="ghost" onClick={() => setSaveOpen(null)}>Cancelar</Button><Button loading={saving} onClick={() => save(saveOpen!)}>Salvar</Button></>}>
        <div className="space-y-4">
          {saveError && <ErrorBox message={saveError} />}
          <Field label="Nome" required><Input value={meta.name} autoFocus maxLength={120} onChange={(e) => setMeta({ ...meta, name: e.target.value })} placeholder="Ex.: Arrecadação mensal por fundo" /></Field>
          <Field label="Descrição"><Textarea rows={2} value={meta.description} maxLength={500} onChange={(e) => setMeta({ ...meta, description: e.target.value })} /></Field>
          <div>
            <span className="mb-1 block text-sm font-medium text-slate-700">Quem pode ver</span>
            <div className="space-y-1.5">
              {([["private", "Só eu"], ["shared", "Todos com acesso a relatórios"]] as const).map(([v, l]) => (
                <label key={v} className="flex items-center gap-2 text-sm">
                  <input type="radio" name="visibility" className="border-slate-300 text-brand-600" checked={meta.visibility === v} onChange={() => setMeta({ ...meta, visibility: v })} /> {l}
                </label>
              ))}
            </div>
            <p className="mt-1 text-xs text-slate-500">Cada pessoa só vê os dados das sedes e módulos a que tem acesso.</p>
          </div>
          {manage && <Toggle checked={meta.is_template} onChange={(v) => setMeta({ ...meta, is_template: v })} label="Modelo pronto" description="Aparece em “Modelos” para todos, que podem duplicar e personalizar." />}
        </div>
      </Modal>
    </div>
  );
}

void Trash2;
