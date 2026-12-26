import type { ReactNode } from "react";
import { ShieldAlert } from "lucide-react";
import { useAuth } from "./auth";
import { EmptyState } from "./ui";

export function RequirePermission({ permission, children }: { permission?: string | string[]; children: ReactNode }) {
  const { access, campus } = useAuth();
  const perms = permission ? (Array.isArray(permission) ? permission : [permission]) : [];
  // permissões globais (admin.*) só valem concedidas para todas as sedes;
  // Access.can já trata isso, então basta verificar qualquer uma na sede atual
  if (perms.length && !access.canAny(perms, campus?.id ?? null)) {
    return (
      <EmptyState
        icon={<ShieldAlert className="size-10" />}
        title="Acesso restrito"
        description="Seu perfil não tem permissão para acessar esta página nesta sede. Fale com o administrador do sistema."
      />
    );
  }
  return <>{children}</>;
}
