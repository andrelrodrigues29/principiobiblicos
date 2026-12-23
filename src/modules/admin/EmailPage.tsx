import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, CheckCircle2, Info, Mail, Send, XCircle } from "lucide-react";
import { api } from "@/core/api";
import { useAuth } from "@/core/auth";
import { useAsync } from "@/core/hooks";
import { Badge, Button, Card, EmptyState, ErrorBox, Field, Input, PageHeader, Spinner, Table, Td, Th, Toggle, useFeedback } from "@/core/ui";

interface Settings { enabled: boolean; from_address: string; from_name: string }
interface Recipient { id: number; name: string; email: string; campus_id: number | null }
interface LogItem { id: number; created_at: string; kind: string; recipient: string; subject: string; status: string; error: string | null; campus_name: string | null }

/** Datas do banco estão em UTC ("2026-12-23 22:57:00"); mostra no horário de Brasília. */
const localDateTime = (utc: string) =>
  new Date(utc.replace(" ", "T") + "Z").toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

const KIND: Record<string, string> = { report: "Relatório", corrected: "Corrigido", test: "Teste" };

export function EmailPage() {
  const { me } = useAuth();
  const { toast } = useFeedback();
  const data = useAsync(
    () => api.get<{ settings: Settings; bindingAvailable: boolean; recipients: Recipient[]; campuses: { id: number; name: string }[] }>("/notifications/settings"),
    [],
  );
  const log = useAsync(() => api.get<{ items: LogItem[] }>("/notifications/log"), []);
  const [form, setForm] = useState<Settings | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testTo, setTestTo] = useState(me?.email ?? "");
  const [testing, setTesting] = useState(false);

  useEffect(() => { if (data.data) setForm(data.data.settings); }, [data.data]);

  async function save() {
    if (!form) return;
    setBusy(true);
    setError(null);
    try {
      await api.put("/notifications/settings", form);
      toast("Configuração salva.");
      data.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao salvar.");
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setTesting(true);
    try {
      await api.post("/notifications/test", { to: testTo });
      toast(`E-mail de teste enviado para ${testTo}.`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Falha no envio.", "error");
    } finally {
      setTesting(false);
      log.reload();
    }
  }

  if (data.loading && !data.data) return <Spinner />;
  if (data.error) return <ErrorBox message={data.error} onRetry={data.reload} />;
  const d = data.data!;
  const campusName = (id: number | null) => (id === null ? "Todas as sedes" : d.campuses.find((c) => c.id === id)?.name ?? "—");
  const byUser = new Map<number, { r: Recipient; campuses: string[] }>();
  for (const r of d.recipients) {
    const cur = byUser.get(r.id) ?? { r, campuses: [] };
    cur.campuses.push(campusName(r.campus_id));
    byUser.set(r.id, cur);
  }

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="E-mails de contagem" description="Relatório de público e ofertas enviado por e-mail ao lançar (ou corrigir) a contagem de um culto" />
      <div className="space-y-6">
        {!d.bindingAvailable && (
          <div className="flex gap-3 rounded-lg bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span>O envio de e-mail não está disponível neste ambiente (binding <code>EMAIL</code> ausente). Os envios ficarão registrados como falha.</span>
          </div>
        )}

        <Card title="Envio">
          {form && (
            <div className="space-y-4">
              {error && <ErrorBox message={error} />}
              <Toggle checked={form.enabled} onChange={(v) => setForm({ ...form, enabled: v })} label="Enviar o relatório por e-mail"
                description="Ao salvar a contagem de ofertas de um culto, o relatório completo vai para os destinatários da sede. Correções (das ofertas ou do público) são reenviadas marcadas como CORRIGIDO." />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="E-mail remetente" required hint="Um endereço do seu domínio com Email Routing ativo, ex.: contagem@suaigreja.com.br">
                  <Input type="email" value={form.from_address} onChange={(e) => setForm({ ...form, from_address: e.target.value })} placeholder="contagem@suaigreja.com.br" />
                </Field>
                <Field label="Nome do remetente" hint="Como aparece na caixa de entrada">
                  <Input value={form.from_name} onChange={(e) => setForm({ ...form, from_name: e.target.value })} placeholder="Contagem — Igreja" maxLength={100} />
                </Field>
              </div>
              <div className="flex justify-end"><Button loading={busy} onClick={save}>Salvar</Button></div>
            </div>
          )}
        </Card>

        <Card title={`Destinatários (${byUser.size})`} padded={false}
          actions={<Link to="/admin/usuarios" className="text-sm font-medium text-brand-700 hover:underline">Gerenciar usuários</Link>}>
          <div className="flex gap-2 border-b border-slate-100 px-5 py-3 text-sm text-slate-600">
            <Info className="mt-0.5 size-4 shrink-0 text-slate-400" />
            <span>
              Recebe quem tem o perfil <b>“Receber e-mail de contagem”</b> na sede do culto (ou em todas as sedes). Atribua o perfil em <i>Usuários</i>.
              Com o Cloudflare Email Routing, <b>cada endereço precisa estar verificado</b> em <i>Email Routing → Destination addresses</i> no painel da Cloudflare; o destinatário confirma clicando no link que recebe.
            </span>
          </div>
          {byUser.size ? (
            <Table>
              <thead><tr><Th>Nome</Th><Th>E-mail</Th><Th>Sedes</Th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {[...byUser.values()].map(({ r, campuses }) => (
                  <tr key={r.id}><Td className="font-medium">{r.name}</Td><Td>{r.email}</Td><Td>{campuses.join(", ")}</Td></tr>
                ))}
              </tbody>
            </Table>
          ) : (
            <EmptyState icon={<Mail className="size-9" />} title="Ninguém recebe o relatório ainda" description="Atribua o perfil “Receber e-mail de contagem” aos usuários que devem receber, na sede desejada." />
          )}
        </Card>

        <Card title="Testar envio">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <Field label="Enviar e-mail de teste para" className="flex-1" hint="O endereço também precisa estar verificado no Email Routing.">
              <Input type="email" value={testTo} onChange={(e) => setTestTo(e.target.value)} />
            </Field>
            <Button variant="secondary" loading={testing} icon={<Send className="size-4" />} onClick={test} className="sm:mb-5">Enviar teste</Button>
          </div>
        </Card>

        <Card title="Últimos envios" padded={false}>
          {log.data && log.data.items.length ? (
            <Table>
              <thead><tr><Th>Data</Th><Th>Tipo</Th><Th>Destinatário</Th><Th>Assunto</Th><Th>Situação</Th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {log.data.items.map((l) => (
                  <tr key={l.id}>
                    <Td className="whitespace-nowrap tabular-nums">{localDateTime(l.created_at)}</Td>
                    <Td>{l.kind === "corrected" ? <Badge tone="amber">Corrigido</Badge> : <Badge>{KIND[l.kind] ?? l.kind}</Badge>}</Td>
                    <Td>{l.recipient}</Td>
                    <Td className="max-w-xs truncate" >{l.subject}</Td>
                    <Td>
                      {l.status === "sent"
                        ? <span className="inline-flex items-center gap-1 text-green-700"><CheckCircle2 className="size-4" /> Enviado</span>
                        : <span className="inline-flex items-start gap-1 text-red-700" title={l.error ?? ""}><XCircle className="mt-0.5 size-4 shrink-0" /> <span>Falhou{l.error && <span className="block text-xs text-red-600">{l.error}</span>}</span></span>}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : (
            <p className="px-5 py-6 text-sm text-slate-500">Nenhum envio ainda.</p>
          )}
        </Card>
      </div>
    </div>
  );
}
