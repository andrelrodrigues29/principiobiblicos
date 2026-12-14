import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import type { AppEnv } from "./core/env";
import { ApiError } from "./core/http";
import { sessionMiddleware } from "./core/auth";
import { serverModules } from "./modules";

const api = new Hono<AppEnv>();

api.use("*", secureHeaders());
api.use("*", csrf()); // bloqueia POST/PUT/DELETE vindos de outros sites
api.use("*", sessionMiddleware);
// Usuário com senha provisória só pode acessar as rotas de autenticação até trocá-la
api.use("*", async (c, next) => {
  if (c.get("user")?.mustChangePassword && !c.req.path.startsWith("/api/auth/")) {
    throw new ApiError(403, "Defina uma nova senha antes de continuar.");
  }
  await next();
});

api.get("/health", (c) => c.json({ ok: true, app: c.env.APP_NAME }));

for (const m of serverModules) api.route(m.basePath, m.routes);

api.notFound((c) => c.json({ error: "Rota não encontrada." }, 404));

api.onError((err, c) => {
  if (err instanceof ApiError) return c.json({ error: err.message, details: err.details }, err.status);
  if (err instanceof HTTPException) return c.json({ error: err.message || "Erro na requisição." }, err.status);
  console.error(err);
  return c.json({ error: "Erro interno. Tente novamente em instantes." }, 500);
});

const app = new Hono<AppEnv>();
app.route("/api", api);
// Qualquer outra rota: arquivos estáticos do front-end (SPA)
app.all("*", (c) => c.env.ASSETS.fetch(c.req.raw));

export default app;
