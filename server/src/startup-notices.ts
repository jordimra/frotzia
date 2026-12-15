import type { AppConfig } from "./config.js";

/**
 * Avisos que el servidor registra al arrancar según la configuración activa (runtime-config, 3.2).
 * No son errores: el arranque continúa.
 */
export function startupNotices(config: AppConfig): string[] {
  const notices: string[] = [];
  if (config.llm === null) {
    notices.push(
      "LLM no configurado: traducción de entrada y estilización desactivadas; los turnos se entregan en crudo (RAW) con aviso.",
    );
  }
  if (config.devLogin) {
    notices.push("DEV_LOGIN activo: inicio de sesión sin proveedor (solo desarrollo).");
  }
  if (config.e2eFakeProviders) {
    notices.push("E2E_FAKE_PROVIDERS activo: OAuth simulado (no usar en producción).");
  }
  return notices;
}
