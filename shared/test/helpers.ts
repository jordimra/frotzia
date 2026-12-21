/**
 * Ayudas de los tests de paridad de esquemas (add-shared-api-contracts, tarea 1.2): cada esquema
 * tiene una muestra válida y casos de rechazo (campo requerido ausente, tipo o enum erróneo).
 */
import { expect } from "vitest";

/** Contrato mínimo de un esquema Zod para los tests de paridad. */
export interface Parsable {
  safeParse(value: unknown): { success: boolean };
}

/**
 * Paridad básica: la muestra válida pasa y cada campo requerido ausente se rechaza. Los casos de
 * rechazo adicionales (tipos y enum erróneos) los añade cada fichero con `expectRejects`.
 */
export function expectParity(
  schema: Parsable,
  valid: object,
  requiredKeys: readonly string[],
): void {
  expect(schema.safeParse(valid).success, "muestra válida").toBe(true);
  for (const key of requiredKeys) {
    const missing: Record<string, unknown> = { ...valid };
    delete missing[key];
    expect(schema.safeParse(missing).success, `rechaza sin el campo requerido "${key}"`).toBe(
      false,
    );
  }
}

/** Una muestra inválida debe rechazarse; `label` identifica el caso en el fallo. */
export function expectRejects(schema: Parsable, invalid: unknown, label: string): void {
  expect(schema.safeParse(invalid).success, label).toBe(false);
}

/** Una muestra válida debe aceptarse; `label` identifica el caso en el fallo. */
export function expectAccepts(schema: Parsable, valid: unknown, label: string): void {
  expect(schema.safeParse(valid).success, label).toBe(true);
}
