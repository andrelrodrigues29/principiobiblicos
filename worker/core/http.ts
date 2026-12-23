import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { Context } from "hono";
import type { z } from "zod";

/** Erro de API com mensagem pronta para exibir ao usuário. */
export class ApiError extends HTTPException {
  constructor(
    status: ContentfulStatusCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(status, { message });
  }
}

export const badRequest = (msg: string, details?: unknown) => new ApiError(400, msg, details);
export const unauthorized = (msg = "Faça login para continuar.") => new ApiError(401, msg);
export const forbidden = (msg = "Você não tem permissão para esta ação.") => new ApiError(403, msg);
export const notFound = (msg = "Registro não encontrado.") => new ApiError(404, msg);
export const conflict = (msg: string) => new ApiError(409, msg);

/** Lê e valida o corpo JSON com um schema zod. */
export async function parseJson<T extends z.ZodType>(c: Context, schema: T): Promise<z.infer<T>> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw badRequest("Corpo da requisição inválido (JSON esperado).");
  }
  return parseWith(schema, raw);
}

export function parseWith<T extends z.ZodType>(schema: T, raw: unknown): z.infer<T> {
  const result = schema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
    throw badRequest(issues[0]?.message ?? "Dados inválidos.", issues);
  }
  return result.data;
}

export function parseId(value: string | undefined): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw badRequest("ID inválido.");
  return n;
}

/** Converte colunas 0/1 do SQLite para boolean. */
export function bools<T extends Record<string, unknown>>(row: T, keys: (keyof T)[]): T {
  const out = { ...row };
  for (const k of keys) (out as Record<string, unknown>)[k as string] = Boolean(row[k]);
  return out;
}

export function isUniqueViolation(err: unknown): boolean {
  return err instanceof Error && /UNIQUE constraint failed/i.test(err.message);
}

export function isForeignKeyViolation(err: unknown): boolean {
  return err instanceof Error && /FOREIGN KEY constraint failed/i.test(err.message);
}
