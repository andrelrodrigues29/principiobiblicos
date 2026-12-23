import { Hono } from "hono";
import type { AppEnv } from "../../core/env";
import type { ServerModule } from "../../core/module";
import { requireAuth } from "../../core/auth";
import { recordRoutes } from "./records";
import { settingsRoutes } from "./settings";
import { importRoutes } from "./import";
import { attendanceReportSources } from "./reportSources";

const routes = new Hono<AppEnv>();
routes.use("*", requireAuth);
routes.route("/", settingsRoutes);
routes.route("/", recordRoutes);
routes.route("/", importRoutes);

/** Módulo "Público dos cultos": contagem de pessoas, agenda e indicadores. */
export const attendanceModule: ServerModule = { id: "attendance", basePath: "/attendance", routes, reportSources: attendanceReportSources };
