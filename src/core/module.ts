import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Permissão necessária (na sede selecionada) para ver o item; lista = qualquer uma delas. */
  permission?: string | string[];
  /** Permissão global (para todas as sedes), ex.: itens de administração. */
  globalPermission?: string;
}

export interface WebRoute {
  path: string;
  element: ReactNode;
  /** Permissão necessária; lista = qualquer uma delas. */
  permission?: string | string[];
}

/**
 * Contrato de um módulo do front-end. Cada módulo declara o grupo de menu,
 * os itens de navegação e as rotas (páginas) que fornece.
 */
export interface WebModule {
  id: string;
  label: string;
  nav: NavItem[];
  routes: WebRoute[];
}
