/**
 * Cuerpo de error HTTP estándar (add-shared-api-contracts): código identificable `error`, mensaje
 * humano opcional y motivo de cupo opcional (`limit`). El cliente solo lee `error` (lo expone como
 * `ApiError.code`); el resto es para pantalla y diagnóstico.
 */
import { z } from "zod";

export const errorBodySchema = z.object({
  error: z.string(),
  message: z.string().optional(),
  /** Motivo del cupo agotado (`llm_limited`): `rate_limited` o `budget_exhausted`. */
  limit: z.string().optional(),
});

export type ErrorBody = z.infer<typeof errorBodySchema>;
