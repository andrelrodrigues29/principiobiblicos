import { ClipboardList, LayoutDashboard, PlusCircle, Settings2 } from "lucide-react";
import type { WebModule } from "@/core/module";
import { DashboardPage } from "./DashboardPage";
import { RecordsPage } from "./RecordsPage";
import { RecordFormPage } from "./RecordFormPage";
import { SettingsPage } from "./SettingsPage";
import { ImportPage } from "./ImportPage";
import { Navigate } from "react-router-dom";
import { useAuth } from "@/core/auth";

/** Página inicial: painel para quem pode vê-lo, senão o formulário de contagem. */
function Home() {
  const { can } = useAuth();
  if (can("dashboard.view")) return <DashboardPage />;
  if (can("attendance.create")) return <Navigate to="/cultos/registros/novo" replace />;
  if (can("finance.create")) return <Navigate to="/financeiro/lancar" replace />;
  if (can("finance.view")) return <Navigate to="/financeiro" replace />;
  return <Navigate to="/cultos/registros" replace />;
}

export const attendanceModule: WebModule = {
  id: "attendance",
  label: "Público dos cultos",
  nav: [
    { to: "/", label: "Painel", icon: LayoutDashboard, permission: "dashboard.view" },
    { to: "/cultos/registros/novo", label: "Registrar culto", icon: PlusCircle, permission: "attendance.create" },
    { to: "/cultos/registros", label: "Registros", icon: ClipboardList, permission: "attendance.view" },
    { to: "/cultos/configuracoes", label: "Configurações", icon: Settings2, permission: "attendance.settings" },
  ],
  routes: [
    { path: "/", element: <Home /> },
    { path: "/cultos/registros", element: <RecordsPage />, permission: "attendance.view" },
    { path: "/cultos/registros/novo", element: <RecordFormPage key="novo" />, permission: "attendance.create" },
    { path: "/cultos/registros/:id", element: <RecordFormPage />, permission: "attendance.view" },
    { path: "/cultos/configuracoes", element: <SettingsPage />, permission: "attendance.view" },
    { path: "/cultos/importar", element: <ImportPage />, permission: "attendance.import" },
  ],
};
