import { afterEach, describe, expect, it } from 'vitest';
import { resolveApiBaseUrl, trimTrailingSlashes } from '../baseUrl';

describe('trimTrailingSlashes', () => {
  it('devuelve la cadena sin cambios cuando no termina en barra', () => {
    expect(trimTrailingSlashes('https://api.zentric.co')).toBe('https://api.zentric.co');
  });

  it('elimina una o múltiples barras finales', () => {
    expect(trimTrailingSlashes('https://api.zentric.co/')).toBe('https://api.zentric.co');
    expect(trimTrailingSlashes('https://api.zentric.co///')).toBe(
      'https://api.zentric.co',
    );
  });

  it('tolera cadena vacía o solo barras', () => {
    expect(trimTrailingSlashes('')).toBe('');
    expect(trimTrailingSlashes('///')).toBe('');
  });
});

describe('resolveApiBaseUrl', () => {
  const win = window as unknown as { __ZENTRIC_API_BASE_URL__?: string };
  const originalRuntimeUrl = win.__ZENTRIC_API_BASE_URL__;

  afterEach(() => {
    if (originalRuntimeUrl === undefined) {
      delete win.__ZENTRIC_API_BASE_URL__;
    } else {
      win.__ZENTRIC_API_BASE_URL__ = originalRuntimeUrl;
    }
  });

  it('prioriza customBaseUrl y normaliza barras finales', () => {
    win.__ZENTRIC_API_BASE_URL__ = 'https://runtime.example///';
    expect(resolveApiBaseUrl('https://custom.example///')).toBe('https://custom.example');
  });

  it('usa window.__ZENTRIC_API_BASE_URL__ cuando no se pasa customBaseUrl', () => {
    win.__ZENTRIC_API_BASE_URL__ = 'https://runtime.example//';
    expect(resolveApiBaseUrl()).toBe('https://runtime.example');
  });
});
