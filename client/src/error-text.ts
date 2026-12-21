import { ApiError } from "./api.js";
import type { Dict } from "./i18n.js";

/**
 * ApiError → texto para el usuario: busca el código del error en el mapa dado (código → mensaje
 * localizado); si no está (o el error no es un ApiError), cae al mensaje genérico
 * (`errorGeneric`). Cada diálogo aporta su mapa, conservando los mensajes por locale
 * (centralize-client-ui-boilerplate).
 */
export function apiErrorText(dict: Dict, err: unknown, messages: Record<string, string>): string {
  if (err instanceof ApiError) {
    const text = messages[err.code];
    if (text !== undefined) return text;
  }
  return dict.errorGeneric;
}
