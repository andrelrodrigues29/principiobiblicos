import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, CalendarClock, HandCoins, Save, Trash2 } from "lucide-react";
import { api } from "@/core/api";
import { useAuth } from "@/core/auth";
import { Button, Card, ErrorBox, Field, Input, PageHeader, Select, Spinner, Textarea, cx, fmtNumber, useFeedback } from "@/core/ui";
import { WEEKDAYS, formatDateBR, todayIso, weekdayOf, isValidIsoDate } from "@shared/dates";
import type { AttendanceRecord, Metric } from "@shared/types";
import { useAttendanceOptions, useSortedMetrics } from "./shared";

interface FormState {
  service_date: string;
  start_time: string;
  service_type_id: string;
  event_name: string;
  responsible_name: string;
  notes: string;
  values: Record<string, string>;
}

const CATEGORY_LABEL: Record<Metric["category"], string> = { pessoas: "Pessoas", veiculos: "Estacionamento", outros: "Outros" };

export function RecordFormPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const thenFinance = params.get("depois") === "financeiro";
  const isNew = !id || id === "novo";
  const navigate = useNavigate();
  const { campus, me, can } = useAuth();
  const { toast, confirm } = useFeedback();
  const options = useAttendanceOptions(campus?.id);
  const metrics = useSortedMetrics(options.data?.metrics);
  const [record, setRecord] = useState<AttendanceRecord | null>(null);
  const [form, setForm] = useState<FormState>({
    service_date: (isNew && params.get("data") && isValidIsoDate(params.get("data")!) ? params.get("data")! : todayIso()),
    start_time: "",
    service_type_id: "",
    event_name: "",
    responsible_name: me?.name ?? "",
    notes: "",
    values: {},
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(!isNew);

  useEffect(() => {
    if (isNew) return;
    api.get<AttendanceRecord>(`/attendance/records/${id}`)
      .then((r) => {
        setRecord(r);
        setForm({
          service_date: r.service_date,
          start_time: r.start_time,
          service_type_id: String(r.service_type_id),
          event_name: r.event_name ?? "",
          responsible_name: r.responsible_name ?? "",
          notes: r.notes ?? "",
          values: Object.fromEntries(Object.entries(r.values).map(([k, v]) => [k, String(v)])),
        });
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [id, isNew]);

  const weekday = isValidIsoDate(form.service_date) ? weekdayOf(form.service_date) : null;
  const suggestions = useMemo(
    () => (options.data?.schedules ?? []).filter((s) => s.active && s.weekday === weekday),
    [options.data, weekday],
  );

  // No lançamento novo, seleciona automaticamente o culto agendado quando só há um no dia
  useEffect(() => {
    if (isNew && suggestions.length === 1 && !form.start_time) {
      setForm((f) => ({ ...f, start_time: suggestions[0].start_time, service_type_id: String(suggestions[0].service_type_id) }));
    }
  }, [isNew, suggestions, form.start_time]);

  const typeName = (tid: number) => options.data?.serviceTypes.find((t) => t.id === tid)?.name ?? "";
  const total = metrics.reduce((acc, m) => acc + (m.include_in_total ? Number(form.values[m.key] || 0) : 0), 0);
  // Quem lançou pode corrigir o próprio registro nas primeiras 24h (mesma regra do servidor)
  const ownRecentRecord =
    !!record && record.created_by === me?.id && Date.now() - Date.parse(record.created_at.replace(" ", "T") + "Z") < 24 * 3_600_000;
  const canSave = isNew ? can("attendance.create") : can("attendance.edit") || (ownRecentRecord && can("attendance.create"));
  const grouped = useMemo(() => {
    const g = new Map<Metric["category"], Metric[]>();
    for (const m of metrics) g.set(m.category, [...(g.get(m.category) ?? []), m]);
    const order: Metric["category"][] = ["pessoas", "veiculos", "outros"];
    return [...g.entries()].sort(([a], [b]) => order.indexOf(a) - order.indexOf(b));
  }, [metrics]);

  async function submit(e: FormEvent, another = false) {
    e.preventDefault();
    if (!campus) return;
    setBusy(true);
    setError(null);
    const values: Record<string, number | null> = {};
    for (const m of options.data?.metrics ?? []) {
      const raw = form.values[m.key];
      if (raw !== undefined && raw !== "") values[m.key] = Number(raw);
      else if (raw === "") values[m.key] = null;
    }
    const body = {
      campus_id: campus.id,
      service_type_id: Number(form.service_type_id),
      service_date: form.service_date,
      start_time: form.start_time,
      event_name: form.event_name || null,
      responsible_name: form.responsible_name || null,
      notes: form.notes || null,
      values,
    };
    try {
      const saved = isNew
        ? await api.post<AttendanceRecord>("/attendance/records", body)
        : await api.put<AttendanceRecord>(`/attendance/records/${id}`, body);
      toast(isNew ? "Culto registrado com sucesso." : "Registro atualizado.");
      if (thenFinance && can("finance.create")) {
        navigate(`/financeiro/cultos/${saved.id}`);
      } else if (another) {
        setForm((f) => ({ ...f, start_time: "", service_type_id: "", event_name: "", notes: "", values: {} }));
        document.querySelector("main")?.scrollTo({ top: 0, behavior: "smooth" });
      } else navigate("/cultos/registros");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar.");
      document.querySelector("main")?.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    const ok = await confirm({
      title: "Excluir registro",
      message: `Excluir o registro de ${formatDateBR(form.service_date)} às ${form.start_time}? Esta ação não pode ser desfeita.`,
      confirmLabel: "Excluir",
      danger: true,
    });
    if (!ok) return;
    try {
      await api.del(`/attendance/records/${id}`);
      toast("Registro excluído.");
      navigate("/cultos/registros");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Erro ao excluir.", "error");
    }
  }

  if (loading || options.loading) return <Spinner />;

  return (
    <form onSubmit={(e) => submit(e)} className="mx-auto max-w-3xl">
      <PageHeader
        title={isNew ? "Registrar culto" : "Registro de culto"}
        description={isNew ? `Contagem de pessoas · ${campus?.name}` : `${formatDateBR(form.service_date)} · ${form.start_time}`}
        actions={
          <>
            {!isNew && can("finance.view") && (
              <Link to={`/financeiro/cultos/${id}`}><Button variant="secondary" icon={<HandCoins className="size-4" />}>Dízimos e ofertas</Button></Link>
            )}
            <Button variant="ghost" icon={<ArrowLeft className="size-4" />} onClick={() => navigate(-1)}>Voltar</Button>
          </>
        }
      />
      {error && <div className="mb-4"><ErrorBox message={error} /></div>}

      <div className="space-y-6">
        <Card title="Culto">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Data" required hint={weekday !== null ? WEEKDAYS[weekday] : undefined}>
              <Input type="date" value={form.service_date} max={todayIso()} onChange={(e) => setForm({ ...form, service_date: e.target.value, start_time: isNew ? "" : form.start_time })} required />
            </Field>
            <Field label="Horário" required>
              <Input type="time" value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} required />
            </Field>
            <Field label="Culto" required>
              <Select value={form.service_type_id} onChange={(e) => setForm({ ...form, service_type_id: e.target.value })} required>
                <option value="">Selecione…</option>
                {options.data?.serviceTypes.filter((t) => t.active || String(t.id) === form.service_type_id).map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </Select>
            </Field>
          </div>
          {suggestions.length > 0 && (
            <div className="mt-4">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <CalendarClock className="size-3.5" /> Cultos agendados para {weekday !== null && WEEKDAYS[weekday].toLowerCase()}:
              </p>
              <div className="flex flex-wrap gap-2">
                {suggestions.map((s) => {
                  const selected = form.start_time === s.start_time && form.service_type_id === String(s.service_type_id);
                  return (
                    <button
                      type="button"
                      key={s.id}
                      onClick={() => setForm({ ...form, start_time: s.start_time, service_type_id: String(s.service_type_id) })}
                      className={cx(
                        "rounded-full px-3 py-1.5 text-sm ring-1 transition",
                        selected ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-slate-700 ring-slate-300 hover:bg-slate-50",
                      )}
                    >
                      {typeName(s.service_type_id)} · {s.start_time}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Evento / tema (opcional)" hint="Ex.: Conferência de Páscoa, Santa Ceia">
              <Input value={form.event_name} onChange={(e) => setForm({ ...form, event_name: e.target.value })} maxLength={120} />
            </Field>
            <Field label="Responsável pela contagem">
              <Input value={form.responsible_name} onChange={(e) => setForm({ ...form, responsible_name: e.target.value })} maxLength={120} />
            </Field>
          </div>
        </Card>

        {grouped.map(([cat, ms]) => (
          <Card key={cat} title={CATEGORY_LABEL[cat]}>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              {ms.map((m) => (
                <Field key={m.id} label={m.label} required={m.required} hint={m.description ?? undefined}>
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={1}
                    placeholder="—"
                    value={form.values[m.key] ?? ""}
                    onChange={(e) => setForm({ ...form, values: { ...form.values, [m.key]: e.target.value } })}
                    required={m.required}
                    className="text-lg font-semibold tabular-nums"
                  />
                </Field>
              ))}
            </div>
          </Card>
        ))}

        <Card title="Observações">
          <Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} maxLength={1000} placeholder="Algo relevante sobre o culto (clima, evento na cidade, problemas técnicos…)" />
        </Card>
      </div>

      <div className="sticky bottom-0 -mx-4 mt-6 flex items-center gap-2 sm:gap-3 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border sm:shadow-sm">
        <div className="mr-auto">
          <p className="text-xs text-slate-500">Público total</p>
          <p className="text-xl font-semibold tabular-nums">{fmtNumber(total)}</p>
        </div>
        {!isNew && can("attendance.delete") && (
          <Button variant="ghost" className="text-red-600" icon={<Trash2 className="size-4" />} onClick={remove}>Excluir</Button>
        )}
        {isNew && canSave && (
          <Button variant="secondary" loading={busy} onClick={(e) => submit(e as unknown as FormEvent, true)} title="Salvar e registrar outro">
            <span className="sm:hidden">Salvar + outro</span><span className="hidden sm:inline">Salvar e registrar outro</span>
          </Button>
        )}
        {canSave && <Button type="submit" loading={busy} icon={<Save className="size-4" />}>Salvar</Button>}
      </div>
      {!isNew && record && (
        <p className="mt-3 text-center text-xs text-slate-400">
          Lançado por {record.created_by_name ?? "importação"} · última alteração {new Date(record.updated_at.replace(" ", "T") + "Z").toLocaleString("pt-BR")}
        </p>
      )}
    </form>
  );
}
