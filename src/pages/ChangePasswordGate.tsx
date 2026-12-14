import { useAuth } from "@/core/auth";
import { ChangePasswordForm } from "@/modules/account/ChangePasswordForm";
import { AuthCard } from "./AuthCard";

/** Exigido no primeiro acesso de usuários criados pelo administrador. */
export function ChangePasswordGate() {
  const { refresh, logout } = useAuth();
  return (
    <AuthCard title="Defina sua nova senha" subtitle="Por segurança, troque a senha provisória antes de continuar">
      <ChangePasswordForm onDone={refresh} />
      <button className="mt-4 w-full text-center text-xs text-slate-500 hover:underline" onClick={() => void logout()}>
        Sair
      </button>
    </AuthCard>
  );
}
