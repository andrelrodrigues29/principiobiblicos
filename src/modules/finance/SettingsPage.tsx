import { useState } from "react";
import { Banknote, CreditCard, Pencil, Plus, Trash2, Wallet } from "lucide-react";
import { api } from "@/core/api";
import { useAuth } from "@/core/auth";
import { useSaver } from "@/core/useSaver";
import { Badge, Button, Card, ErrorBox, Field, Input, Modal, PageHeader, Select, Spinner, Table, Td, Th, Toggle, cx } from "@/core/ui";
import { formatBRL, formatMoney, parseMoney, type Denomination, type FinanceOptions, type Fund, type PaymentMethod } from "@shared/finance";
import { PALETTE } from "../attendance/shared";
import { MoneyInput, useFinanceOptions } from "./shared";

type Tab = "fundos" | "cedulas" | "formas";

export function FinanceSettingsPage() {
  const { access } = useAuth();
  const editable = access.campusesWith("finance.settings") === "all";
  const [tab, setTab] = useState<Tab>("fundos");
  const opts = useFinanceOptions();
  const tabs: { id: Tab; label: string; icon: typeof Wallet }[] = [
    { id: "fundos", label: "Fundos", icon: Wallet },
    { id: "cedulas", label: "Cédulas e moedas", icon: Banknote },
    { id: "formas", label: "Cartão, PIX...", icon: CreditCard },
  ];
  return (
    <>
      <PageHeader title="Configurações do financeiro" description="Valem para todas as sedes. Itens desativados somem do formulário, mas o histórico é preservado." />
      <div className="mb-5 flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={cx("flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition",
              tab === t.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900")}>
            <t.icon className="size-4" /> {t.label}
          </button>
        ))}
      </div>
      {opts.error && <ErrorBox message={opts.error} onRetry={opts.reload} />}
      {opts.loading && !opts.data && <Spinner />}
      {opts.data && (
        <>
          {tab === "fundos" && <FundsTab data={opts.data} editable={editable} reload={opts.reload} />}
          {tab === "cedulas" && <DenominationsTab data={opts.data} editable={editable} reload={opts.reload} />}
          {tab === "formas" && <MethodsTab data={opts.data} editable={editable} reload={opts.reload} />}
          {!editable && <p className="mt-3 text-xs text-slate-500">Somente quem tem “Configurar financeiro” em todas as sedes pode alterar.</p>}
        </>
      )}
    </>
  );
}

const Status = ({ active }: { active: boolean }) => (active ? <Badge tone="green">Ativo</Badge> : <Badge>Inativo</Badge>);

function RowActions({ label, onEdit, onDelete }: { label: string; onEdit: () => void; onDelete: () => void }) {
  return (
    <div className="flex justify-end gap-1">
      <Button variant="ghost" aria-label={`Editar ${label}`} onClick={onEdit}><Pencil className="size-4" /></Button>
      <Button variant="ghost" className="text-red-600" aria-label={`Excluir ${label}`} onClick={onDelete}><Trash2 className="size-4" /></Button>
    </div>
  );
}

/* ---------------- Fundos ---------------- */

function FundsTab({ data, editable, reload }: { data: FinanceOptions; editable: boolean; reload: () => void }) {
  const s = useSaver(reload);
  const [edit, setEdit] = useState<Partial<Fund> | null>(null);
  const sorted = [...data.funds].sort((a, b) => a.sort_order - b.sort_order);
  const body = (f: Partial<Fund>) => ({ name: f.name ?? "", color: f.color ?? PALETTE[0], sort_order: Number(f.sort_order ?? 0), active: f.active ?? true });
  async function save() {
    if (!edit) return;
    if (await s.run(() => (edit.id ? api.put(`/finance/funds/${edit.id}`, body(edit)) : api.post("/finance/funds", body(edit))), edit.id ? "Fundo atualizado." : "Fundo criado.")) setEdit(null);
  }
  const nextColor = PALETTE.find((c) => !data.funds.some((f) => f.color.toLowerCase() === c)) ?? PALETTE[0];
  return (
    <Card title="Fundos de arrecadação" padded={false}
      actions={editable && <Button icon={<Plus className="size-4" />} onClick={() => { s.setError(null); setEdit({ active: true, color: nextColor, sort_order: (sorted.at(-1)?.sort_order ?? 0) + 10 }); }}>Novo fundo</Button>}>
      <p className="border-b border-slate-100 px-5 py-3 text-sm text-slate-600">
        Cada fundo tem sua própria contagem de cédulas, cartão e envelopes no culto. Ex.: Ofertas, Dízimos, Missões, Construção.
      </p>
      <Table>
        <thead><tr><Th>Fundo</Th><Th>Ordem</Th><Th>Situação</Th><Th /></tr></thead>
        <tbody className="divide-y divide-slate-100">
          {sorted.map((f) => (
            <tr key={f.id} className={cx(!f.active && "text-slate-400")}>
              <Td><Badge color={f.color}>{f.name}</Badge></Td>
              <Td className="tabular-nums">{f.sort_order}</Td>
              <Td><Status active={f.active} /></Td>
              <Td>{editable && <RowActions label={f.name} onEdit={() => { s.setError(null); setEdit(f); }}
                onDelete={() => s.remove("Excluir fundo", `Excluir "${f.name}"? Só é possível se ainda não houver valores lançados nele.`, () => api.del(`/finance/funds/${f.id}`))} />}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
      <Modal open={!!edit} title={edit?.id ? "Editar fundo" : "Novo fundo"} onClose={() => setEdit(null)}
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancelar</Button><Button loading={s.busy} onClick={save}>Salvar</Button></>}>
        {edit && (
          <div className="space-y-4">
            {s.error && <ErrorBox message={s.error} />}
            <Field label="Nome" required hint="Aparece no relatório: “TOTAL OFERTAS”"><Input value={edit.name ?? ""} autoFocus maxLength={60} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="Cor">
              <div className="flex flex-wrap gap-2">
                {PALETTE.map((c) => (
                  <button key={c} type="button" aria-label={`Cor ${c}`} onClick={() => setEdit({ ...edit, color: c })}
                    className={cx("size-8 rounded-full ring-2 ring-offset-2", edit.color === c ? "ring-slate-900" : "ring-transparent")} style={{ backgroundColor: c }} />
                ))}
              </div>
            </Field>
            <Field label="Ordem"><Input type="number" value={edit.sort_order ?? 0} onChange={(e) => setEdit({ ...edit, sort_order: Number(e.target.value) })} className="w-32" /></Field>
            <Toggle checked={edit.active ?? true} onChange={(v) => setEdit({ ...edit, active: v })} label="Ativo" description="Fundos inativos deixam de aparecer no lançamento." />
          </div>
        )}
      </Modal>
    </Card>
  );
}

/* ---------------- Cédulas e moedas ---------------- */

function DenominationsTab({ data, editable, reload }: { data: FinanceOptions; editable: boolean; reload: () => void }) {
  const s = useSaver(reload);
  const [edit, setEdit] = useState<(Partial<Denomination> & { valueText?: string }) | null>(null);
  async function save() {
    if (!edit) return;
    const value = edit.id ? edit.value_cents : parseMoney(edit.valueText ?? "");
    if (!value) { s.setError("Informe um valor válido, ex.: 0,50 ou 200,00."); return; }
    const body = { value_cents: value, kind: edit.kind ?? "cedula", active: edit.active ?? true };
    if (await s.run(() => (edit.id ? api.put(`/finance/denominations/${edit.id}`, body) : api.post("/finance/denominations", body)), "Salvo.")) setEdit(null);
  }
  return (
    <Card title="Cédulas e moedas contadas" padded={false}
      actions={editable && <Button icon={<Plus className="size-4" />} onClick={() => { s.setError(null); setEdit({ kind: "moeda", active: true, valueText: "" }); }}>Adicionar</Button>}>
      <p className="border-b border-slate-100 px-5 py-3 text-sm text-slate-600">
        Cada item vira uma linha “quantidade” no lançamento. Para contar moedas, adicione os valores (ex.: 0,25 · 0,50 · 1,00).
      </p>
      <Table>
        <thead><tr><Th>Valor</Th><Th>Tipo</Th><Th>Situação</Th><Th /></tr></thead>
        <tbody className="divide-y divide-slate-100">
          {data.denominations.map((d) => (
            <tr key={d.id} className={cx(!d.active && "text-slate-400")}>
              <Td className="font-medium tabular-nums">{formatBRL(d.value_cents)}</Td>
              <Td>{d.kind === "moeda" ? "Moeda" : "Cédula"}</Td>
              <Td><Status active={d.active} /></Td>
              <Td>{editable && <RowActions label={formatBRL(d.value_cents)} onEdit={() => { s.setError(null); setEdit(d); }}
                onDelete={() => s.remove("Excluir", `Excluir ${formatBRL(d.value_cents)}? As contagens já lançadas não mudam.`, () => api.del(`/finance/denominations/${d.id}`))} />}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
      <Modal open={!!edit} title={edit?.id ? `Editar ${formatBRL(edit.value_cents ?? 0)}` : "Nova cédula ou moeda"} onClose={() => setEdit(null)}
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancelar</Button><Button loading={s.busy} onClick={save}>Salvar</Button></>}>
        {edit && (
          <div className="space-y-4">
            {s.error && <ErrorBox message={s.error} />}
            {!edit.id && (
              <Field label="Valor" required>
                <MoneyInput value={edit.valueText ?? ""} autoFocus onChange={(e) => setEdit({ ...edit, valueText: e.target.value })}
                  onBlur={() => { const c = parseMoney(edit.valueText ?? ""); if (c) setEdit({ ...edit, valueText: formatMoney(c) }); }} />
              </Field>
            )}
            <Field label="Tipo">
              <Select value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value as Denomination["kind"] })}>
                <option value="cedula">Cédula</option>
                <option value="moeda">Moeda</option>
              </Select>
            </Field>
            <Toggle checked={edit.active ?? true} onChange={(v) => setEdit({ ...edit, active: v })} label="Ativo" />
          </div>
        )}
      </Modal>
    </Card>
  );
}

/* ---------------- Formas de pagamento ---------------- */

function MethodsTab({ data, editable, reload }: { data: FinanceOptions; editable: boolean; reload: () => void }) {
  const s = useSaver(reload);
  const [edit, setEdit] = useState<Partial<PaymentMethod> | null>(null);
  const sorted = [...data.methods].sort((a, b) => a.sort_order - b.sort_order);
  const body = (m: Partial<PaymentMethod>) => ({ name: m.name ?? "", sort_order: Number(m.sort_order ?? 0), active: m.active ?? true });
  async function save() {
    if (!edit) return;
    if (await s.run(() => (edit.id ? api.put(`/finance/methods/${edit.id}`, body(edit)) : api.post("/finance/methods", body(edit))), "Salvo.")) setEdit(null);
  }
  return (
    <Card title="Outras formas de recebimento" padded={false}
      actions={editable && <Button icon={<Plus className="size-4" />} onClick={() => { s.setError(null); setEdit({ active: true, sort_order: (sorted.at(-1)?.sort_order ?? 0) + 10 }); }}>Nova forma</Button>}>
      <p className="border-b border-slate-100 px-5 py-3 text-sm text-slate-600">
        Além do dinheiro, cada forma ativa pede a <b>quantidade de comprovantes</b> e o <b>valor total</b>. Ative o PIX se a igreja recebe por QR code no culto.
      </p>
      <Table>
        <thead><tr><Th>Forma</Th><Th>Ordem</Th><Th>Situação</Th><Th /></tr></thead>
        <tbody className="divide-y divide-slate-100">
          {sorted.map((m) => (
            <tr key={m.id} className={cx(!m.active && "text-slate-400")}>
              <Td className="font-medium">{m.name}</Td>
              <Td className="tabular-nums">{m.sort_order}</Td>
              <Td><Status active={m.active} /></Td>
              <Td>{editable && <RowActions label={m.name} onEdit={() => { s.setError(null); setEdit(m); }}
                onDelete={() => s.remove("Excluir", `Excluir "${m.name}"? Só é possível se ainda não houver valores lançados.`, () => api.del(`/finance/methods/${m.id}`))} />}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
      <Modal open={!!edit} title={edit?.id ? "Editar forma de recebimento" : "Nova forma de recebimento"} onClose={() => setEdit(null)}
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancelar</Button><Button loading={s.busy} onClick={save}>Salvar</Button></>}>
        {edit && (
          <div className="space-y-4">
            {s.error && <ErrorBox message={s.error} />}
            <Field label="Nome" required hint="Ex.: Cartão, PIX, Transferência"><Input value={edit.name ?? ""} autoFocus maxLength={40} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="Ordem"><Input type="number" value={edit.sort_order ?? 0} onChange={(e) => setEdit({ ...edit, sort_order: Number(e.target.value) })} className="w-32" /></Field>
            <Toggle checked={edit.active ?? true} onChange={(v) => setEdit({ ...edit, active: v })} label="Ativa" />
          </div>
        )}
      </Modal>
    </Card>
  );
}
