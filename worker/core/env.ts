import type { Access } from "../../shared/access";

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  APP_NAME: string;
  SESSION_DAYS: string;
}

export interface SessionUser {
  id: number;
  name: string;
  email: string;
  isSuperadmin: boolean;
  mustChangePassword: boolean;
}

export interface Vars {
  user: SessionUser | null;
  access: Access | null;
  sessionId: string | null;
}

export type AppEnv = { Bindings: Env; Variables: Vars };
