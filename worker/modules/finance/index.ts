import { Hono } from "hono";
import type { AppEnv } from "../../core/env";
import type { ServerModule } from "../../core/module";
import { requireAuth } from "../../core/auth";
import { countRoutes } from "./counts";
import { financeSettingsRoutes } from "./settings";
import { financeReportSources } from "./reportSources";

const routes = new Hono<AppEnv>();
routes.use("*", requireAuth);
routes.route("/", financeSettingsRoutes);
routes.route("/", countRoutes);

/**
 * Módulo "Financeiro": contagem de dízimos e ofertas por culto.
 * Depende do módulo de público: cada contagem é vinculada a um culto registrado.
 */
export const financeModule: ServerModule = { id: "finance", basePath: "/finance", routes, reportSources: financeReportSources };
