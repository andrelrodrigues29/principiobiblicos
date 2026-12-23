import type { Hono } from "hono";
import type { AppEnv } from "./env";
import type { ReportSource } from "../modules/reports/registry";

/**
 * Contrato de um módulo do servidor. Cada módulo é autocontido:
 * declara seu prefixo de rota e suas rotas. As permissões ficam em
 * shared/permissions.ts para serem visíveis também ao front-end.
 */
export interface ServerModule {
  id: string;
  /** Prefixo montado sob /api, ex.: "/attendance" */
  basePath: string;
  routes: Hono<AppEnv>;
  /** Fontes de dados que o módulo publica para o módulo de Relatórios (opcional). */
  reportSources?: ReportSource[];
}
