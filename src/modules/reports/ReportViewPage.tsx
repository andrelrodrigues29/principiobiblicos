import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Copy, FileSpreadsheet, FileText, FileDown, Pencil, RefreshCw } from "lucide-react";
import { api } from "@/core/api";
import { useAuth } from "@/core/auth";
import { useBranding } from "@/core/branding";
import { Badge, Button, Card, ErrorBox, Field, Input, PageHeader, Select, Spinner, useFeedback } from "@/core/ui";
import { PERIOD_PRESETS, type ReportPeriod, type ReportResult, type SavedReport } from "@shared/reports";
import { useSources } from "./shared";
import { ReportChart, ReportKpis, ReportTable, Warnings } from "./ReportOutput";
import { describeFilters, exportCsv, exportPdf, exportXlsx, type ExportContext } from "./exporters";

export function ReportViewPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { me, access } = useAuth();
  const { branding } = useBranding();
  const { toast } = useFeedback();
  const sources = useSources();
  const [report, setReport] = useState<SavedReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [period, setPeriod] = useState<ReportPeriod | null>(null);
  const [campusId, setCampusId] = useState<string>("default");
  const [result, setResult] = useState<ReportResult | null>(null);
  const [running, setRunning] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const chartRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setReport(null);
    setResult(null);
    api.get<SavedReport>(`/reports/saved/${id}`).then((r) => { setReport(r); setPeriod(r.definition.period); }).catch((e) => setError(e instanceof Error ? e.message : "Erro ao carregar."));
  }, [id]);

  const run = async () => {
    if (!report || !period) return;
    setRunning(true);
    try {
      const campusIds = campusId === "default" ? undefined : campusId === "all" ? null : [Number(campusId)];
      setResult(await api.post<ReportResult>(`/reports/saved/${report.id}/run`, { period, campusIds }));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao gerar o relatório.");
    } finally {
      setRunning(false);
    }
  };
  useEffect(() => {
    if (period?.preset === "custom" && (!period.from || !period.to)) return;
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report, JSON.stringify(period), campusId]);

  if (error && !report) return <ErrorBox message={error} />;
  if (!report || !period) return <Spinner />;
  const def = report.definition;
  const source = sources.data?.sources.find((s) => s.id === def.source);
  const showChart = def.view.type !== "table" && def.view.type !== "kpi";
  const canExport = access.can("reports.export");

  async function doExport(fmt: "pdf" | "xlsx" | "csv") {
    if (!result || !report) return;
    setExporting(fmt);
    try {
      const ctx: ExportContext = {
        title: report.name, description: report.description, result, definition: { ...def, period: period! }, source,
        appName: branding.display_name, logoUrl: branding.logo_url, userName: me?.name ?? "", chartEl: showChart ? chartRef.current : null,
      };
      if (fmt === "pdf") await exportPdf(ctx);
      else if (fmt === "xlsx") exportXlsx(ctx);
      else exportCsv(ctx);
      void api.post(`/reports/saved/${report.id}/exported`, { format: fmt }).catch(() => {});
    } catch (e) {
      toast(e instanceof Error ? e.message : "Não foi possível exportar.", "error");
    } finally {
      setExporting(null);
    }
  }

  const filters = describeFilters(def, source, result ?? undefined);
  return (
    <div>
      <PageHeader
        title={report.name}
        description={report.description ?? source?.label}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to="/relatorios"><Button variant="ghost" icon={<ArrowLeft className="size-4" />}>Relatórios</Button></Link>
            {access.can("reports.create") && <Button variant="secondary" icon={<Copy className="size-4" />} onClick={() => navigate(`/relatorios/novo?de=${report.id}`)}>Duplicar</Button>}
            {report.can_edit && <Button variant="secondary" icon={<Pencil className="size-4" />} onClick={() => navigate(`/relatorios/${report.id}/editar`)}>Editar</Button>}
          </div>
        }
      />
      <div className="space-y-4">
        <Card>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
            {source?.dateField && (
              <>
                <Field label="Período" className="lg:w-56">
                  <Select value={period.preset} onChange={(e) => setPeriod({ ...period, preset: e.target.value as never })}>
                    {PERIOD_PRESETS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                  </Select>
                </Field>
                {period.preset === "custom" && (
                  <>
                    <Field label="De" className="lg:w-44"><Input type="date" value={period.from ?? ""} onChange={(e) => setPeriod({ ...period, from: e.target.value || null })} /></Field>
                    <Field label="Até" className="lg:w-44"><Input type="date" value={period.to ?? ""} onChange={(e) => setPeriod({ ...period, to: e.target.value || null })} /></Field>
                  </>
                )}
              </>
            )}
            {source?.campusScoped && (me?.campuses.length ?? 0) > 1 && (
              <Field label="Sedes" className="lg:w-56">
                <Select value={campusId} onChange={(e) => setCampusId(e.target.value)}>
                  <option value="default">Como salvo no relatório</option>
                  <option value="all">Todas as minhas sedes</option>
                  {me!.campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </Field>
            )}
            <Button variant="ghost" icon={<RefreshCw className="size-4" />} loading={running} onClick={run} className="lg:mb-0.5">Atualizar</Button>
            {canExport && (
              <div className="flex flex-wrap gap-2 lg:ml-auto">
                <Button variant="secondary" icon={<FileText className="size-4" />} loading={exporting === "pdf"} disabled={!result} onClick={() => doExport("pdf")}>PDF</Button>
                <Button variant="secondary" icon={<FileSpreadsheet className="size-4" />} loading={exporting === "xlsx"} disabled={!result} onClick={() => doExport("xlsx")}>Excel</Button>
                <Button variant="ghost" icon={<FileDown className="size-4" />} loading={exporting === "csv"} disabled={!result} onClick={() => doExport("csv")}>CSV</Button>
              </div>
            )}
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
            {result?.period.label && <Badge>{result.period.label}{result.period.from && result.period.to ? ` · ${result.period.from.split("-").reverse().join("/")} a ${result.period.to.split("-").reverse().join("/")}` : ""}</Badge>}
            {result?.campuses.length ? <Badge>{result.campuses.length > 3 ? `${result.campuses.length} sedes` : result.campuses.join(", ")}</Badge> : null}
            {filters.map((f) => <Badge key={f} tone="blue">{f}</Badge>)}
            {report.is_template && <Badge tone="amber">Modelo</Badge>}
          </div>
        </Card>
        {error && <ErrorBox message={error} onRetry={run} />}
        {result && <Warnings result={result} />}
        {!result ? <Spinner label="Gerando relatório..." /> : (
          <div className={running ? "opacity-60 transition-opacity" : "transition-opacity"}>
            {def.view.type === "kpi" && <Card><ReportKpis result={result} /></Card>}
            {showChart && <Card className="mb-4"><ReportChart ref={chartRef} result={result} view={def.view} /></Card>}
            {(def.view.type === "table" || def.view.showTable !== false) && (
              <Card padded={false} className={def.view.type === "kpi" ? "mt-4" : ""} title={`${result.rows.length.toLocaleString("pt-BR")} linha(s)`}>
                <ReportTable result={result} maxHeight={640} />
              </Card>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
