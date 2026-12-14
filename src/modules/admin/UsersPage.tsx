import { useState } from "react";
import { KeyRound, Pencil, Plus, Trash2, UserPlus } from "lucide-react";
import { api } from "@/core/api";
import { useAuth } from "@/core/auth";
import { useAsync } from "@/core/hooks";
import { Badge, Button, Card, ErrorBox, Field, Input, Modal, PageHeader, Select, Spinner, Table, Td, Th, Toggle, useFeedback } from "@/core/ui";
import type { Role, UserRow } from "@shared/types";

interface CampusLite { id: number; name: string }
interface Draft {
  id?: number;
  name: string;
  email: string;
  password: string;
  active: boolean;
  is_superadmin: boolean;
  roles: { role_id: number; campus_id: number | null }[];
}

export function UsersPage() {
  const { me } = useAuth();
  const { toast } = useFeedback();
  const users = useAsync(() => api.get<UserRow[]>("/admin/users"), []);
  const roles = useAsync(() => api.get<Role[]>("/admin/roles"), []);
  const campuses = useAsync(() => api.get<CampusLite[]>("/admin/campuses").catch(() => me?.campuses ?? []), []);
  const [edit, setEdit] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function open(u?: UserRow) {
    setError(null);
    setEdit(
      u
        ? { id: u.id, name: u.name, email: u.email, password: "", active: u.active, is_superadmin: u.is_superadmin, roles: u.roles.map((r) => ({ role_id: r.role_id, campus_id: r.campus_id })) }
        : { name: "", email: "", password: "", active: true, is_superadmin: false, roles: [{ role_id: 4, campus_id: me?.campuses[0]?.id ?? null }] },
    );
  }

  async function save() {
    if (!edit) return;
    setBusy(true);
    setError(null);
    const { id, ...body } = edit;
    try {
      if (id) await api.put(`/admin/users/${id}`, body);
      else await api.post("/admin/users", body);
      toast(id ? "Usuário atualizado." : "Usuário criado. Ele deverá trocar a senha no primeiro acesso.");
      setEdit(null);
      users.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao salvar.");
    } finally {
      setBusy(false);
    }
  }

  function genPassword() {
    const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const arr = crypto.getRandomValues(new Uint32Array(10));
    const pwd = [...arr].map((n) => chars[n % chars.length]).join("");
    setEdit((e) => (e ? { ...e, password: pwd } : e));
  }

  return (
    <>
      <PageHeader title="Usuários" description="Quem acessa o sistema e com qual perfil em cada sede"
        actions={<Button icon={<UserPlus className="size-4" />} onClick={() => open()}>Novo usuário</Button>} />
      {users.error && <ErrorBox message={users.error} onRetry={users.reload} />}
      <Card padded={false}>
        {users.loading && !users.data ? <Spinner /> : (
          <Table>
            <thead><tr><Th>Nome</Th><Th>Perfis</Th><Th>Último acesso</Th><Th>Situação</Th><Th /></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {users.data?.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50">
                  <Td><span className="block font-medium text-slate-900">{u.name}</span><span className="text-xs text-slate-500">{u.email}</span></Td>
                  <Td className="whitespace-normal">
                    <div className="flex flex-wrap gap-1">
                      {u.is_superadmin && <Badge tone="blue">Administrador geral</Badge>}
                      {u.roles.map((r, i) => <Badge key={i}>{r.role_name} · {r.campus_name ?? "todas as sedes"}</Badge>)}
                      {!u.is_superadmin && u.roles.length === 0 && <span className="text-xs text-amber-700">sem perfil</span>}
                    </div>
                  </Td>
                  <Td className="text-slate-500">{u.last_login_at ? new Date(u.last_login_at.replace(" ", "T") + "Z").toLocaleString("pt-BR") : "nunca"}</Td>
                  <Td>{u.active ? <Badge tone="green">Ativo</Badge> : <Badge tone="red">Bloqueado</Badge>}</Td>
                  <Td className="text-right"><Button variant="ghost" aria-label={`Editar ${u.name}`} onClick={() => open(u)}><Pencil className="size-4" /></Button></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Modal open={!!edit} size="lg" title={edit?.id ? "Editar usuário" : "Novo usuário"} onClose={() => setEdit(null)}
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancelar</Button><Button loading={busy} onClick={save}>Salvar</Button></>}>
        {edit && (
          <div className="space-y-4">
            {error && <ErrorBox message={error} />}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nome" required><Input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} autoFocus /></Field>
              <Field label="E-mail" required><Input type="email" value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></Field>
            </div>
            <Field label={edit.id ? "Redefinir senha" : "Senha provisória"} required={!edit.id}
              hint={edit.id ? "Deixe em branco para manter a senha atual. O usuário deverá trocá-la no próximo acesso." : "O usuário deverá trocá-la no primeiro acesso. Envie por um canal seguro."}>
              <div className="flex gap-2">
                <Input value={edit.password} onChange={(e) => setEdit({ ...edit, password: e.target.value })} minLength={8} autoComplete="new-password" />
                <Button variant="secondary" icon={<KeyRound className="size-4" />} onClick={genPassword}>Gerar</Button>
              </div>
            </Field>

            <div>
              <p className="mb-2 text-sm font-medium text-slate-700">Perfis de acesso</p>
              <div className="space-y-2">
                {edit.roles.map((r, i) => (
                  <div key={i} className="flex gap-2">
                    <Select value={r.role_id} onChange={(e) => setEdit({ ...edit, roles: edit.roles.map((x, j) => (j === i ? { ...x, role_id: Number(e.target.value) } : x)) })}>
                      {roles.data?.map((ro) => <option key={ro.id} value={ro.id}>{ro.name}</option>)}
                    </Select>
                    <Select value={r.campus_id ?? ""} onChange={(e) => setEdit({ ...edit, roles: edit.roles.map((x, j) => (j === i ? { ...x, campus_id: e.target.value ? Number(e.target.value) : null } : x)) })}>
                      <option value="">Todas as sedes</option>
                      {campuses.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </Select>
                    <Button variant="ghost" className="text-red-600" aria-label="Remover perfil" onClick={() => setEdit({ ...edit, roles: edit.roles.filter((_, j) => j !== i) })}><Trash2 className="size-4" /></Button>
                  </div>
                ))}
                <Button variant="secondary" icon={<Plus className="size-4" />} onClick={() => setEdit({ ...edit, roles: [...edit.roles, { role_id: roles.data?.[0]?.id ?? 1, campus_id: null }] })}>
                  Adicionar perfil
                </Button>
              </div>
            </div>

            <div className="space-y-3 border-t border-slate-100 pt-4">
              <Toggle checked={edit.active} onChange={(v) => setEdit({ ...edit, active: v })} label="Usuário ativo" description="Usuários bloqueados não conseguem entrar e têm as sessões encerradas." />
              {me?.isSuperadmin && (
                <Toggle checked={edit.is_superadmin} onChange={(v) => setEdit({ ...edit, is_superadmin: v })} label="Administrador geral" description="Acesso irrestrito a todas as sedes e configurações." />
              )}
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
