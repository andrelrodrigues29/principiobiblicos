import { useState, type FormEvent } from "react";
import { api } from "@/core/api";
import { useAuth } from "@/core/auth";
import { useBranding } from "@/core/branding";
import { Button, ErrorBox, Field, Input } from "@/core/ui";
import { AuthCard } from "./AuthCard";

export function LoginPage() {
  const { branding } = useBranding();
  const { refresh } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post("/auth/login", { email, password });
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao entrar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard title={branding.display_name} subtitle="Entre com seu e-mail e senha">
      <form onSubmit={submit} className="space-y-4">
        {error && <ErrorBox message={error} />}
        <Field label="E-mail">
          <Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        </Field>
        <Field label="Senha">
          <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </Field>
        <Button type="submit" loading={busy} className="w-full py-2.5">Entrar</Button>
        <p className="text-center text-xs text-slate-500">Esqueceu a senha? Peça ao administrador para redefini-la.</p>
      </form>
    </AuthCard>
  );
}
