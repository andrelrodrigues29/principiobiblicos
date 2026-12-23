import { useRef, useState, type DragEvent } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowLeft, CheckCircle2, Download, FileSpreadsheet, FileUp, Info, RotateCcw, XCircle } from "lucide-react";
import { api } from "@/core/api";
import { useAuth } from "@/core/auth";
import { Badge, Button, Card, ErrorBox, PageHeader, Spinner, Table, Td, Th, cx, fmtNumber, useFeedback } from "@/core/ui";
import { formatDateBR, WEEKDAYS_SHORT, weekdayOf } from "@shared/dates";
import { buildTemplateCsv, IMPORT_MAX_ROWS, type ImportRecord, type LineIssue } from "@shared/importer";
import { useAttendanceOptions, useSortedMetrics } from "./shared";

interface Preview {
  format: "modelo" | "google-forms";
  totalRows: number;
  validRecords: number;
  newRecords: number;
  existingRecords: number;
  toWrite: number;
  columns: { header: string; mappedTo: string | null }[];
  missingRequired: string[];
  errors: LineIssue[];
  errorCount: number;
  warnings: LineIssue[];
  warningCount: number;
  duplicates: { lines: number[]; slot: string; kept: number; identical: boolean }[];
  newServiceTypes: string[];
  inferredService: number;
  typeCounts: Record<string, number>;
  period: { from: string; to: string } | null;
  sample: (ImportRecord & { exists: boolean })[];
  imported: boolean;
  written?: number;
}

/** Lê o arquivo como UTF-8; se não for, como Windows-1252 (padrão do Excel em português). */
async function readText(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder("windows-1252").decode(buf);
  }
}

function download(name: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function Stat({ label, value, tone = "slate" }: { label: string; value: number; tone?: "slate" | "green" | "amber" | "red" }) {
  const tones = { slate: "text-slate-900", green: "text-green-700", amber: "text-amber-700", red: "text-red-700" };
  return (
    <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className={cx("mt-1 text-2xl font-semibold tabular-nums", tones[tone])}>{fmtNumber(value)}</p>
    </div>
  );
}

function IssueList({ items, total, icon }: { items: LineIssue[]; total: number; icon: React.ReactNode }) {
  return (
    <>
      <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto text-sm">
        {items.map((e, i) => (
          <li key={i} className="flex gap-2 px-5 py-2">
            {icon}
            <span><b className="tabular-nums">{e.line ? `Linha ${e.line}` : "Arquivo"}:</b> {e.message}</span>
          </li>
        ))}
      </ul>
      {total > items.length && <p className="border-t border-slate-100 px-5 py-2 text-xs text-slate-500">e mais {total - items.length}…</p>}
    </>
  );
}

export function ImportPage() {
  const { campus } = useAuth();
  const { toast } = useFeedback();
  const options = useAttendanceOptions(campus?.id);
  const metrics = useSortedMetrics(options.data?.metrics);
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [mode, setMode] = useState<"skip" | "replace">("skip");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);

  async function analyze(f: { name: string; text: string }, m = mode) {
    if (!campus) return;
    setBusy(true);
    setError(null);
    try {
      setPreview(await api.post<Preview>("/attendance/import", { campus_id: campus.id, csv: f.text, mode: m, dryRun: true }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao analisar o arquivo.");
      setPreview(null);
    } finally {
      setBusy(false);
    }
  }

  async function pick(f: File | undefined) {
    if (!f) return;
    if (!/\.(csv|txt)$/i.test(f.name)) {
      setError("Envie um arquivo .csv. No Excel ou Google Sheets use “Salvar como / Fazer download → CSV”.");
      return;
    }
    if (f.size > 5_000_000) {
      setError("Arquivo muito grande (máximo 5 MB).");
      return;
    }
    const loaded = { name: f.name, text: await readText(f) };
    setFile(loaded);
    void analyze(loaded);
  }

  async function confirmImport() {
    if (!campus || !file) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<Preview>("/attendance/import", { campus_id: campus.id, csv: file.text, mode, dryRun: false });
      setPreview(res);
      toast(`${fmtNumber(res.written)} registro(s) importado(s) com sucesso.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao importar.");
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setFile(null);
    setPreview(null);
    setError(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    void pick(e.dataTransfer.files[0]);
  };

  if (options.loading) return <Spinner />;
  const types = options.data?.serviceTypes.filter((t) => t.active) ?? [];
  const p = preview;
  const blocked = !!p && (p.missingRequired.length > 0 || p.toWrite === 0);

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="Importar histórico"
        description={`Traga registros de cultos de planilhas ou de outros sistemas · ${campus?.name ?? ""}`}
        actions={<Link to="/cultos/registros"><Button variant="ghost" icon={<ArrowLeft className="size-4" />}>Registros</Button></Link>}
      />
      {error && <div className="mb-4"><ErrorBox message={error} /></div>}

      {p?.imported ? (
        <Card>
          <div className="flex flex-col items-center py-8 text-center">
            <CheckCircle2 className="size-12 text-green-600" />
            <p className="mt-3 text-lg font-semibold">Importação concluída</p>
            <p className="mt-1 text-sm text-slate-600">
              {fmtNumber(p.written)} registro(s) gravado(s)
              {p.period && <> de {formatDateBR(p.period.from)} a {formatDateBR(p.period.to)}</>}.
              {mode === "skip" && p.existingRecords > 0 && <> {fmtNumber(p.existingRecords)} já existente(s) foram mantidos.</>}
              {p.errorCount > 0 && <> {fmtNumber(p.errorCount)} linha(s) com erro não foram importadas.</>}
            </p>
            {p.newServiceTypes.length > 0 && (
              <p className="mt-2 text-sm text-slate-600">Tipos de culto criados: {p.newServiceTypes.join(", ")}. Revise as cores e nomes em Configurações.</p>
            )}
            <div className="mt-6 flex gap-2">
              <Button variant="secondary" icon={<RotateCcw className="size-4" />} onClick={reset}>Importar outro arquivo</Button>
              <Link to="/cultos/registros"><Button>Ver registros</Button></Link>
            </div>
          </div>
        </Card>
      ) : (
        <div className="space-y-6">
          {/* Passo 1 — modelo */}
          <Card title="1. Prepare o arquivo no modelo">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
              <div className="flex-1 space-y-2 text-sm text-slate-600">
                <p>Baixe o modelo, preencha uma linha por culto no Excel ou no Google Sheets e salve como <b>CSV</b>. As colunas do modelo seguem as métricas configuradas hoje no sistema.</p>
                <p>A exportação do <b>formulário antigo do Google Forms</b> (aba “Respostas ao formulário”) também é aceita diretamente, sem ajustes.</p>
              </div>
              <Button
                icon={<Download className="size-4" />}
                onClick={() => options.data && download("modelo-importacao-cultos.csv", buildTemplateCsv(options.data.metrics, options.data.serviceTypes))}
              >
                Baixar modelo (.csv)
              </Button>
            </div>
            <details className="mt-4 rounded-lg bg-slate-50 p-4 text-sm">
              <summary className="cursor-pointer font-medium text-slate-700">Como preencher cada coluna</summary>
              <div className="mt-3 overflow-x-auto">
                <table className="min-w-full text-left">
                  <thead className="text-xs uppercase text-slate-500"><tr><th className="py-1.5 pr-4">Coluna</th><th className="py-1.5 pr-4">Obrigatória</th><th className="py-1.5">Formato e exemplo</th></tr></thead>
                  <tbody className="divide-y divide-slate-200 text-slate-700">
                    <tr><td className="py-1.5 pr-4 font-medium">Data</td><td className="pr-4">Sim</td><td>DD/MM/AAAA — <code>05/01/2025</code></td></tr>
                    <tr><td className="py-1.5 pr-4 font-medium">Horário</td><td className="pr-4">Sim</td><td>HH:MM em 24h — <code>19:30</code></td></tr>
                    <tr>
                      <td className="py-1.5 pr-4 font-medium">Culto</td><td className="pr-4">Não</td>
                      <td>Nome do tipo de culto. Cadastrados: {types.map((t) => t.name).join(", ") || "—"}. Nome novo cria o tipo automaticamente; em branco, usa a agenda da sede para o dia e horário.</td>
                    </tr>
                    <tr><td className="py-1.5 pr-4 font-medium">Evento</td><td className="pr-4">Não</td><td>Tema ou evento — <code>Conferência de Páscoa</code></td></tr>
                    <tr><td className="py-1.5 pr-4 font-medium">Responsável</td><td className="pr-4">Não</td><td>Quem fez a contagem</td></tr>
                    <tr><td className="py-1.5 pr-4 font-medium">Observações</td><td className="pr-4">Não</td><td>Texto livre</td></tr>
                    {metrics.map((m) => (
                      <tr key={m.id}>
                        <td className="py-1.5 pr-4 font-medium">{m.label}</td>
                        <td className="pr-4">{m.required ? "Sim" : "Não"}</td>
                        <td>Número inteiro. Em branco = não contado (diferente de 0).</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-slate-500">
                  <li>Mantenha a primeira linha (cabeçalho) exatamente como no modelo; a ordem das colunas pode mudar.</li>
                  <li>Um mesmo culto (data + horário) repetido no arquivo: vale a última linha.</li>
                  <li>Limite de {fmtNumber(IMPORT_MAX_ROWS)} linhas e 5 MB por arquivo. Separador vírgula ou ponto e vírgula.</li>
                  <li>Nada é gravado antes da sua confirmação: primeiro o sistema mostra a prévia.</li>
                </ul>
              </div>
            </details>
          </Card>

          {/* Passo 2 — enviar */}
          <Card title="2. Envie o arquivo">
            <label
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
              onDragLeave={() => setDrag(false)}
              onDrop={onDrop}
              className={cx(
                "flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition",
                drag ? "border-brand-500 bg-brand-50" : "border-slate-300 hover:border-brand-500 hover:bg-slate-50",
              )}
            >
              <input ref={fileRef} type="file" accept=".csv,text/csv,.txt" className="sr-only" onChange={(e) => void pick(e.target.files?.[0])} />
              {file ? <FileSpreadsheet className="size-10 text-brand-600" /> : <FileUp className="size-10 text-slate-400" />}
              <p className="mt-3 text-sm font-medium text-slate-800">{file ? file.name : "Clique para escolher ou arraste o arquivo .csv aqui"}</p>
              <p className="mt-1 text-xs text-slate-500">{file ? "Clique para trocar o arquivo" : "O arquivo é lido no navegador e enviado direto ao sistema — nada fica salvo em pastas"}</p>
            </label>
            {busy && !p && <Spinner label="Analisando o arquivo…" />}
          </Card>

          {/* Passo 3 — prévia */}
          {p && (
            <Card title="3. Confira a prévia e confirme" className={busy ? "opacity-70" : ""}>
              <div className="space-y-5">
                <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
                  <Badge tone="blue">{p.format === "google-forms" ? "Formato: Google Forms (planilha antiga)" : "Formato: modelo do sistema"}</Badge>
                  {p.period && <span>Período: {formatDateBR(p.period.from)} a {formatDateBR(p.period.to)}</span>}
                </div>

                {p.missingRequired.length > 0 && (
                  <ErrorBox message={`O arquivo não tem as colunas obrigatórias: ${p.missingRequired.join(", ")}. Use o modelo para garantir os nomes corretos.`} />
                )}

                <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
                  <Stat label="Linhas no arquivo" value={p.totalRows} />
                  <Stat label="Registros válidos" value={p.validRecords} />
                  <Stat label="Novos" value={p.newRecords} tone="green" />
                  <Stat label="Já existem no sistema" value={p.existingRecords} tone="amber" />
                  <Stat label="Linhas com erro" value={p.errorCount} tone={p.errorCount ? "red" : "slate"} />
                </div>

                {p.existingRecords > 0 && (
                  <fieldset className="rounded-lg p-4 ring-1 ring-slate-200">
                    <legend className="px-1 text-sm font-medium text-slate-700">{fmtNumber(p.existingRecords)} culto(s) do arquivo já estão no sistema (mesma data e horário)</legend>
                    {(["skip", "replace"] as const).map((m) => (
                      <label key={m} className="flex cursor-pointer items-start gap-2 py-1 text-sm">
                        <input type="radio" name="mode" className="mt-0.5 accent-brand-600" checked={mode === m}
                          onChange={() => { setMode(m); if (file) void analyze(file, m); }} />
                        <span>
                          {m === "skip" ? <><b>Manter os do sistema</b> e importar só os novos</> : <><b>Substituir</b> pelos dados do arquivo</>}
                        </span>
                      </label>
                    ))}
                  </fieldset>
                )}

                {p.newServiceTypes.length > 0 && (
                  <div className="flex gap-2 rounded-lg bg-brand-50 p-3 text-sm text-brand-900 ring-1 ring-brand-100">
                    <Info className="mt-0.5 size-4 shrink-0" />
                    <span>Serão criados os tipos de culto: <b>{p.newServiceTypes.join(", ")}</b>. Se algum for o mesmo culto com outro nome, renomeie a coluna “Culto” no arquivo antes de importar.</span>
                  </div>
                )}
                {p.inferredService > 0 && (
                  <p className="text-xs text-slate-500">{fmtNumber(p.inferredService)} linha(s) sem o nome do culto: o tipo foi deduzido pela agenda / dia da semana.</p>
                )}

                {Object.keys(p.typeCounts).length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(p.typeCounts).sort((a, b) => b[1] - a[1]).map(([t, n]) => <Badge key={t}>{t}: {n}</Badge>)}
                  </div>
                )}

                {p.sample.length > 0 && (
                  <div className="rounded-lg ring-1 ring-slate-200">
                    <p className="border-b border-slate-100 px-4 py-2 text-xs font-medium text-slate-500">Últimos registros do arquivo (amostra)</p>
                    <Table>
                      <thead>
                        <tr>
                          <Th>Data</Th><Th>Culto</Th>
                          {metrics.map((m) => <Th key={m.id} className="text-right">{m.label}</Th>)}
                          <Th>Situação</Th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {p.sample.map((r) => (
                          <tr key={`${r.service_date}${r.start_time}`}>
                            <Td>{formatDateBR(r.service_date)} <span className="text-slate-400">{WEEKDAYS_SHORT[weekdayOf(r.service_date)]} · {r.start_time}</span></Td>
                            <Td>{r.service_type_name}{r.event_name && <span className="ml-1 text-xs text-slate-500">{r.event_name}</span>}</Td>
                            {metrics.map((m) => <Td key={m.id} className="text-right tabular-nums">{r.values[m.key] ?? <span className="text-slate-300">—</span>}</Td>)}
                            <Td>{r.exists ? <Badge tone="amber">{mode === "replace" ? "substituir" : "já existe"}</Badge> : <Badge tone="green">novo</Badge>}</Td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  </div>
                )}

                {p.errorCount > 0 && (
                  <div className="rounded-lg ring-1 ring-red-200">
                    <p className="border-b border-red-100 bg-red-50 px-5 py-2 text-sm font-medium text-red-800">{fmtNumber(p.errorCount)} linha(s) não serão importadas</p>
                    <IssueList items={p.errors} total={p.errorCount} icon={<XCircle className="mt-0.5 size-4 shrink-0 text-red-600" />} />
                  </div>
                )}
                {(p.warningCount > 0 || p.duplicates.length > 0) && (
                  <details className="rounded-lg ring-1 ring-amber-200">
                    <summary className="cursor-pointer bg-amber-50 px-5 py-2 text-sm font-medium text-amber-900">
                      {fmtNumber(p.warningCount + p.duplicates.length)} ajuste(s) automático(s) — clique para ver
                    </summary>
                    {p.duplicates.length > 0 && (
                      <ul className="divide-y divide-slate-100 text-sm">
                        {p.duplicates.map((d, i) => (
                          <li key={i} className="flex gap-2 px-5 py-2">
                            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
                            <span>Linhas {d.lines.join(" e ")}: mesmo culto ({formatDateBR(d.slot.split("|")[0])} {d.slot.split("|")[1]}) — mantida a linha {d.kept}{d.identical ? " (valores iguais)" : " (valores diferentes, confira)"}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <IssueList items={p.warnings} total={p.warningCount} icon={<AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />} />
                  </details>
                )}

                {p.columns.some((c) => !c.mappedTo) && (
                  <p className="text-xs text-slate-500">
                    Colunas ignoradas (não reconhecidas): {p.columns.filter((c) => !c.mappedTo).map((c) => `“${c.header}”`).join(", ")}.
                    Para importá-las, crie a métrica em Configurações com o mesmo nome.
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
                  <Button variant="secondary" onClick={reset}>Cancelar</Button>
                  <Button loading={busy} disabled={blocked} onClick={confirmImport} icon={<FileUp className="size-4" />}>
                    {p.toWrite ? `Importar ${fmtNumber(p.toWrite)} registro(s)` : "Nada para importar"}
                  </Button>
                </div>
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
