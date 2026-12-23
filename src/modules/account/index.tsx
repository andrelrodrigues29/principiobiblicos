import type { WebModule } from "@/core/module";
import { useAuth } from "@/core/auth";
import { Badge, Card, PageHeader } from "@/core/ui";
import { ChangePasswordForm } from "./ChangePasswordForm";

function AccountPage() {
  const { me } = useAuth();
  return (
    <>
      <PageHeader title="Minha conta" description="Seus dados de acesso" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Perfil">
          <dl className="space-y-3 text-sm">
            <div><dt className="text-slate-500">Nome</dt><dd className="font-medium">{me?.name}</dd></div>
            <div><dt className="text-slate-500">E-mail</dt><dd className="font-medium">{me?.email}</dd></div>
            <div>
              <dt className="text-slate-500">Acesso</dt>
              <dd className="mt-1 flex flex-wrap gap-1.5">
                {me?.isSuperadmin ? <Badge tone="blue">Administrador geral</Badge> : me?.campuses.map((c) => <Badge key={c.id}>{c.name}</Badge>)}
              </dd>
            </div>
          </dl>
        </Card>
        <Card title="Alterar senha"><ChangePasswordForm /></Card>
      </div>
    </>
  );
}

export const accountModule: WebModule = {
  id: "account",
  label: "Conta",
  nav: [],
  routes: [{ path: "/minha-conta", element: <AccountPage /> }],
};
