import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BarChart3, Copy, FileBarChart, Globe2, Lock, Pencil, Plus, Search, Sparkles, Trash2 } from "lucide-react";
import { api } from "@/core/api";
import { useAuth } from "@/core/auth";
import { useAsync } from "@/core/hooks";
import { Badge, Button, EmptyState, ErrorBox, Input, PageHeader, Select, Spinner, useFeedback } from "@/core/ui";
import { VIEW_TYPES, type SavedReport } from "@shared/reports";
import { useSources } from "./shared";

export function ReportsListPage() {
  const { access, me } = useAuth();
  const navigate = useNavigate();
  const { toast, confirm } = useFeedback();
  const list = useAsync(() => api.get<{ items: SavedReport[] }>("/reports/saved"), []);
  const sources = useSources();
  const [q, setQ] = useState("");
  const [mod, setMod] = useState("");
  const canCreate = access.can("reports.create");

  const srcLabel = (id: string) => sources.data?.sources.find((s) => s.id === id);
  const modules = useMemo(() => [...new Set((sources.data?.sources ?? []).map((s) => s.moduleLabel))], [sources.data]);
  const filtered = (list.data?.items ?? []).filter((r) => {
    const s = srcLabel(r.source);
    if (mod && s?.moduleLabel !== mod) return false;
    const t = `${r.name} ${r.description ?? ""} ${s?.label ?? ""}`.toLowerCase();
    return !q || t.includes(q.toLowerCase());
  });
  const mine = filtered.filter((r) => !r.is_template && r.created_by === me?.id);
  const shared = filtered.filter((r) => !r.is_template && r.created_by !== me?.id);
  const templates = filtered.filter((r) => r.is_template);

  async function remove(r: SavedReport) {
    if (!(await confirm({ title: "Excluir relatório?", message: `“${r.name}” será excluído. Os dados não são afetados.`, confirmLabel: "Excluir", danger: true }))) return;
    try {
      await api.del(`/reports/saved/${r.id}`);
      toast("Relatório excluído.");
      list.reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Erro ao excluir.", "error");
    }
  }

  const Group = ({ title, items, icon }: { title: string; items: SavedReport[]; icon: React.ReactNode }) =>
    items.length ? (
      <section>
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-500">{icon}{title} <span className="font-normal">({items.length})</span></h2>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {items.map((r) => {
            const s = srcLabel(r.source);
            return (
              <div key={r.id} className="group flex flex-col rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 transition hover:ring-brand-300">
                <Link to={`/relatorios/${r.id}`} className="flex-1">
                  <div className="flex items-start gap-3">
                    <div className="rounded-lg bg-brand-50 p-2 text-brand-700"><FileBarChart className="size-5" /></div>
                    <div className="min-w-0">
                      <h3 className="font-semibold text-slate-900 group-hover:text-brand-700">{r.name}</h3>
                      {r.description && <p className="mt-0.5 line-clamp-2 text-sm text-slate-600">{r.description}</p>}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {s && <Badge>{s.moduleLabel}</Badge>}
                    <Badge>{VIEW_TYPES.find((v) => v.value === r.definition.view.type)?.label}</Badge>
                    {!r.is_template && (r.visibility === "shared"
                      ? <Badge tone="green"><Globe2 className="mr-1 inline size-3" />Compartilhado</Badge>
                      : <Badge><Lock className="mr-1 inline size-3" />Privado</Badge>)}
                  </div>
                </Link>
                <div className="mt-3 flex items-center gap-1 border-t border-slate-100 pt-3 text-xs text-slate-500">
                  <span className="truncate">{r.is_template ? "Modelo pronto" : r.created_by_name ? `Por ${r.created_by_name}` : ""}</span>
                  <span className="ml-auto flex gap-1">
                    {canCreate && <button type="button" title="Duplicar e personalizar" onClick={() => navigate(`/relatorios/novo?de=${r.id}`)} className="rounded p-1.5 hover:bg-slate-100 hover:text-slate-800"><Copy className="size-4" /></button>}
                    {r.can_edit && <button type="button" title="Editar" onClick={() => navigate(`/relatorios/${r.id}/editar`)} className="rounded p-1.5 hover:bg-slate-100 hover:text-slate-800"><Pencil className="size-4" /></button>}
                    {r.can_edit && <button type="button" title="Excluir" onClick={() => remove(r)} className="rounded p-1.5 hover:bg-red-50 hover:text-red-600"><Trash2 className="size-4" /></button>}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    ) : null;

  return (
    <div>
      <PageHeader
        title="Relatórios"
        description="Relatórios personalizados de todos os módulos. Abra um modelo, duplique e ajuste do seu jeito, ou crie do zero."
        actions={canCreate && <Button icon={<Plus className="size-4" />} onClick={() => navigate("/relatorios/novo")}>Novo relatório</Button>}
      />
      <div className="mb-6 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar relatório..." className="pl-9" aria-label="Buscar relatório" />
        </div>
        {modules.length > 1 && (
          <Select value={mod} onChange={(e) => setMod(e.target.value)} className="sm:w-56" aria-label="Módulo">
            <option value="">Todos os módulos</option>
            {modules.map((m) => <option key={m} value={m}>{m}</option>)}
          </Select>
        )}
      </div>
      {list.loading && !list.data ? <Spinner /> : list.error ? <ErrorBox message={list.error} onRetry={list.reload} /> : (
        <div className="space-y-8">
          <Group title="Meus relatórios" items={mine} icon={<BarChart3 className="size-4" />} />
          <Group title="Compartilhados comigo" items={shared} icon={<Globe2 className="size-4" />} />
          <Group title="Modelos prontos" items={templates} icon={<Sparkles className="size-4" />} />
          {!filtered.length && (
            <EmptyState icon={<FileBarChart className="size-9" />} title={q || mod ? "Nenhum relatório encontrado" : "Nenhum relatório ainda"}
              description={canCreate ? "Crie um relatório escolhendo a fonte de dados, as colunas e o gráfico." : "Peça a quem gerencia os relatórios para compartilhar um com você."}
              action={canCreate && <Button icon={<Plus className="size-4" />} onClick={() => navigate("/relatorios/novo")}>Novo relatório</Button>} />
          )}
        </div>
      )}
    </div>
  );
}
