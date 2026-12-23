import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Banknote, Check, ClipboardCopy, CreditCard, Mail, MessageCircle, Save, Trash2, Users } from "lucide-react";
import { api } from "@/core/api";
import { useAuth } from "@/core/auth";
import { Badge, Button, Card, ErrorBox, Field, Input, PageHeader, Spinner, Textarea, cx, fmtNumber, useFeedback } from "@/core/ui";
import { formatDateBR, WEEKDAYS, weekdayOf } from "@shared/dates";
import {
  buildReportText, countTotals, formatBRL, formatMoney, parseMoney,
  type CountInput, type FinanceCount, type FinanceOptions, type LinkedService,
} from "@shared/finance";
import { MoneyInput, QtyInput, useFinanceOptions } from "./shared";

interface FormState {
  counted_by: string;
  notes: string;
  cash: Record<string, string>; // `${fund}:${value_cents}` -> quantidade
  methods: Record<string, { qty: string; amount: string }>; // `${fund}:${method}`
  envelopes: Record<string, string>; // fund -> quantidade
  coins: Record<string, string>; // fund -> valor total em moedas
}

const emptyForm = (name = ""): FormState => ({ counted_by: name, notes: "", cash: {}, methods: {}, envelopes: {}, coins: {} });

function toForm(c: FinanceCount): FormState {
  return {
    counted_by: c.counted_by ?? "",
    notes: c.notes ?? "",
    cash: Object.fromEntries(c.cash.map((l) => [`${l.fund_id}:${l.value_cents}`, String(l.quantity)])),
    methods: Object.fromEntries(c.methods.map((l) => [`${l.fund_id}:${l.method_id}`, { qty: l.quantity ? String(l.quantity) : "", amount: formatMoney(l.amount_cents) }])),
    envelopes: Object.fromEntries(c.envelopes.map((l) => [String(l.fund_id), String(l.quantity)])),
    coins: Object.fromEntries((c.coins ?? []).map((l) => [String(l.fund_id), formatMoney(l.amount_cents)])),
  };
}

const int = (s: string | undefined) => (s && /^\d+$/.test(s.trim()) ? Number(s.trim()) : 0);
const validInt = (s: string | undefined) => !s || /^\d*$/.test(s.trim());

/** Converte o formulário nas linhas da contagem (somente o que foi preenchido). */
function toInput(form: FormState, opts: FinanceOptions, kinds: Map<number, "cedula" | "moeda">): CountInput {
  return {
    counted_by: form.counted_by || null,
    notes: form.notes || null,
    cash: Object.entries(form.cash)
      .map(([k, v]) => {
        const [fund, value] = k.split(":").map(Number);
        return { fund_id: fund, value_cents: value, kind: kinds.get(value) ?? "cedula", quantity: int(v) };
      })
      .filter((l) => l.quantity > 0),
    methods: Object.entries(form.methods)
      .map(([k, v]) => {
        const [fund, method] = k.split(":").map(Number);
        return { fund_id: fund, method_id: method, quantity: int(v.qty), amount_cents: parseMoney(v.amount) ?? 0 };
      })
      .filter((l) => l.quantity > 0 || l.amount_cents > 0),
    envelopes: Object.entries(form.envelopes)
      .map(([k, v]) => ({ fund_id: Number(k), quantity: int(v) }))
      .filter((l) => l.quantity > 0 && opts.funds.some((f) => f.id === l.fund_id)),
    coins: Object.entries(form.coins)
      .map(([k, v]) => ({ fund_id: Number(k), amount_cents: parseMoney(v) ?? 0 }))
      .filter((l) => l.amount_cents > 0 && opts.funds.some((f) => f.id === l.fund_id)),
  };
}

export function CountFormPage() {
  const { recordId } = useParams();
  const navigate = useNavigate();
  const { me, access } = useAuth();
  const { toast, confirm } = useFeedback();
  const options = useFinanceOptions();
  const [service, setService] = useState<LinkedService | null>(null);
  const [count, setCount] = useState<FinanceCount | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setLoading(true);
    api.get<{ service: LinkedService; count: FinanceCount | null }>(`/finance/records/${recordId}`)
      .then((r) => {
        setService(r.service);
        setCount(r.count);
        setForm(r.count ? toForm(r.count) : emptyForm(me?.name ?? ""));
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [recordId, me?.name]);

  const opts = options.data;
  const ownRecent = !!count && count.created_by === me?.id && Date.now() - Date.parse(count.created_at.replace(" ", "T") + "Z") < 24 * 3_600_000;
  const canSave = service ? (count ? access.can("finance.edit", service.campus_id) || (ownRecent && access.can("finance.create", service.campus_id)) : access.can("finance.create", service.campus_id)) : false;

  // fundos/cédulas/formas ativos + os que já têm valor nesta contagem
  const view = useMemo(() => {
    if (!opts) return null;
    const used = { funds: new Set<number>(), methods: new Set<number>(), denoms: new Map<number, "cedula" | "moeda">() };
    for (const l of count?.cash ?? []) { used.funds.add(l.fund_id); used.denoms.set(l.value_cents, l.kind); }
    for (const l of count?.methods ?? []) { used.funds.add(l.fund_id); used.methods.add(l.method_id); }
    for (const l of count?.envelopes ?? []) used.funds.add(l.fund_id);
    for (const l of count?.coins ?? []) used.funds.add(l.fund_id);
    const denoms = new Map<number, "cedula" | "moeda">(used.denoms);
    for (const d of opts.denominations) if (d.active) denoms.set(d.value_cents, d.kind);
    return {
      funds: opts.funds.filter((f) => f.active || used.funds.has(f.id)).sort((a, b) => a.sort_order - b.sort_order),
      methods: opts.methods.filter((m) => m.active || used.methods.has(m.id)).sort((a, b) => a.sort_order - b.sort_order),
      denoms: [...denoms.entries()].sort((a, b) => a[0] - b[0]),
      kinds: denoms,
    };
  }, [opts, count]);

  const input = useMemo(() => (opts && view ? toInput(form, opts, view.kinds) : null), [form, opts, view]);
  const totals = useMemo(() => (input ? countTotals(input) : null), [input]);
  const report = useMemo(() => (service && input && opts ? buildReportText(service, input, opts) : ""), [service, input, opts]);
  const invalid =
    Object.values(form.cash).some((v) => !validInt(v)) ||
    Object.values(form.envelopes).some((v) => !validInt(v)) ||
    Object.values(form.coins).some((v) => parseMoney(v) === null) ||
    Object.values(form.methods).some((v) => !validInt(v.qty) || parseMoney(v.amount) === null);

  const setCash = (k: string, v: string) => setForm((f) => ({ ...f, cash: { ...f.cash, [k]: v } }));
  const setMethod = (k: string, patch: Partial<{ qty: string; amount: string }>) =>
    setForm((f) => ({ ...f, methods: { ...f.methods, [k]: { ...(f.methods[k] ?? { qty: "", amount: "" }), ...patch } } }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!input || invalid) {
      setError("Há valores inválidos. Use apenas números nas quantidades e valores como 668,00.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await api.put<{ service: LinkedService; count: FinanceCount; notified?: number }>(`/finance/records/${recordId}`, {
        counted_by: input.counted_by, notes: input.notes,
        cash: input.cash.map(({ fund_id, value_cents, quantity }) => ({ fund_id, value_cents, quantity })),
        methods: input.methods, envelopes: input.envelopes, coins: input.coins,
      });
      setCount(r.count);
      setForm(toForm(r.count));
      const mail = r.notified ? ` Relatório enviado por e-mail para ${r.notified} pessoa(s)${count ? " (marcado como corrigido)" : ""}.` : "";
      toast((count ? "Contagem atualizada." : "Contagem lançada.") + mail);
      document.getElementById("relatorio")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar.");
      document.querySelector("main")?.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!service || !(await confirm({ title: "Excluir contagem", message: `Excluir a contagem de dízimos e ofertas de ${formatDateBR(service.service_date)} às ${service.start_time}? O registro de público do culto continua.`, confirmLabel: "Excluir", danger: true }))) return;
    try {
      await api.del(`/finance/records/${recordId}`);
      toast("Contagem excluída.");
      navigate("/financeiro/contagens");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Erro ao excluir.", "error");
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(report);
    } catch {
      const ta = Object.assign(document.createElement("textarea"), { value: report });
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (loading || options.loading) return <Spinner />;
  if (!service || !opts || !view || !totals) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <ErrorBox message={error ?? options.error ?? "Não foi possível carregar o culto."} />
        <Link to="/financeiro/lancar"><Button variant="secondary" icon={<ArrowLeft className="size-4" />}>Escolher outro culto</Button></Link>
      </div>
    );
  }
  const ro = !canSave;
  const methodTotal = (fundId: number) => totals.by_fund[fundId]?.methods_cents ?? 0;

  return (
    <form onSubmit={submit} className="mx-auto max-w-3xl">
      <PageHeader
        title={count ? "Contagem de dízimos e ofertas" : "Lançar dízimos e ofertas"}
        description={`${WEEKDAYS[weekdayOf(service.service_date)]}, ${formatDateBR(service.service_date)} · ${service.start_time}`}
        actions={<Button variant="ghost" icon={<ArrowLeft className="size-4" />} onClick={() => navigate(-1)}>Voltar</Button>}
      />
      {error && <div className="mb-4"><ErrorBox message={error} /></div>}

      <div className="space-y-6">
        {/* Culto vinculado */}
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Culto vinculado</p>
              <p className="mt-1 flex flex-wrap items-center gap-2 font-semibold text-slate-900">
                <Badge color={service.service_type_color}>{service.service_type_name}</Badge>
                {formatDateBR(service.service_date)} · {service.start_time}
                {service.event_name && <span className="text-sm font-normal text-slate-500">{service.event_name}</span>}
              </p>
            </div>
            <div className="flex items-center gap-4">
              <div className="text-right">
                <p className="flex items-center justify-end gap-1 text-xs text-slate-500"><Users className="size-3.5" /> Público total</p>
                <p className="text-lg font-semibold tabular-nums">{fmtNumber(service.attendance_total)}</p>
              </div>
              {access.can("attendance.view", service.campus_id) && (
                <Link to={`/cultos/registros/${service.record_id}`} className="text-sm font-medium text-brand-700 hover:underline">Ver registro</Link>
              )}
            </div>
          </div>
          {count && (
            <p className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-500">
              Lançado por {count.created_by_name ?? "—"} em {formatDateBR(count.created_at.slice(0, 10))}
              {count.updated_at !== count.created_at && <> · atualizado em {formatDateBR(count.updated_at.slice(0, 10))}</>}
              {ro && <> · <b>somente leitura</b></>}
            </p>
          )}
        </Card>

        {view.funds.map((fund) => {
          const ft = totals.by_fund[fund.id];
          return (
            <Card key={fund.id} padded={false}
              title={<span className="flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ backgroundColor: fund.color }} />{fund.name}</span>}
              actions={<span className="text-sm font-semibold tabular-nums text-slate-900">{formatBRL(ft?.total_cents ?? 0)}</span>}
            >
              {/* Dinheiro */}
              <div className="px-5 pt-4">
                <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500"><Banknote className="size-4" /> Dinheiro</p>
                <div className="divide-y divide-slate-100 rounded-lg ring-1 ring-slate-200">
                  <div className="grid grid-cols-[1fr_6.5rem_1fr] gap-3 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-500">
                    <span>Valor</span><span className="text-right">Quantidade</span><span className="text-right">Subtotal</span>
                  </div>
                  {view.denoms.map(([value, kind]) => {
                    const k = `${fund.id}:${value}`;
                    const q = form.cash[k] ?? "";
                    return (
                      <div key={value} className="grid grid-cols-[1fr_6.5rem_1fr] items-center gap-3 px-3 py-1.5">
                        <span className="text-sm font-medium tabular-nums text-slate-800">
                          {formatBRL(value)} <span className="text-xs font-normal text-slate-400">{kind === "moeda" ? "moeda" : "cédula"}</span>
                        </span>
                        <QtyInput aria-label={`Quantidade de ${kind === "moeda" ? "moedas" : "cédulas"} de ${formatBRL(value)} (${fund.name})`}
                          value={q} disabled={ro} onChange={(e) => setCash(k, e.target.value.replace(/\D/g, ""))} />
                        <span className={cx("text-right text-sm tabular-nums", int(q) ? "text-slate-900" : "text-slate-300")}>{formatMoney(value * int(q))}</span>
                      </div>
                    );
                  })}
                  <div className="grid grid-cols-[1fr_10rem] items-center gap-3 px-3 py-2 sm:grid-cols-[1fr_12rem]">
                    <label htmlFor={`coins-${fund.id}`} className="text-sm font-medium text-slate-800">
                      Valor total em moedas
                      <span className="block text-xs font-normal text-slate-400">some todas as moedas e digite o valor</span>
                    </label>
                    <MoneyInput id={`coins-${fund.id}`} value={form.coins[fund.id] ?? ""} disabled={ro}
                      invalid={parseMoney(form.coins[fund.id] ?? "") === null}
                      onChange={(e) => setForm((f) => ({ ...f, coins: { ...f.coins, [fund.id]: e.target.value } }))}
                      onBlur={() => {
                        const v = form.coins[fund.id] ?? "";
                        const c = parseMoney(v);
                        if (c !== null && v) setForm((f) => ({ ...f, coins: { ...f.coins, [fund.id]: formatMoney(c) } }));
                      }} />
                  </div>
                  <div className="flex justify-between bg-slate-50 px-3 py-2 text-sm font-semibold">
                    <span>Total em dinheiro</span><span className="tabular-nums">{formatBRL(ft?.cash_cents ?? 0)}</span>
                  </div>
                </div>
              </div>

              {/* Cartão, PIX... */}
              {view.methods.length > 0 && (
                <div className="px-5 pt-5">
                  <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500"><CreditCard className="size-4" /> {view.methods.map((m) => m.name).join(" · ")}</p>
                  <div className="space-y-3">
                    {view.methods.map((m) => {
                      const k = `${fund.id}:${m.id}`;
                      const v = form.methods[k] ?? { qty: "", amount: "" };
                      return (
                        <div key={m.id} className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_8rem_12rem] sm:items-end">
                          <p className="col-span-2 text-sm font-medium text-slate-800 sm:col-span-1 sm:pb-2">{m.name}</p>
                          <Field label="Comprovantes">
                            <QtyInput aria-label={`Comprovantes ${m.name} (${fund.name})`} value={v.qty} disabled={ro} onChange={(e) => setMethod(k, { qty: e.target.value.replace(/\D/g, "") })} />
                          </Field>
                          <Field label={`Total ${m.name.toLowerCase()}`} error={parseMoney(v.amount) === null ? "Valor inválido" : undefined}>
                            <MoneyInput aria-label={`Total ${m.name} (${fund.name})`} value={v.amount} disabled={ro} invalid={parseMoney(v.amount) === null}
                              onChange={(e) => setMethod(k, { amount: e.target.value })}
                              onBlur={() => { const c = parseMoney(v.amount); if (c !== null && v.amount) setMethod(k, { amount: formatMoney(c) }); }} />
                          </Field>
                        </div>
                      );
                    })}
                  </div>
                  {view.methods.length > 1 && (
                    <p className="mt-2 text-right text-sm font-semibold tabular-nums">Total {view.methods.map((m) => m.name.toLowerCase()).join(" + ")}: {formatBRL(methodTotal(fund.id))}</p>
                  )}
                </div>
              )}

              {/* Envelopes */}
              <div className="flex items-center justify-between gap-4 px-5 py-4">
                <label htmlFor={`env-${fund.id}`} className="flex items-center gap-1.5 text-sm font-medium text-slate-800"><Mail className="size-4 text-slate-500" /> Envelopes recebidos</label>
                <div className="w-28 shrink-0">
                  <QtyInput id={`env-${fund.id}`} value={form.envelopes[fund.id] ?? ""} disabled={ro}
                    onChange={(e) => setForm((f) => ({ ...f, envelopes: { ...f.envelopes, [fund.id]: e.target.value.replace(/\D/g, "") } }))} />
                </div>
              </div>
            </Card>
          );
        })}

        <Card title="Conferência">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Contado / conferido por" hint="Nomes de quem fez a contagem">
              <Input value={form.counted_by} disabled={ro} maxLength={200} onChange={(e) => setForm({ ...form, counted_by: e.target.value })} />
            </Field>
            <Field label="Observações">
              <Textarea rows={2} value={form.notes} disabled={ro} maxLength={1000} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </Field>
          </div>
        </Card>

        {/* Resumo + relatório */}
        <Card title="Resumo" padded={false}>
          <dl className="grid grid-cols-2 divide-x divide-y divide-slate-100 sm:grid-cols-4 sm:divide-y-0">
            {[
              ["Dinheiro", formatBRL(totals.cash_cents)],
              [view.methods.map((m) => m.name).join(" + ") || "Outros", formatBRL(totals.methods_cents)],
              ["Total", formatBRL(totals.total_cents)],
              ["Por pessoa", service.attendance_total ? formatBRL(Math.round(totals.total_cents / service.attendance_total)) : "—"],
            ].map(([k, v], i) => (
              <div key={k} className={cx("px-5 py-4", i === 2 && "bg-brand-50")}>
                <dt className="text-xs font-medium text-slate-500">{k}</dt>
                <dd className={cx("mt-1 text-lg font-semibold tabular-nums", i === 2 && "text-brand-800")}>{v}</dd>
              </div>
            ))}
          </dl>
          <p className="border-t border-slate-100 px-5 py-2 text-xs text-slate-500">
            {fmtNumber(totals.envelopes)} envelope(s) · valor por pessoa = total ÷ público total do culto ({fmtNumber(service.attendance_total)})
          </p>
        </Card>

        <Card title={<span id="relatorio">Relatório para WhatsApp</span>}
          actions={
            <div className="flex gap-2">
              <a href={`https://wa.me/?text=${encodeURIComponent(report)}`} target="_blank" rel="noreferrer">
                <Button variant="secondary" icon={<MessageCircle className="size-4" />}>WhatsApp</Button>
              </a>
              <Button variant="secondary" onClick={copy} icon={copied ? <Check className="size-4 text-green-600" /> : <ClipboardCopy className="size-4" />}>
                {copied ? "Copiado" : "Copiar"}
              </Button>
            </div>
          }
        >
          <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-4 font-mono text-xs leading-relaxed text-slate-800 ring-1 ring-slate-200">{report}</pre>
          {!count && <p className="mt-2 text-xs text-slate-500">Prévia: o relatório é atualizado conforme você preenche. Salve antes de enviar.</p>}
        </Card>
      </div>

      {/* Barra de salvar */}
      {!ro && (
        <div className="sticky bottom-0 -mx-4 mt-6 flex items-center gap-2 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:mx-0 sm:gap-3 sm:rounded-xl sm:border sm:shadow-sm">
          <div className="mr-auto min-w-0">
            <p className="text-xs text-slate-500">Total da contagem</p>
            <p className="truncate text-xl font-semibold tabular-nums">{formatBRL(totals.total_cents)}</p>
          </div>
          {count && access.can("finance.delete", service.campus_id) && (
            <Button variant="ghost" className="text-red-600" icon={<Trash2 className="size-4" />} onClick={remove} aria-label="Excluir contagem">
              <span className="hidden sm:inline">Excluir</span>
            </Button>
          )}
          <Button type="submit" loading={busy} icon={<Save className="size-4" />}>{count ? "Salvar" : "Salvar contagem"}</Button>
        </div>
      )}
    </form>
  );
}
