import type { ServerModule } from "../core/module";
import { authModule } from "./auth";
import { adminModule } from "./admin";
import { attendanceModule } from "./attendance";
import { financeModule } from "./finance";
import { notificationsModule } from "./notifications";

/**
 * Registro de módulos do servidor.
 * Para adicionar um módulo novo (ex.: membros, finanças, células):
 *   1. crie worker/modules/<nome>/index.ts exportando um ServerModule
 *   2. declare as permissões em shared/permissions.ts
 *   3. adicione-o nesta lista (e uma migração em migrations/ se tiver tabelas)
 */
export const serverModules: ServerModule[] = [authModule, adminModule, attendanceModule, financeModule, notificationsModule];
