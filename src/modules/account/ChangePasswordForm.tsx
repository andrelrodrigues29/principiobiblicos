import { useState, type FormEvent } from "react";
import { api } from "@/core/api";
import { Button, ErrorBox, Field, Input, useFeedback } from "@/core/ui";

export function ChangePasswordForm({ onDone }: { onDone?: () => void }) {
  const { toast } = useFeedback();
  const [form, setForm] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (form.newPassword !== form.confirm) return setError("As senhas não conferem.");
    setBusy(true);
    setError(null);
    try {
      await api.post("/auth/change-password", { currentPassword: form.currentPassword, newPassword: form.newPassword });
      toast("Senha alterada com sucesso.");
      setForm({ currentPassword: "", newPassword: "", confirm: "" });
      onDone?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao alterar a senha.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {error && <ErrorBox message={error} />}
      <Field label="Senha atual">
        <Input type="password" autoComplete="current-password" value={form.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} required />
      </Field>
      <Field label="Nova senha" hint="Mínimo de 8 caracteres">
        <Input type="password" autoComplete="new-password" minLength={8} value={form.newPassword} onChange={(e) => setForm({ ...form, newPassword: e.target.value })} required />
      </Field>
      <Field label="Confirmar nova senha">
        <Input type="password" autoComplete="new-password" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} required />
      </Field>
      <Button type="submit" loading={busy}>Alterar senha</Button>
    </form>
  );
}
