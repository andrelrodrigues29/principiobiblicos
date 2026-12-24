import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { api } from "@/core/api";
import { useAsync } from "@/core/hooks";
import { Badge, Button, Card, ErrorBox, PageHeader, Select, Spinner, Table, Td, Th } from "@/core/ui";
import type { Paginated } from "@shared/types";

interface AuditRow { id: number; created_at: string; module: string; action: string; entity: string | null; entity_id: string | null; details: string | null; user_name: string | null; campus_name: string | null }

const ACTIONS: Record<string, string> = { create: "Criou", update: "Alterou", delete: "Excluiu", export: "Exportou", import: "Importou", setup: "Configurou", change_password: "Trocou a senha" };
const ENTITIES: Record<string, string> = { record: "registro de culto", service_type: "tipo de culto", schedule: "horário", metric: "métrica", user: "usuário", role: "perfil", campus: "sede" };

export function AuditPage() {
  const [page, setPage] = useState(1);
  const [module, setModule] = useState("");
  const list = useAsync(() => api.get<Paginated<AuditRow>>("/admin/audit", { page, module, pageSize: 50 }), [page, module]);
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.pageSize)) : 1;
  return (
    <>
      <PageHeader title="Auditoria" description="Histórico de alterações feitas no sistema" />
      <div className="mb-4">
        <Select className="w-auto" value={module} onChange={(e) => { setModule(e.target.value); setPage(1); }} aria-label="Módulo">
          <option value="">Todos os módulos</option>
          <option value="attendance">Público dos cultos</option>
          <option value="finance">Financeiro</option>
          <option value="notifications">Notificações</option>
          <option value="reports">Relatórios</option>
          <option value="branding">Aparência</option>
          <option value="admin">Administração</option>
          <option value="auth">Acesso</option>
        </Select>
      </div>
      {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
      <Card padded={false}>
        {list.loading && !list.data ? <Spinner /> : (
          <>
            <Table>
              <thead><tr><Th>Quando</Th><Th>Quem</Th><Th>Ação</Th><Th>Sede</Th><Th>Detalhes</Th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {list.data?.items.map((a) => (
                  <tr key={a.id} className="align-top hover:bg-slate-50">
                    <Td className="text-slate-500">{new Date(a.created_at.replace(" ", "T") + "Z").toLocaleString("pt-BR")}</Td>
                    <Td>{a.user_name ?? "—"}</Td>
                    <Td><Badge>{ACTIONS[a.action] ?? a.action}</Badge> {a.entity && <span className="text-slate-600">{ENTITIES[a.entity] ?? a.entity} #{a.entity_id}</span>}</Td>
                    <Td>{a.campus_name ?? "—"}</Td>
                    <Td className="max-w-md">
                      {a.details && (
                        <details>
                          <summary className="cursor-pointer text-xs text-brand-600">ver</summary>
                          <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-2 text-[11px] text-slate-600">{JSON.stringify(JSON.parse(a.details), null, 2)}</pre>
                        </details>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-4 py-3 text-sm">
              <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Página anterior"><ChevronLeft className="size-4" /></Button>
              <span className="tabular-nums">{page} / {pages}</span>
              <Button variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)} aria-label="Próxima página"><ChevronRight className="size-4" /></Button>
            </div>
          </>
        )}
      </Card>
    </>
  );
}
