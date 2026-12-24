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
    module: "finance",
    label: "Financeiro (dízimos e ofertas)",
    permissions: [
      { key: "finance.view", label: "Consultar contagens e painel financeiro" },
      { key: "finance.create", label: "Lançar contagem de dízimos e ofertas" },
      { key: "finance.edit", label: "Corrigir contagens" },
      { key: "finance.delete", label: "Excluir contagens" },
      { key: "finance.export", label: "Exportar dados financeiros (CSV)" },
      { key: "finance.settings", label: "Configurar fundos, cédulas e formas de pagamento" },
    ],
  },
  {
    module: "reports",
    label: "Relatórios",
    permissions: [
      { key: "reports.view", label: "Ver relatórios compartilhados e modelos" },
      { key: "reports.create", label: "Criar e editar os próprios relatórios" },
      { key: "reports.export", label: "Exportar relatórios (PDF, Excel, CSV)" },
      { key: "reports.manage", label: "Gerenciar todos os relatórios e modelos", global: true },
    ],
  },
  {
    module: "branding",
    label: "Aparência",
    permissions: [
      { key: "branding.manage", label: "Personalizar a aparência da sede (cores, logo e nome)" },
    ],
  },
  {
    module: "notifications",
    label: "Notificações",
    permissions: [
      { key: "notifications.count_email", label: "Receber e-mail de contagem (público + ofertas de cada culto)" },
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
      { key: "admin.email", label: "Configurar envio de e-mails", global: true },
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
