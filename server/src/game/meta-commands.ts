/**
 * Reconocimiento de meta-comandos (6.6). Función pura: se aplica antes de cualquier traducción y
 * nunca envía el texto a dfrotz ni al LLM. El texto completo (sin distinguir mayúsculas ni
 * espacios exteriores) debe coincidir con un comando o alias.
 */
export type MetaCommand = "save" | "undo" | "restart";

const ALIASES: Readonly<Record<string, MetaCommand>> = {
  "/guardar": "save",
  "/save": "save",
  "/deshacer": "undo",
  "/undo": "undo",
  "/reiniciar": "restart",
  "/restart": "restart",
};

export type MetaParse =
  | { readonly kind: "none" }
  | { readonly kind: "meta"; readonly command: MetaCommand }
  | { readonly kind: "unknown" };

export function parseMetaCommand(input: string): MetaParse {
  const text = input.trim().toLowerCase();
  if (!text.startsWith("/")) return { kind: "none" };
  const command = ALIASES[text];
  return command ? { kind: "meta", command } : { kind: "unknown" };
}

export const META_COMMAND_HELP = "Comandos disponibles: /guardar, /deshacer, /reiniciar.";
