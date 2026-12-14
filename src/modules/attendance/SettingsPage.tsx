import { useState } from "react";
import { ArrowDown, ArrowUp, CalendarDays, Gauge, Pencil, Plus, Tags, Trash2 } from "lucide-react";
import { api } from "@/core/api";
import { useAuth } from "@/core/auth";
import { Badge, Button, Card, EmptyState, ErrorBox, Field, Input, Modal, PageHeader, Select, Spinner, Table, Td, Th, Toggle, cx, useFeedback } from "@/core/ui";
import { WEEKDAYS } from "@shared/dates";
import type { Metric, Schedule, ServiceType } from "@shared/types";
import { PALETTE, useAttendanceOptions, type AttendanceOptions } from "./shared";

type Tab = "agenda" | "tipos" | "metricas";

export function SettingsPage() {
  const { campus } = useAuth();
  const [tab, setTab] = useState<Tab>("agenda");
  const opts = useAttendanceOptions(campus?.id);
  const tabs: { id: Tab; label: string; icon: typeof Tags }[] = [
    { id: "agenda", label: "Agenda semanal", icon: CalendarDays },
    { id: "tipos", label: "Tipos de culto", icon: Tags },
    { id: "metricas", label: "Métricas", icon: Gauge },
  ];
  return (
    <>
      <PageHeader title="Configurações de cultos" description={`Cultos, dias da semana e o que é contado · ${campus?.name ?? ""}`} />
      <div className="mb-5 flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={cx(
              "flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition",
              tab === t.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900",
            )}
          >
            <t.icon className="size-4" /> {t.label}
          </button>
        ))}
      </div>
      {opts.error && <ErrorBox message={opts.error} onRetry={opts.reload} />}
      {opts.loading && !opts.data && <Spinner />}
      {opts.data && campus && (
        <>
          {tab === "agenda" && <ScheduleTab data={opts.data} campusId={campus.id} reload={opts.reload} />}
          {tab === "tipos" && <ServiceTypesTab data={opts.data} campusId={campus.id} reload={opts.reload} />}
          {tab === "metricas" && <MetricsTab metrics={opts.data.metrics} reload={opts.reload} />}
        </>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */

function useSaver(reload: () => void) {
  const { toast, confirm } = useFeedback();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(fn: () => Promise<unknown>, okMsg: string): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      await fn();
      toast(okMsg);
      reload();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao salvar.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function remove(title: string, message: string, fn: () => Promise<unknown>) {
    if (!(await confirm({ title, message, confirmLabel: "Excluir", danger: true }))) return;
    try {
      await fn();
      toast("Excluído.");
      reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Erro ao excluir.", "error");
    }
  }
  return { busy, error, setError, run, remove };
}

/* ---------------- Agenda semanal ---------------- */

function ScheduleTab({ data, campusId, reload }: { data: AttendanceOptions; campusId: number; reload: () => void }) {
  const { can } = useAuth();
  const editable = can("attendance.settings");
  const s = useSaver(reload);
  const [edit, setEdit] = useState<Partial<Schedule> | null>(null);
  const types = data.serviceTypes;
  const typeOf = (id: number) => types.find((t) => t.id === id);

  async function save() {
    if (!edit) return;
    const body = { campus_id: campusId, service_type_id: Number(edit.service_type_id), weekday: Number(edit.weekday), start_time: edit.start_time, active: edit.active ?? true };
    const ok = await s.run(() => (edit.id ? api.put(`/attendance/schedules/${edit.id}`, body) : api.post("/attendance/schedules", body)), "Agenda atualizada.");
    if (ok) setEdit(null);
  }

  return (
    <>
      <p className="mb-4 text-sm text-slate-600">
        Defina em quais dias e horários acontecem os cultos. A agenda sugere automaticamente o culto ao registrar a contagem.
        Cultos fora da agenda (eventos, conferências) podem ser registrados normalmente.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        {WEEKDAYS.map((day, wd) => {
          const items = data.schedules.filter((x) => x.weekday === wd).sort((a, b) => a.start_time.localeCompare(b.start_time));
          return (
            <div key={wd} className="flex flex-col rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
              <p className="mb-2 text-sm font-semibold text-slate-800">{day}</p>
              <ul className="flex-1 space-y-2">
                {items.length === 0 && <li className="text-xs text-slate-400">Sem cultos</li>}
                {items.map((x) => {
                  const t = typeOf(x.service_type_id);
                  return (
                    <li key={x.id}>
                      <button
                        disabled={!editable}
                        onClick={() => { s.setError(null); setEdit(x); }}
                        className={cx("w-full rounded-lg px-2.5 py-2 text-left ring-1 ring-slate-200 transition hover:bg-slate-50", !x.active && "opacity-50")}
                        style={{ borderLeft: `4px solid ${t?.color ?? "#94a3b8"}` }}
                      >
                        <span className="block text-sm font-semibold tabular-nums">{x.start_time}</span>
                        <span className="block truncate text-xs text-slate-600">{t?.name}{!x.active && " (pausado)"}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {editable && (
                <button
                  onClick={() => { s.setError(null); setEdit({ weekday: wd, start_time: "", service_type_id: types.find((t) => t.active)?.id, active: true }); }}
                  className="mt-3 flex items-center justify-center gap-1 rounded-lg border border-dashed border-slate-300 py-1.5 text-xs font-medium text-slate-500 hover:border-brand-500 hover:text-brand-600"
                >
                  <Plus className="size-3.5" /> Adicionar
                </button>
              )}
            </div>
          );
        })}
      </div>

      <Modal
        open={!!edit}
        title={edit?.id ? "Editar horário" : "Novo horário de culto"}
        onClose={() => setEdit(null)}
        footer={
          <>
            {edit?.id && (
              <Button variant="ghost" className="mr-auto text-red-600" icon={<Trash2 className="size-4" />}
                onClick={() => { const id = edit.id; setEdit(null); void s.remove("Remover horário", "Remover este horário da agenda? Os registros já feitos não são afetados.", () => api.del(`/attendance/schedules/${id}`)); }}>
                Remover
              </Button>
            )}
            <Button variant="secondary" onClick={() => setEdit(null)}>Cancelar</Button>
            <Button loading={s.busy} onClick={save}>Salvar</Button>
          </>
        }
      >
        {edit && (
          <div className="space-y-4">
            {s.error && <ErrorBox message={s.error} />}
            <div className="grid grid-cols-2 gap-4">
              <Field label="Dia da semana">
                <Select value={edit.weekday} onChange={(e) => setEdit({ ...edit, weekday: Number(e.target.value) })}>
                  {WEEKDAYS.map((d, i) => <option key={i} value={i}>{d}</option>)}
                </Select>
              </Field>
              <Field label="Horário">
                <Input type="time" value={edit.start_time ?? ""} onChange={(e) => setEdit({ ...edit, start_time: e.target.value })} required />
              </Field>
            </div>
            <Field label="Culto" hint="Não encontrou? Cadastre na aba “Tipos de culto”.">
              <Select value={edit.service_type_id ?? ""} onChange={(e) => setEdit({ ...edit, service_type_id: Number(e.target.value) })}>
                {types.filter((t) => t.active || t.id === edit.service_type_id).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Select>
            </Field>
            <Toggle checked={edit.active ?? true} onChange={(v) => setEdit({ ...edit, active: v })} label="Ativo" description="Desative para pausar temporariamente (ex.: férias) sem perder a configuração." />
          </div>
        )}
      </Modal>
    </>
  );
}

/* ---------------- Tipos de culto ---------------- */

function ServiceTypesTab({ data, campusId, reload }: { data: AttendanceOptions; campusId: number; reload: () => void }) {
  const { can } = useAuth();
  const editable = can("attendance.settings");
  const s = useSaver(reload);
  const [edit, setEdit] = useState<Partial<ServiceType> | null>(null);

  async function save() {
    if (!edit) return;
    const body = {
      campus_id: campusId,
      name: edit.name ?? "",
      description: edit.description || null,
      color: edit.color ?? PALETTE[0],
      sort_order: Number(edit.sort_order ?? 0),
      active: edit.active ?? true,
    };
    const ok = await s.run(
      () => (edit.id ? api.put(`/attendance/service-types/${edit.id}`, body) : api.post("/attendance/service-types", body)),
      edit.id ? "Culto atualizado." : "Culto criado.",
    );
    if (ok) setEdit(null);
  }

  const nextColor = PALETTE[data.serviceTypes.length % PALETTE.length];

  return (
    <Card
      title="Tipos de culto"
      padded={false}
      actions={editable && (
        <Button icon={<Plus className="size-4" />} onClick={() => { s.setError(null); setEdit({ color: nextColor, active: true, sort_order: (data.serviceTypes.length + 1) * 10 }); }}>
          Novo culto
        </Button>
      )}
    >
      {data.serviceTypes.length === 0 ? (
        <EmptyState title="Nenhum culto cadastrado" description="Cadastre os tipos de culto da sua igreja (ex.: Culto da Família, Culto de Fé)." />
      ) : (
        <Table>
          <thead><tr><Th>Nome</Th><Th>Descrição</Th><Th>Na agenda</Th><Th>Situação</Th><Th /></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {data.serviceTypes.map((t) => {
              const slots = data.schedules.filter((x) => x.service_type_id === t.id);
              return (
                <tr key={t.id} className="hover:bg-slate-50">
                  <Td><Badge color={t.color}>{t.name}</Badge></Td>
                  <Td className="max-w-xs truncate text-slate-500">{t.description ?? "—"}</Td>
                  <Td className="text-slate-500">{slots.length ? slots.map((x) => `${WEEKDAYS[x.weekday].slice(0, 3)} ${x.start_time}`).join(", ") : "—"}</Td>
                  <Td>{t.active ? <Badge tone="green">Ativo</Badge> : <Badge>Inativo</Badge>}</Td>
                  <Td className="text-right">
                    {editable && (
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" aria-label={`Editar ${t.name}`} onClick={() => { s.setError(null); setEdit(t); }}><Pencil className="size-4" /></Button>
                        <Button variant="ghost" aria-label={`Excluir ${t.name}`} className="text-red-600"
                          onClick={() => s.remove("Excluir culto", `Excluir "${t.name}"? Só é possível se não houver registros com ele.`, () => api.del(`/attendance/service-types/${t.id}`))}>
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    )}
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}

      <Modal open={!!edit} title={edit?.id ? "Editar culto" : "Novo tipo de culto"} onClose={() => setEdit(null)}
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancelar</Button><Button loading={s.busy} onClick={save}>Salvar</Button></>}>
        {edit && (
          <div className="space-y-4">
            {s.error && <ErrorBox message={s.error} />}
            <Field label="Nome" required><Input value={edit.name ?? ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} autoFocus maxLength={80} /></Field>
            <Field label="Descrição"><Input value={edit.description ?? ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} maxLength={300} /></Field>
            <Field label="Cor de identificação">
              <div className="flex flex-wrap items-center gap-2">
                {PALETTE.map((c) => (
                  <button key={c} type="button" aria-label={`Cor ${c}`} onClick={() => setEdit({ ...edit, color: c })}
                    className={cx("size-8 rounded-full ring-2 ring-offset-2 transition", edit.color === c ? "ring-slate-900" : "ring-transparent")}
                    style={{ backgroundColor: c }} />
                ))}
                <input type="color" aria-label="Cor personalizada" value={edit.color ?? PALETTE[0]} onChange={(e) => setEdit({ ...edit, color: e.target.value })} className="h-8 w-10 cursor-pointer rounded border-0" />
              </div>
            </Field>
            <Field label="Ordem de exibição" hint="Menor aparece primeiro">
              <Input type="number" value={edit.sort_order ?? 0} onChange={(e) => setEdit({ ...edit, sort_order: Number(e.target.value) })} className="w-32" />
            </Field>
            <Toggle checked={edit.active ?? true} onChange={(v) => setEdit({ ...edit, active: v })} label="Ativo" description="Cultos inativos não aparecem para novos registros, mas o histórico é mantido." />
          </div>
        )}
      </Modal>
    </Card>
  );
}

/* ---------------- Métricas ---------------- */

const CATEGORIES: { id: Metric["category"]; label: string }[] = [
  { id: "pessoas", label: "Pessoas" },
  { id: "veiculos", label: "Estacionamento" },
  { id: "outros", label: "Outros" },
];

function MetricsTab({ metrics, reload }: { metrics: Metric[]; reload: () => void }) {
  const { access } = useAuth();
  const editable = access.campusesWith("attendance.settings") === "all";
  const s = useSaver(reload);
  const [edit, setEdit] = useState<Partial<Metric> | null>(null);
  const sorted = [...metrics].sort((a, b) => a.sort_order - b.sort_order);

  const bodyOf = (m: Partial<Metric>) => ({
    label: m.label ?? "",
    description: m.description || null,
    category: m.category ?? "pessoas",
    include_in_total: m.include_in_total ?? false,
    required: m.required ?? false,
    sort_order: Number(m.sort_order ?? 0),
    active: m.active ?? true,
  });

  async function save() {
    if (!edit) return;
    const ok = await s.run(
      () => (edit.id ? api.put(`/attendance/metrics/${edit.id}`, bodyOf(edit)) : api.post("/attendance/metrics", bodyOf(edit))),
      edit.id ? "Métrica atualizada." : "Métrica criada.",
    );
    if (ok) setEdit(null);
  }

  async function move(i: number, dir: -1 | 1) {
    const a = sorted[i], b = sorted[i + dir];
    if (!a || !b) return;
    await s.run(async () => {
      await api.put(`/attendance/metrics/${a.id}`, { ...bodyOf(a), sort_order: b.sort_order });
      await api.put(`/attendance/metrics/${b.id}`, { ...bodyOf(b), sort_order: a.sort_order === b.sort_order ? a.sort_order + dir : a.sort_order });
    }, "Ordem atualizada.");
  }

  return (
    <Card
      title="Métricas contadas em cada culto"
      padded={false}
      actions={editable && (
        <Button icon={<Plus className="size-4" />} onClick={() => { s.setError(null); setEdit({ category: "pessoas", active: true, sort_order: (sorted.at(-1)?.sort_order ?? 0) + 10 }); }}>
          Nova métrica
        </Button>
      )}
    >
      <p className="border-b border-slate-100 px-5 py-3 text-sm text-slate-600">
        As métricas valem para todas as sedes. O <b>Público total</b> é a soma das métricas marcadas como “soma no total”.
        Para parar de contar algo, desative a métrica: o histórico é preservado.
      </p>
      <Table>
        <thead><tr><Th>Ordem</Th><Th>Métrica</Th><Th>Grupo</Th><Th>Soma no total</Th><Th>Obrigatória</Th><Th>Situação</Th><Th /></tr></thead>
        <tbody className="divide-y divide-slate-100">
          {sorted.map((m, i) => (
            <tr key={m.id} className={cx("hover:bg-slate-50", !m.active && "text-slate-400")}>
              <Td>
                {editable && (
                  <div className="flex gap-0.5">
                    <button disabled={i === 0} onClick={() => move(i, -1)} className="rounded p-1 hover:bg-slate-200 disabled:opacity-30" aria-label="Subir"><ArrowUp className="size-3.5" /></button>
                    <button disabled={i === sorted.length - 1} onClick={() => move(i, 1)} className="rounded p-1 hover:bg-slate-200 disabled:opacity-30" aria-label="Descer"><ArrowDown className="size-3.5" /></button>
                  </div>
                )}
              </Td>
              <Td><span className="font-medium">{m.label}</span>{m.description && <span className="block text-xs text-slate-500">{m.description}</span>}</Td>
              <Td>{CATEGORIES.find((c) => c.id === m.category)?.label}</Td>
              <Td>{m.include_in_total ? <Badge tone="blue">Sim</Badge> : "Não"}</Td>
              <Td>{m.required ? "Sim" : "Não"}</Td>
              <Td>{m.active ? <Badge tone="green">Ativa</Badge> : <Badge>Inativa</Badge>}</Td>
              <Td className="text-right">
                {editable && (
                  <div className="flex justify-end gap-1">
                    <Button variant="ghost" aria-label={`Editar ${m.label}`} onClick={() => { s.setError(null); setEdit(m); }}><Pencil className="size-4" /></Button>
                    <Button variant="ghost" className="text-red-600" aria-label={`Excluir ${m.label}`}
                      onClick={() => s.remove("Excluir métrica", `Excluir "${m.label}"? Só é possível se ainda não houver valores registrados.`, () => api.del(`/attendance/metrics/${m.id}`))}>
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                )}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {!editable && <p className="px-5 py-3 text-xs text-slate-500">Somente quem configura todas as sedes pode alterar métricas.</p>}

      <Modal open={!!edit} title={edit?.id ? "Editar métrica" : "Nova métrica"} onClose={() => setEdit(null)}
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancelar</Button><Button loading={s.busy} onClick={save}>Salvar</Button></>}>
        {edit && (
          <div className="space-y-4">
            {s.error && <ErrorBox message={s.error} />}
            <Field label="Nome" required hint="Ex.: Pessoas online, Batismos, Ofertantes"><Input value={edit.label ?? ""} onChange={(e) => setEdit({ ...edit, label: e.target.value })} autoFocus maxLength={80} /></Field>
            <Field label="Descrição / instrução para quem conta"><Input value={edit.description ?? ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} maxLength={300} /></Field>
            <Field label="Grupo">
              <Select value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value as Metric["category"] })}>
                {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </Select>
            </Field>
            <Toggle checked={edit.include_in_total ?? false} onChange={(v) => setEdit({ ...edit, include_in_total: v })} label="Soma no público total" description="Ex.: pessoas no templo e voluntários somam; carros não." />
            <Toggle checked={edit.required ?? false} onChange={(v) => setEdit({ ...edit, required: v })} label="Preenchimento obrigatório" />
            <Toggle checked={edit.active ?? true} onChange={(v) => setEdit({ ...edit, active: v })} label="Ativa" description="Métricas inativas deixam de aparecer no formulário." />
          </div>
        )}
      </Modal>
    </Card>
  );
}
