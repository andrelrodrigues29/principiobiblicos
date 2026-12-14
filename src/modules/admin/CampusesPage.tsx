import { useState } from "react";
import { Building2, Pencil, Plus } from "lucide-react";
import { api } from "@/core/api";
import { useAuth } from "@/core/auth";
import { useAsync } from "@/core/hooks";
import { Badge, Button, Card, ErrorBox, Field, Input, Modal, PageHeader, Spinner, Table, Td, Th, Toggle, fmtNumber, useFeedback } from "@/core/ui";

interface CampusRow { id: number; name: string; city: string | null; timezone: string; active: boolean; record_count: number }

export function CampusesPage() {
  const { refresh } = useAuth();
  const { toast } = useFeedback();
  const list = useAsync(() => api.get<CampusRow[]>("/admin/campuses"), []);
  const [edit, setEdit] = useState<Partial<CampusRow> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!edit) return;
    setBusy(true);
    setError(null);
    const body = { name: edit.name ?? "", city: edit.city || null, timezone: edit.timezone || "America/Sao_Paulo", active: edit.active ?? true };
    try {
      if (edit.id) await api.put(`/admin/campuses/${edit.id}`, body);
      else await api.post("/admin/campuses", body);
      toast(edit.id ? "Sede atualizada." : "Sede criada com os cultos padrão. Ajuste-os em Configurações.");
      setEdit(null);
      list.reload();
      void refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao salvar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Sedes" description="Igrejas, congregações ou campus atendidos pelo sistema"
        actions={<Button icon={<Plus className="size-4" />} onClick={() => { setError(null); setEdit({ active: true, timezone: "America/Sao_Paulo" }); }}>Nova sede</Button>} />
      {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
      <Card padded={false}>
        {list.loading && !list.data ? <Spinner /> : (
          <Table>
            <thead><tr><Th>Sede</Th><Th>Cidade</Th><Th className="text-right">Cultos registrados</Th><Th>Situação</Th><Th /></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {list.data?.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <Td><span className="flex items-center gap-2 font-medium"><Building2 className="size-4 text-slate-400" />{c.name}</span></Td>
                  <Td>{c.city ?? "—"}</Td>
                  <Td className="text-right tabular-nums">{fmtNumber(c.record_count)}</Td>
                  <Td>{c.active ? <Badge tone="green">Ativa</Badge> : <Badge>Inativa</Badge>}</Td>
                  <Td className="text-right"><Button variant="ghost" aria-label={`Editar ${c.name}`} onClick={() => { setError(null); setEdit(c); }}><Pencil className="size-4" /></Button></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <Modal open={!!edit} title={edit?.id ? "Editar sede" : "Nova sede"} onClose={() => setEdit(null)}
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancelar</Button><Button loading={busy} onClick={save}>Salvar</Button></>}>
        {edit && (
          <div className="space-y-4">
            {error && <ErrorBox message={error} />}
            <Field label="Nome" required><Input value={edit.name ?? ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} autoFocus /></Field>
            <Field label="Cidade"><Input value={edit.city ?? ""} onChange={(e) => setEdit({ ...edit, city: e.target.value })} /></Field>
            <Field label="Fuso horário" hint="Padrão: America/Sao_Paulo (Brasília)"><Input value={edit.timezone ?? ""} onChange={(e) => setEdit({ ...edit, timezone: e.target.value })} /></Field>
            <Toggle checked={edit.active ?? true} onChange={(v) => setEdit({ ...edit, active: v })} label="Ativa" description="Sedes inativas somem do seletor, mas os dados são preservados." />
          </div>
        )}
      </Modal>
    </>
  );
}
