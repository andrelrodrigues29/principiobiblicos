import { Building2, History, ShieldCheck, Users } from "lucide-react";
import type { WebModule } from "@/core/module";
import { CampusesPage } from "./CampusesPage";
import { UsersPage } from "./UsersPage";
import { RolesPage } from "./RolesPage";
import { AuditPage } from "./AuditPage";

export const adminModule: WebModule = {
  id: "admin",
  label: "Administração",
  nav: [
    { to: "/admin/usuarios", label: "Usuários", icon: Users, globalPermission: "admin.users" },
    { to: "/admin/perfis", label: "Perfis e permissões", icon: ShieldCheck, globalPermission: "admin.users" },
    { to: "/admin/sedes", label: "Sedes", icon: Building2, globalPermission: "admin.campuses" },
    { to: "/admin/auditoria", label: "Auditoria", icon: History, globalPermission: "admin.audit" },
  ],
  routes: [
    { path: "/admin/usuarios", element: <UsersPage />, permission: "admin.users" },
    { path: "/admin/perfis", element: <RolesPage />, permission: "admin.users" },
    { path: "/admin/sedes", element: <CampusesPage />, permission: "admin.campuses" },
    { path: "/admin/auditoria", element: <AuditPage />, permission: "admin.audit" },
  ],
};
