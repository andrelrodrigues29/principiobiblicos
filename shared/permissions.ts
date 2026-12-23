/**
 * Catálogo de permissões declarado por módulo.
 * Para criar um novo módulo, adicione aqui suas permissões: elas aparecem
 * automaticamente na tela de Perfis e podem ser exigidas no back e no front.
 */
export interface PermissionDef {
  key: string;
  label: string;
  /** Permissões "globais" só valem quando concedidas para todas as sedes. */
  global?: boolean;
}

export interface ModulePermissions {
  module: string;
  label: string;
  permissions: PermissionDef[];
}

export const PERMISSION_CATALOG: ModulePermissions[] = [
  {
    module: "dashboard",
    label: "Painel",
    permissions: [{ key: "dashboard.view", label: "Ver painel de indicadores" }],
  },
  {
    module: "attendance",
    label: "Público dos cultos",
    permissions: [
      { key: "attendance.view", label: "Consultar registros de culto" },
      { key: "attendance.create", label: "Registrar contagem de culto" },
      { key: "attendance.edit", label: "Editar registros de culto" },
      { key: "attendance.delete", label: "Excluir registros de culto" },
      { key: "attendance.export", label: "Exportar dados (CSV)" },
      { key: "attendance.settings", label: "Configurar tipos de culto, agenda e métricas" },
      { key: "attendance.import", label: "Importar histórico (planilhas e outros sistemas)" },
    ],
  },
  {
    module: "admin",
    label: "Administração",
    permissions: [
      { key: "admin.campuses", label: "Gerenciar sedes", global: true },
      { key: "admin.users", label: "Gerenciar usuários", global: true },
      { key: "admin.roles", label: "Gerenciar perfis e permissões", global: true },
      { key: "admin.audit", label: "Ver log de auditoria", global: true },
    ],
  },
];

export const ALL_PERMISSIONS: string[] = PERMISSION_CATALOG.flatMap((m) =>
  m.permissions.map((p) => p.key),
);

export const GLOBAL_PERMISSIONS = new Set(
  PERMISSION_CATALOG.flatMap((m) => m.permissions.filter((p) => p.global).map((p) => p.key)),
);

export type Permission = (typeof ALL_PERMISSIONS)[number];
