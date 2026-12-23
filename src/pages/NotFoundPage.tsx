import { Link } from "react-router-dom";
import { EmptyState } from "@/core/ui";
import { Compass } from "lucide-react";

export function NotFoundPage() {
  return (
    <EmptyState
      icon={<Compass className="size-10" />}
      title="Página não encontrada"
      description="O endereço acessado não existe."
      action={<Link className="text-sm font-medium text-brand-600 hover:underline" to="/">Voltar ao início</Link>}
    />
  );
}
