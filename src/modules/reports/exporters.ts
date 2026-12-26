/**
 * Exportação de relatórios: Excel (.xlsx), PDF e CSV — tudo gerado no navegador.
 */
import {
  FILTER_OPS,
  csvCell,
  effectiveFormat,
  formatCell,
  isNumericColumn,
  type ReportDefinition,
  type ReportResult,
  type ResultColumn,
  type SourceMeta,
} from "@shared/reports";
import { buildXlsx, type XCell, type XStyle } from "./xlsx";

export interface ExportContext {
  title: string;
  description?: string | null;
  result: ReportResult;
  definition: ReportDefinition;
  source: SourceMeta | undefined;
  appName: string;
  /** Logo da igreja (aparência da sede), para o cabeçalho do PDF. */
  logoUrl?: string | null;
  userName: string;
  /** Elemento que contém o gráfico (SVG do recharts), para o PDF. */
  chartEl?: HTMLElement | null;
}

const visible = (r: ReportResult) => r.columns.map((c, i) => ({ c, i })).filter(({ c }) => !c.hidden);

export function slug(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 60) || "relatorio";
}

function download(data: BlobPart, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const generatedAt = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

/** Texto legível dos filtros do relatório. */
export function describeFilters(def: ReportDefinition, source: SourceMeta | undefined, result?: ReportResult): string[] {
  const label = (f: ReportDefinition["filters"][number]) =>
    f.target === "column"
      ? result?.columns.find((c) => c.id === f.ref)?.label ?? f.ref
      : source?.fields.find((x) => x.key === f.ref)?.label ?? f.ref;
  return def.filters.map((f) => {
    const op = FILTER_OPS.find((o) => o.value === f.op)?.label ?? f.op;
    const v = f.op === "between" ? `${f.value} e ${f.value2}` : f.op === "in" || f.op === "not_in" ? (f.values ?? []).join(", ") : f.op === "empty" || f.op === "not_empty" ? "" : String(f.value ?? "");
    return `${label(f)} ${op}${v ? ` ${v}` : ""}`;
  });
}

export function headerLines(ctx: ExportContext): string[] {
  const r = ctx.result;
  const lines: string[] = [];
  const parts: string[] = [];
  if (r.period.label) parts.push(`Período: ${r.period.label}${r.period.from && r.period.to && ctx.definition.period.preset !== "custom" ? ` (${fmtD(r.period.from)} a ${fmtD(r.period.to)})` : ""}`);
  if (r.campuses.length) parts.push(`Sedes: ${r.campuses.join(", ")}`);
  if (parts.length) lines.push(parts.join("  ·  "));
  const filters = describeFilters(ctx.definition, ctx.source, r);
  if (filters.length) lines.push(`Filtros: ${filters.join("; ")}`);
  lines.push(`Fonte: ${ctx.source?.label ?? ctx.definition.source}  ·  Gerado em ${generatedAt(r.generatedAt)} por ${ctx.userName}`);
  return lines;
}
const fmtD = (iso: string) => iso.split("-").reverse().join("/");

// ---------------------------------------------------------------------------
// Excel
// ---------------------------------------------------------------------------

function xStyle(c: ResultColumn, total: boolean): XStyle {
  const f = effectiveFormat(c);
  const decimals = c.decimals ?? null;
  if (f === "money") return total ? "totalMoney" : "money";
  if (f === "percent") return total ? "totalPercent" : "percent";
  if (f === "number") return decimals ? (total ? "totalDecimal" : "decimal") : total ? "totalInt" : "int";
  return total ? "totalText" : "default";
}

function xCell(v: ReportResult["rows"][number][number], c: ResultColumn, total = false): XCell {
  if (v === null || v === undefined || v === "") return null;
  if (c.bucket) return { t: "s", v: formatCell(v, c), style: total ? "totalText" : "default" };
  const f = effectiveFormat(c);
  if (typeof v === "number" && isNumericColumn(c)) {
    // inteiros ficam inteiros; o resto respeita o formato (Excel guarda o valor completo)
    const style = f === "number" && !Number.isInteger(v) && !c.decimals ? (total ? "totalDecimal" : "decimal") : xStyle(c, total);
    return { t: "n", v, style };
  }
  if (f === "date" && /^\d{4}-\d{2}-\d{2}$/.test(String(v))) return { t: "d", v: String(v), style: "date" };
  return { t: "s", v: String(v), style: total ? "totalText" : "default" };
}

export function exportXlsx(ctx: ExportContext) {
  const cols = visible(ctx.result);
  const rows: XCell[][] = [];
  rows.push([{ t: "s", v: ctx.title, style: "title" }]);
  if (ctx.description) rows.push([{ t: "s", v: ctx.description, style: "subtitle" }]);
  for (const l of headerLines(ctx)) rows.push([{ t: "s", v: l, style: "subtitle" }]);
  rows.push([]);
  const headerRow = rows.length;
  rows.push(cols.map(({ c }) => ({ t: "s", v: c.label, style: "header" })));
  for (const r of ctx.result.rows) rows.push(cols.map(({ c, i }) => xCell(r[i], c)));
  const lastDataRow = rows.length - 1;
  if (ctx.result.totals) {
    rows.push(cols.map(({ c, i }, k) => (k === 0 && (ctx.result.totals![i] === null || !isNumericColumn(c)) ? { t: "s", v: "Total", style: "totalText" } : xCell(ctx.result.totals![i], c, true) ?? { t: "s", v: "", style: "totalText" })));
  }
  const widths = cols.map(({ c, i }) =>
    Math.max(c.label.length * 0.9, ...ctx.result.rows.slice(0, 300).map((r) => formatCell(r[i], c).length)) + 2,
  );
  const bytes = buildXlsx(
    [{ name: ctx.title, rows, widths, headerRow, filterLastRow: lastDataRow }],
    { title: ctx.title, author: `${ctx.appName} — ${ctx.userName}` },
  );
  download(bytes as BlobPart, `${slug(ctx.title)}.xlsx`, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}

// ---------------------------------------------------------------------------
// CSV (Excel em português: ponto e vírgula, vírgula decimal, BOM UTF-8)
// ---------------------------------------------------------------------------

export function exportCsv(ctx: ExportContext) {
  const cols = visible(ctx.result);
  // csvCell também neutraliza texto com cara de fórmula (=, +, -, @)
  const q = csvCell;
  const val = (v: ReportResult["rows"][number][number], c: ResultColumn) => {
    if (v === null || v === undefined) return "";
    if (c.bucket) return q(formatCell(v, c));
    if (typeof v === "number") return String(v).replace(".", ",");
    if (effectiveFormat(c) === "date") return q(formatCell(v, c));
    return q(String(v));
  };
  const lines = [cols.map(({ c }) => q(c.label)).join(";"), ...ctx.result.rows.map((r) => cols.map(({ c, i }) => val(r[i], c)).join(";"))];
  if (ctx.result.totals) lines.push(cols.map(({ c, i }, k) => (k === 0 && ctx.result.totals![i] === null ? "Total" : val(ctx.result.totals![i], c))).join(";"));
  download("\ufeff" + lines.join("\r\n"), `${slug(ctx.title)}.csv`, "text/csv;charset=utf-8");
}

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------

/** Converte o SVG do gráfico em PNG (para embutir no PDF). */
async function chartToPng(el: HTMLElement): Promise<{ data: string; w: number; h: number } | null> {
  const svg = el.querySelector("svg.recharts-surface") as SVGSVGElement | null;
  if (!svg) return null;
  const box = svg.getBoundingClientRect();
  if (!box.width || !box.height) return null;
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(box.width));
  clone.setAttribute("height", String(box.height));
  clone.style.fontFamily = "Helvetica, Arial, sans-serif";
  const legend = el.querySelector("[data-legend]") as HTMLElement | null;
  const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(clone))}`;
  const img = new Image();
  await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error("svg")); img.src = src; });
  const scale = 2;
  const legendItems = legend ? [...legend.querySelectorAll("[data-legend-item]")].map((n) => ({ color: (n as HTMLElement).dataset.color ?? "#000", label: n.textContent ?? "" })) : [];
  const legendH = legendItems.length ? 26 : 0;
  const canvas = document.createElement("canvas");
  canvas.width = box.width * scale;
  canvas.height = (box.height + legendH) * scale;
  const g = canvas.getContext("2d")!;
  g.scale(scale, scale);
  g.fillStyle = "#fff";
  g.fillRect(0, 0, box.width, box.height + legendH);
  // legenda desenhada acima do gráfico
  let x = 8;
  g.font = "12px Helvetica, Arial, sans-serif";
  g.textBaseline = "middle";
  for (const it of legendItems) {
    g.fillStyle = it.color;
    g.fillRect(x, 8, 10, 10);
    g.fillStyle = "#334155";
    g.fillText(it.label, x + 14, 13);
    x += 14 + g.measureText(it.label).width + 16;
  }
  g.drawImage(img, 0, legendH, box.width, box.height);
  return { data: canvas.toDataURL("image/png"), w: box.width, h: box.height + legendH };
}

/** Carrega o logo como PNG (dataURL) mantendo a proporção. */
async function logoToPng(url: string): Promise<{ data: string; w: number; h: number } | null> {
  const img = new Image();
  img.crossOrigin = "anonymous";
  await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error("logo")); img.src = url; });
  const k = Math.min(1, 256 / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * k));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return { data: canvas.toDataURL("image/png"), w: canvas.width, h: canvas.height };
}

export async function exportPdf(ctx: ExportContext) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const cols = visible(ctx.result);
  const landscape = cols.length > 5 || !!ctx.chartEl;
  const doc = new jsPDF({ orientation: landscape ? "landscape" : "portrait", unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 36;
  let y = M;
  // cor principal da sede (tom escuro, para o título)
  const brand = getComputedStyle(document.documentElement).getPropertyValue("--color-brand-900").trim() || "#1e3a8a";
  const [br, bg, bb] = /^#[0-9a-f]{6}$/i.test(brand) ? [1, 3, 5].map((i) => parseInt(brand.slice(i, i + 2), 16)) : [30, 58, 138];
  let x = M;
  if (ctx.logoUrl) {
    try {
      const logo = await logoToPng(ctx.logoUrl);
      if (logo) {
        const h = 34;
        const w = Math.min(90, (logo.w / logo.h) * h);
        doc.addImage(logo.data, "PNG", M, y - 10, w, (logo.h / logo.w) * w);
        x = M + w + 12;
      }
    } catch {
      /* sem logo no PDF se não carregar */
    }
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(ctx.appName.toUpperCase(), x, y);
  y += 18;
  doc.setFontSize(16);
  doc.setTextColor(br, bg, bb);
  doc.text(ctx.title, x, y);
  y += 8;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  const info = [...(ctx.description ? [ctx.description] : []), ...headerLines(ctx)];
  for (const l of info) {
    const wrapped = doc.splitTextToSize(l, W - 2 * M) as string[];
    for (const w of wrapped) { y += 12; doc.text(w, M, y); }
  }
  y += 14;

  if (ctx.chartEl) {
    try {
      const png = await chartToPng(ctx.chartEl);
      if (png) {
        const maxW = W - 2 * M;
        const maxH = Math.min(H * 0.55, H - y - M);
        const k = Math.min(maxW / png.w, maxH / png.h);
        doc.addImage(png.data, "PNG", M, y, png.w * k, png.h * k);
        y += png.h * k + 14;
      }
    } catch {
      /* sem gráfico no PDF se o navegador não conseguir converter */
    }
  }

  const numeric = cols.map(({ c }) => isNumericColumn(c));
  const body = ctx.result.rows.map((r) => cols.map(({ c, i }) => formatCell(r[i], c)));
  const foot = ctx.result.totals
    ? [cols.map(({ c, i }, k) => (k === 0 && (ctx.result.totals![i] === null || !isNumericColumn(c)) ? "Total" : formatCell(ctx.result.totals![i], c)))]
    : undefined;
  if (body.length || foot) {
    if (y > H - 120) { doc.addPage(); y = M; }
    autoTable(doc, {
      startY: y,
      head: [cols.map(({ c }) => c.label)],
      body,
      foot,
      margin: { left: M, right: M, bottom: 40 },
      styles: { font: "helvetica", fontSize: cols.length > 10 ? 7 : 8.5, cellPadding: 4, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.5 },
      headStyles: { fillColor: [232, 238, 247], textColor: [30, 41, 59], fontStyle: "bold" },
      footStyles: { fillColor: [248, 250, 252], textColor: [15, 23, 42], fontStyle: "bold" },
      alternateRowStyles: { fillColor: [250, 251, 253] },
      columnStyles: Object.fromEntries(numeric.map((n, k) => [k, { halign: n ? "right" : "left" }])),
      didParseCell: (d) => {
        if ((d.section === "head" || d.section === "foot") && numeric[d.column.index]) d.cell.styles.halign = "right";
      },
      showFoot: "lastPage",
    });
  } else {
    doc.setFontSize(10);
    doc.text("Nenhum dado encontrado para os filtros escolhidos.", M, y + 12);
  }

  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(`${ctx.title}  ·  ${generatedAt(ctx.result.generatedAt)}`, M, H - 20);
    doc.text(`Página ${p} de ${pages}`, W - M, H - 20, { align: "right" });
  }
  doc.save(`${slug(ctx.title)}.pdf`);
}
