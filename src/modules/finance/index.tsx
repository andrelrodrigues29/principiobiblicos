import { HandCoins, LayoutDashboard, ListChecks, Settings2 } from "lucide-react";
import type { WebModule } from "@/core/module";
import { FinanceDashboardPage } from "./DashboardPage";
import { LaunchPage } from "./LaunchPage";
import { CountsPage } from "./CountsPage";
import { CountFormPage } from "./CountFormPage";
import { FinanceSettingsPage } from "./SettingsPage";

/** Módulo "Financeiro": dízimos e ofertas, sempre vinculados a um culto registrado. */
export const financeModule: WebModule = {
  id: "finance",
  label: "Financeiro",
  nav: [
    { to: "/financeiro", label: "Painel financeiro", icon: LayoutDashboard, permission: "finance.view" },
    { to: "/financeiro/lancar", label: "Lançar ofertas", icon: HandCoins, permission: "finance.create" },
    { to: "/financeiro/contagens", label: "Contagens", icon: ListChecks, permission: "finance.view" },
    { to: "/financeiro/configuracoes", label: "Configurações", icon: Settings2, permission: "finance.view" },
  ],
  routes: [
    { path: "/financeiro", element: <FinanceDashboardPage />, permission: "finance.view" },
    { path: "/financeiro/lancar", element: <LaunchPage />, permission: "finance.create" },
    { path: "/financeiro/contagens", element: <CountsPage />, permission: "finance.view" },
    { path: "/financeiro/cultos/:recordId", element: <CountFormPage />, permission: "finance.view" },
    { path: "/financeiro/configuracoes", element: <FinanceSettingsPage />, permission: "finance.view" },
  ],
};
