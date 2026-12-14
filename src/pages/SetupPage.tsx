import { useState, type FormEvent } from "react";
import { api } from "@/core/api";
import { useAuth } from "@/core/auth";
import { Button, ErrorBox, Field, Input } from "@/core/ui";
import { AuthCard } from "./AuthCard";

export function SetupPage({ onDone }: { onDone: () => void }) {
  const { refresh } = useAuth();
  const [form, setForm] = useState({ campusName: "", city: "", name: "", email: "", password: "", confirm: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (form.password !== form.confirm) return setError("As senhas não conferem.");
    setBusy(true);
    setError(null);
    try {
      const { confirm: _c, ...body } = form;
      void _c;
      await api.post("/auth/setup", body);
      await refresh();
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro na configuração.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard title="Configuração inicial" subtitle="Cadastre a primeira sede e o administrador geral do sistema">
      <form onSubmit={submit} className="space-y-4">
        {error && <ErrorBox message={error} />}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome da sede" required><Input value={form.campusName} onChange={set("campusName")} required placeholder="Sede Central" /></Field>
          <Field label="Cidade"><Input value={form.city} onChange={set("city")} /></Field>
        </div>
        <hr className="border-slate-100" />
        <Field label="Seu nome" required><Input value={form.name} onChange={set("name")} required /></Field>
        <Field label="E-mail" required><Input type="email" value={form.email} onChange={set("email")} required /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Senha" required hint="Mínimo de 8 caracteres"><Input type="password" value={form.password} onChange={set("password")} required minLength={8} /></Field>
          <Field label="Confirmar senha" required><Input type="password" value={form.confirm} onChange={set("confirm")} required /></Field>
        </div>
        <Button type="submit" loading={busy} className="w-full py-2.5">Concluir configuração</Button>
      </form>
    </AuthCard>
  );
}
