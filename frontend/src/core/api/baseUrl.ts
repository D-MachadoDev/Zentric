const DEFAULT_BASE_URL = 'http://localhost:15433';

/**
 * Elimina barras finales de una URL sin expresiones regulares con cuantificadores
 * susceptibles de backtracking superlineal.
 */
export function trimTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url.charCodeAt(end - 1) === 47) {
    end -= 1;
  }
  return end === url.length ? url : url.slice(0, end);
}

/**
 * Resuelve la URL base del backend en orden de prioridad:
 * 1. `customBaseUrl` explícito (pruebas o inyección)
 * 2. `window.__ZENTRIC_API_BASE_URL__` (runtime override)
 * 3. `VITE_API_BASE_URL` o fallback de desarrollo (`http://localhost:15433`)
 */
export function resolveApiBaseUrl(customBaseUrl?: string): string {
  if (customBaseUrl !== undefined) {
    return trimTrailingSlashes(customBaseUrl);
  }
  if (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { __ZENTRIC_API_BASE_URL__?: string })
      .__ZENTRIC_API_BASE_URL__ === 'string'
  ) {
    return trimTrailingSlashes(
      (window as unknown as { __ZENTRIC_API_BASE_URL__: string })
        .__ZENTRIC_API_BASE_URL__,
    );
  }
  const env = (import.meta as { env?: Record<string, string | undefined> }).env;
  return trimTrailingSlashes(env?.VITE_API_BASE_URL ?? DEFAULT_BASE_URL);
}
