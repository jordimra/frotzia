/**
 * Contratos del usuario autenticado y del arranque de sesión: `GET /me`, `PATCH /me/language` y
 * `GET /auth/providers`.
 */
import { z } from "zod";

/** Usuario autenticado (GET /me): sin secretos ni tokens de sesión salvo el CSRF. */
export const meSchema = z.object({
  id: z.string(),
  provider: z.string(),
  name: z.string().nullable(),
  email: z.string().nullable(),
  /** URL del avatar (add-user-avatar); nula si el usuario no tiene (p. ej. login de desarrollo). */
  avatarUrl: z.string().nullable(),
  uiLanguage: z.string(),
  isAdmin: z.boolean(),
  csrfToken: z.string(),
});

export type MeView = z.infer<typeof meSchema>;

/** Métodos de inicio de sesión activos (GET /auth/providers, pública). */
export const authProvidersSchema = z.object({ methods: z.array(z.string()) });

export type AuthProvidersView = z.infer<typeof authProvidersSchema>;

/** Resultado de actualizar el idioma de la interfaz (PATCH /me/language). */
export const uiLanguageResultSchema = z.object({ uiLanguage: z.string() });

export type UiLanguageResult = z.infer<typeof uiLanguageResultSchema>;
