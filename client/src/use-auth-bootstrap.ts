/**
 * Arranque de autenticación (decompose-app-component): carga de la sesión, detección de
 * servidor caído, métodos de login disponibles y lectura única de ?authError= desde la URL.
 */
import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { api, ApiError, setCsrfToken, type Me } from "./api.js";
import type { Dict } from "./i18n.js";

/** Códigos que el servidor devuelve en ?authError= tras un fallo del login (add-local-dev-onboarding). */
export function authErrorText(code: string | null, dict: Dict): string | null {
  switch (code) {
    case "invalid_state":
      return dict.authErrorInvalidState;
    case "provider_error":
      return dict.authErrorProviderError;
    case "provider_disabled":
      return dict.authErrorProviderDisabled;
    default:
      return null;
  }
}

/** Lee ?authError= una sola vez y lo retira de la URL para que no vuelva a mostrarse al recargar. */
function takeAuthErrorFromUrl(): string | null {
  const url = new URL(window.location.href);
  const code = url.searchParams.get("authError");
  if (code !== null) {
    url.searchParams.delete("authError");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }
  return code;
}

export interface AuthBootstrap {
  /** undefined: cargando; null: sin sesión. */
  readonly me: Me | null | undefined;
  readonly setMe: Dispatch<SetStateAction<Me | null | undefined>>;
  readonly serverDown: boolean;
  readonly setServerDown: Dispatch<SetStateAction<boolean>>;
  readonly loginMethods: readonly string[] | null;
  readonly setLoginMethods: Dispatch<SetStateAction<readonly string[] | null>>;
  readonly authError: string | null;
  readonly bootstrap: () => Promise<void>;
}

export function useAuthBootstrap(): AuthBootstrap {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [serverDown, setServerDown] = useState(false);
  const [loginMethods, setLoginMethods] = useState<readonly string[] | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  /** Carga la sesión; sin sesión (401) pide los métodos de login; cualquier otro fallo es servidor caído. */
  const bootstrap = useCallback(async (): Promise<void> => {
    setServerDown(false);
    try {
      const m = await api.me();
      setCsrfToken(m.csrfToken);
      setMe(m);
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) {
        setServerDown(true);
        return;
      }
      setMe(null);
      try {
        const res = await api.authProviders();
        setLoginMethods(res.methods);
      } catch {
        setServerDown(true);
      }
    }
  }, []);

  useEffect(() => {
    setAuthError(takeAuthErrorFromUrl());
    void bootstrap();
  }, [bootstrap]);

  return {
    me,
    setMe,
    serverDown,
    setServerDown,
    loginMethods,
    setLoginMethods,
    authError,
    bootstrap,
  };
}
