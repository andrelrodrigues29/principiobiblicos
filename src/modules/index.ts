import type { WebModule } from "@/core/module";
import { attendanceModule } from "./attendance";
import { financeModule } from "./finance";
import { reportsModule } from "./reports";
import { adminModule } from "./admin";
import { accountModule } from "./account";

/**
 * Registro de módulos do front-end. A ordem define a ordem no menu lateral.
 * Para adicionar um módulo: crie src/modules/<nome>/index.tsx exportando um
 * WebModule e inclua-o aqui.
 */
export const webModules: WebModule[] = [attendanceModule, financeModule, reportsModule, adminModule, accountModule];
