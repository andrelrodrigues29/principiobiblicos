import { FileBarChart, PlusSquare } from "lucide-react";
import type { WebModule } from "@/core/module";
import { ReportsListPage } from "./ReportsListPage";
import { ReportBuilderPage } from "./ReportBuilderPage";
import { ReportViewPage } from "./ReportViewPage";

/**
 * Módulo "Relatórios": construtor genérico. As fontes de dados vêm do servidor
 * (cada módulo publica as suas), então módulos novos aparecem aqui sozinhos.
 */
export const reportsModule: WebModule = {
  id: "reports",
  label: "Relatórios",
  nav: [
    { to: "/relatorios", label: "Relatórios", icon: FileBarChart, permission: "reports.view" },
    { to: "/relatorios/novo", label: "Novo relatório", icon: PlusSquare, permission: "reports.create" },
  ],
  routes: [
    { path: "/relatorios", element: <ReportsListPage />, permission: "reports.view" },
    { path: "/relatorios/novo", element: <ReportBuilderPage />, permission: "reports.create" },
    { path: "/relatorios/:id", element: <ReportViewPage />, permission: "reports.view" },
    { path: "/relatorios/:id/editar", element: <ReportBuilderPage />, permission: "reports.create" },
  ],
};
