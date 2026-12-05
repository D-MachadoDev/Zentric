import { describe, expect, it } from 'vitest';
import { HttpClient } from '../HttpClient';
import { MemorySessionAdapter } from '../../session/MemorySessionAdapter';
import { ProblemDetailsError } from '../../types';

/**
 * Crea un fetch falso que respeta `init.signal` (tanto `AbortSignal.timeout` como
 * un `AbortController` externo) y rechaza en cuanto la señal se aborta.
 */
function createSignalAwareDelayedFetch(
  delaysMs: number[],
  responder: (attempt: number) => Response | Error,
) {
  const signals: AbortSignal[] = [];
  let attempt = 0;

  const fetchImpl = ((_url: string, init?: RequestInit) => {
    const currentAttempt = attempt;
    attempt += 1;
    const signal = init?.signal;
    if (signal) signals.push(signal);

    return new Promise<Response>((resolve, reject) => {
      if (signal?.aborted) {
        reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
        return;
      }

      const delay = delaysMs[currentAttempt] ?? delaysMs[delaysMs.length - 1] ?? 0;
      const timer = setTimeout(() => {
        const outcome = responder(currentAttempt);
        if (outcome instanceof Error) {
          reject(outcome);
        } else {
          resolve(outcome);
        }
      }, delay);

      signal?.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
        },
        { once: true },
      );
    });
  }) as typeof fetch;

  return { fetchImpl, signals, getAttempts: () => attempt };
}

describe('HttpClient — timeouts reales con AbortSignal, abortos externos y reintentos', () => {
  const BASE_URL = 'http://api.zentric.test';

  it('reintenta una petición GET con una nueva ventana AbortSignal.timeout si el primer intento excede timeoutMs', async () => {
    const session = new MemorySessionAdapter();
    session.setAccessToken('tok-timeout');

    // Intento 0 demora 120ms (> timeoutMs: 30) y aborta; intento 1 responde en 5ms (< 30ms)
    const { fetchImpl, signals, getAttempts } = createSignalAwareDelayedFetch(
      [120, 5],
      () => new Response(JSON.stringify({ id: 'ord-recuperado' }), { status: 200 }),
    );

    const client = new HttpClient({
      session,
      baseUrl: BASE_URL,
      fetchImpl,
      timeoutMs: 30,
    });

    const result = await client.getOrderById('ord-recuperado');

    expect(result).toEqual({ id: 'ord-recuperado' });
    expect(getAttempts()).toBe(2);
    expect(signals).toHaveLength(2);
    // El primer signal debió expirar y el segundo nació fresco sin estar abortado
    expect(signals[0]!.aborted).toBe(true);
    expect(signals[1]!.aborted).toBe(false);
  });

  it('rechaza con ProblemDetailsError status 0 tras agotar el reintento GET cuando ambos intentos exceden timeoutMs', async () => {
    const session = new MemorySessionAdapter();
    const { fetchImpl, getAttempts } = createSignalAwareDelayedFetch(
      [120, 120],
      () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );

    const client = new HttpClient({
      session,
      baseUrl: BASE_URL,
      fetchImpl,
      timeoutMs: 30,
    });

    await expect(client.getProductById('prod-lento')).rejects.toMatchObject({
      name: 'ProblemDetailsError',
      status: 0,
      title: 'Error de conexión',
      detail: 'No se pudo contactar con el servidor.',
    });
    expect(getAttempts()).toBe(2);
  });

  it('no reintenta operaciones POST cuando superan timeoutMs y rechaza de inmediato con status 0', async () => {
    const session = new MemorySessionAdapter();
    session.setAccessToken('tok-post');

    const { fetchImpl, getAttempts } = createSignalAwareDelayedFetch(
      [120],
      () => new Response(null, { status: 200 }),
    );

    const client = new HttpClient({
      session,
      baseUrl: BASE_URL,
      fetchImpl,
      timeoutMs: 30,
    });

    await expect(client.checkoutOrder('ord-1')).rejects.toMatchObject({
      status: 0,
      title: 'Error de conexión',
    });
    expect(getAttempts()).toBe(1);
  });

  it('repropaga de inmediato cuando el AbortController externo ya está abortado antes de enviar GET', async () => {
    const session = new MemorySessionAdapter();
    const controller = new AbortController();
    controller.abort();

    const { fetchImpl, getAttempts } = createSignalAwareDelayedFetch(
      [5],
      () => new Response(JSON.stringify([]), { status: 200 }),
    );

    const client = new HttpClient({
      session,
      baseUrl: BASE_URL,
      fetchImpl,
      timeoutMs: 500,
    });

    await expect(client.getCurrentUser(controller.signal)).rejects.toThrow();
    expect(getAttempts()).toBe(1);
  });

  it('aborta en vuelo sin reintentar ni convertir a status 0 cuando el llamante cancela con razón personalizada', async () => {
    const session = new MemorySessionAdapter();
    const controller = new AbortController();
    const customReason = new Error('Cancelación manual por navegación del usuario');

    const { fetchImpl, getAttempts } = createSignalAwareDelayedFetch(
      [150],
      () =>
        new Response(JSON.stringify({ items: [], page: 0, size: 20, totalItems: 0 }), {
          status: 200,
        }),
    );

    const client = new HttpClient({
      session,
      baseUrl: BASE_URL,
      fetchImpl,
      timeoutMs: 1000,
    });

    const promise = client.listProductsPaged({ page: 1, size: 12 }, controller.signal);
    setTimeout(() => controller.abort(customReason), 10);

    await expect(promise).rejects.toBe(customReason);
    expect(getAttempts()).toBe(1);
  });

  it('reintenta una sola vez en GET ante error transitorio de red y propaga status 0 si persiste', async () => {
    const session = new MemorySessionAdapter();
    const { fetchImpl: recoverFetch, getAttempts: recoverAttempts } =
      createSignalAwareDelayedFetch([0, 0], (attempt) =>
        attempt === 0
          ? new TypeError('Failed to fetch')
          : new Response(JSON.stringify([]), { status: 200 }),
      );

    const recoveringClient = new HttpClient({
      session,
      baseUrl: BASE_URL,
      fetchImpl: recoverFetch,
      timeoutMs: 500,
    });

    expect(await recoveringClient.listCategories()).toEqual([]);
    expect(recoverAttempts()).toBe(2);

    const { fetchImpl: failingFetch, getAttempts: failAttempts } =
      createSignalAwareDelayedFetch([0, 0], () => new TypeError('Failed to fetch'));

    const failingClient = new HttpClient({
      session,
      baseUrl: BASE_URL,
      fetchImpl: failingFetch,
      timeoutMs: 500,
    });

    let captured: unknown;
    try {
      await failingClient.listCategories();
    } catch (err) {
      captured = err;
    }
    expect(captured).toBeInstanceOf(ProblemDetailsError);
    expect((captured as ProblemDetailsError).status).toBe(0);
    expect(failAttempts()).toBe(2);
  });
});
