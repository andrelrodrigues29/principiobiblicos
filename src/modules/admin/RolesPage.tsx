import { useState } from "react";
import { Lock, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { api } from "@/core/api";
import { useAuth } from "@/core/auth";
import { useAsync } from "@/core/hooks";
import { Badge, Button, Card, ErrorBox, Field, Input, Modal, PageHeader, Spinner, useFeedback } from "@/core/ui";
import { PERMISSION_CATALOG } from "@shared/permissions";
import type { Role } from "@shared/types";

export function RolesPage() {
  const { access } = useAuth();
  const canEdit = access.can("admin.roles");
  const { toast, confirm } = useFeedback();
  const roles = useAsync(() => api.get<Role[]>("/admin/roles"), []);
  const [edit, setEdit] = useState<Partial<Role> & { permissions: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!edit) return;
    setBusy(true);
    setError(null);
    const body = { name: edit.name ?? "", description: edit.description || null, permissions: edit.permissions };
    try {
      if (edit.id) await api.put(`/admin/roles/${edit.id}`, body);
      else await api.post("/admin/roles", body);
      toast("Perfil salvo.");
      setEdit(null);
      roles.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao salvar.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(r: Role) {
    if (!(await confirm({ title: "Excluir perfil", message: `Excluir o perfil "${r.name}"?`, confirmLabel: "Excluir", danger: true }))) return;
    try {
      await api.del(`/admin/roles/${r.id}`);
      toast("Perfil excluído.");
      roles.reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Erro.", "error");
    }
  }

  const toggle = (perm: string) =>
    setEdit((e) => e && { ...e, permissions: e.permissions.includes(perm) ? e.permissions.filter((p) => p !== perm) : [...e.permissions, perm] });

  return (
    <>
      <PageHeader title="Perfis e permissões" description="Defina o que cada perfil pode fazer. Atribua os perfis aos usuários por sede."
        actions={canEdit && <Button icon={<Plus className="size-4" />} onClick={() => { setError(null); setEdit({ permissions: [] }); }}>Novo perfil</Button>} />
      {roles.error && <ErrorBox message={roles.error} onRetry={roles.reload} />}
      {roles.loading && !roles.data ? <Spinner /> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {roles.data?.map((r) => (
            <Card key={r.id}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="flex items-center gap-2 font-semibold">
                    {r.is_system ? <Lock className="size-4 text-slate-400" /> : <ShieldCheck className="size-4 text-brand-600" />}
                    {r.name}
                  </p>
                  <p className="mt-1 text-sm text-slate-500">{r.description}</p>
                </div>
                {canEdit && (
                  <div className="flex shrink-0">
                    <Button variant="ghost" aria-label={`Editar ${r.name}`} onClick={() => { setError(null); setEdit({ ...r }); }}><Pencil className="size-4" /></Button>
                    {!r.is_system && <Button variant="ghost" className="text-red-600" aria-label={`Excluir ${r.name}`} onClick={() => remove(r)}><Trash2 className="size-4" /></Button>}
                  </div>
                )}
              </div>
              <div className="mt-3 flex flex-wrap gap-1">
                <Badge tone="blue">{r.user_count} usuário(s)</Badge>
                <Badge>{r.permissions.length} permissão(ões)</Badge>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={!!edit} size="lg" title={edit?.id ? `Perfil: ${edit.name}` : "Novo perfil"} onClose={() => setEdit(null)}
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancelar</Button><Button loading={busy} onClick={save}>Salvar</Button></>}>
        {edit && (
          <div className="space-y-4">
            {error && <ErrorBox message={error} />}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nome" required><Input value={edit.name ?? ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
              <Field label="Descrição"><Input value={edit.description ?? ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></Field>
            </div>
            {edit.is_system && <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">Este é o perfil de sistema e sempre possui todas as permissões.</p>}
            {PERMISSION_CATALOG.map((mod) => (
              <fieldset key={mod.module} className="rounded-lg ring-1 ring-slate-200">
                <legend className="ml-3 px-1 text-sm font-semibold text-slate-800">{mod.label}</legend>
                <div className="grid gap-1 p-3 sm:grid-cols-2">
                  {mod.permissions.map((p) => (
                    <label key={p.key} className="flex items-start gap-2 rounded p-1.5 text-sm hover:bg-slate-50">
                      <input type="checkbox" className="mt-0.5 size-4 accent-brand-600" disabled={edit.is_system}
                        checked={edit.is_system || edit.permissions.includes(p.key)} onChange={() => toggle(p.key)} />
                      <span>{p.label}{p.global && <span className="block text-xs text-slate-500">vale só se atribuído para todas as sedes</span>}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
          </div>
        )}
      </Modal>
    </>
  );
}
