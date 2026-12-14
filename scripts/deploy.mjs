#!/usr/bin/env node
/**
 * Deploy completo: migrações do banco + publicação do Worker.
 * É o comando a configurar na Cloudflare (Workers → Settings → Build → Deploy command):
 *     npm run deploy
 *
 * Ordem:
 *  1. aplica as migrações pendentes (se o banco já existir), para o código novo
 *     já encontrar as tabelas novas;
 *  2. `wrangler deploy` — compila o front (build.command) e, no primeiro deploy,
 *     cria o banco D1 automaticamente;
 *  3. aplica as migrações de novo (no primeiro deploy é aqui que as tabelas são criadas;
 *     nos demais não há nada pendente).
 */
import { spawnSync } from "node:child_process";

const DB = "gestao-igreja";
const run = (args, { allowFail = false } = {}) => {
  console.log(`\n▶ wrangler ${args.join(" ")}`);
  const r = spawnSync("npx", ["wrangler", ...args], { stdio: "inherit", env: { ...process.env, WRANGLER_SEND_METRICS: "false" } });
  if (r.status !== 0 && !allowFail) process.exit(r.status ?? 1);
  return r.status === 0;
};

if (!run(["d1", "migrations", "apply", DB, "--remote"], { allowFail: true })) {
  console.log("ℹ️  Banco ainda não existe (primeiro deploy) ou migração falhou; nova tentativa após o deploy.");
}
run(["deploy"]);
run(["d1", "migrations", "apply", DB, "--remote"]);
console.log("\n✅ Deploy concluído.");
