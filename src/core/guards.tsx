import type { ReactNode } from "react";
import { ShieldAlert } from "lucide-react";
import { useAuth } from "./auth";
import { EmptyState } from "./ui";

export function RequirePermission({ permission, children }: { permission?: string; children: ReactNode }) {
  const { access, campus } = useAuth();
  if (permission && !access.can(permission, permission.startsWith("admin.") ? null : (campus?.id ?? null))) {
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
