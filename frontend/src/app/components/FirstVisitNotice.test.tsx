import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FirstVisitNotice } from './FirstVisitNotice';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function renderNotice(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={client}>
      <FirstVisitNotice path={path} />
    </QueryClientProvider>,
  );
  return {
    ...view,
    navigate: (nextPath: string) =>
      view.rerender(
        <QueryClientProvider client={client}>
          <FirstVisitNotice path={nextPath} />
        </QueryClientProvider>,
      ),
  };
}

describe('FirstVisitNotice', () => {
  it('starts a public health read on buyer entry and shows a dismissible delayed status', async () => {
    vi.useFakeTimers();
    const request = vi.fn(() => new Promise<Response>(() => {}));
    vi.stubGlobal('fetch', request);
    renderNotice('/buyer');
    expect(request).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    await act(async () => vi.advanceTimersByTimeAsync(2500));
    expect(screen.getByRole('status')).toHaveTextContent('conectando');
    expect(request).toHaveBeenCalledWith(
      '/health',
      expect.objectContaining({ method: 'GET', cache: 'no-store', credentials: 'omit' }),
    );
  });

  it('does not probe unrelated routes', () => {
    const request = vi.fn();
    vi.stubGlobal('fetch', request);
    renderNotice('/seller');
    expect(request).not.toHaveBeenCalled();
  });

  it('stays hidden when health responds before the delay', async () => {
    vi.useFakeTimers();
    const request = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', request);
    renderNotice('/login');
    await act(async () => vi.advanceTimersByTimeAsync(2_500));
    expect(request).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('deduplicates the same health read across two entry observers', async () => {
    const request = vi.fn(() => new Promise<Response>(() => {}));
    vi.stubGlobal('fetch', request);
    const client = new QueryClient();
    render(
      <QueryClientProvider client={client}>
        <FirstVisitNotice path="/buyer" />
        <FirstVisitNotice path="/login" />
      </QueryClientProvider>,
    );
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('does not retry a 4xx and lets the visitor retry health manually', async () => {
    vi.useFakeTimers();
    const request = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', request);
    renderNotice('/buyer');
    await act(async () => vi.advanceTimersByTimeAsync(2_500));
    expect(request).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveTextContent('no responde');
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Reintentar conexión' })),
    );
    await act(async () => vi.advanceTimersByTimeAsync(1));
    expect(request).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('bounds automatic retries when health remains unavailable', async () => {
    vi.useFakeTimers();
    const request = vi.fn().mockResolvedValue(new Response(null, { status: 503 }));
    vi.stubGlobal('fetch', request);
    renderNotice('/buyer');
    await act(async () => vi.advanceTimersByTimeAsync(8_000));
    expect(request).toHaveBeenCalledTimes(3);
    expect(screen.getByRole('status')).toHaveTextContent('no responde');
  });

  it('keeps a slow startup pending and bounds a stalled read without user action', async () => {
    vi.useFakeTimers();
    const request = vi.fn(
      (_url: string, options: RequestInit) =>
        new Promise<Response>((resolve, reject) => {
          options.signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          );
          window.setTimeout(() => resolve(new Response(null, { status: 200 })), 40_000);
        }),
    );
    vi.stubGlobal('fetch', request);
    renderNotice('/buyer');
    await act(async () => vi.advanceTimersByTimeAsync(15_000));
    expect(request).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveTextContent('conectando');
    await act(async () => vi.advanceTimersByTimeAsync(80_000));
    expect(request).toHaveBeenCalledTimes(3);
    expect(screen.getByRole('status')).toHaveTextContent('no responde');
  });

  it('does not send two manual retries for a double click', async () => {
    vi.useFakeTimers();
    const request = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockImplementation(() => new Promise<Response>(() => {}));
    vi.stubGlobal('fetch', request);
    renderNotice('/buyer');
    await act(async () => vi.advanceTimersByTimeAsync(2_500));
    const retry = screen.getByRole('button', { name: 'Reintentar conexión' });
    fireEvent.click(retry);
    fireEvent.click(retry);
    await act(async () => vi.advanceTimersByTimeAsync(1));
    expect(request).toHaveBeenCalledTimes(2);
  });

  it.each([
    { status: 403, expectedCalls: 1 },
    { status: 503, expectedCalls: 3 },
  ])(
    'does not restart a failed $status probe after returning to buyer',
    async ({ status, expectedCalls }) => {
      vi.useFakeTimers();
      const request = vi.fn().mockResolvedValue(new Response(null, { status }));
      vi.stubGlobal('fetch', request);
      const view = renderNotice('/buyer');
      await act(async () => vi.advanceTimersByTimeAsync(8_000));
      expect(request).toHaveBeenCalledTimes(expectedCalls);
      view.navigate('/buyer/cart');
      view.navigate('/buyer');
      await act(async () => vi.advanceTimersByTimeAsync(8_000));
      expect(request).toHaveBeenCalledTimes(expectedCalls);
    },
  );

  it('lets the visitor dismiss the wait while the health check is pending', async () => {
    vi.useFakeTimers();
    const request = vi.fn(() => new Promise<Response>(() => {}));
    vi.stubGlobal('fetch', request);
    renderNotice('/buyer');
    await act(async () => vi.advanceTimersByTimeAsync(2_500));
    const signal = (request.mock.calls[0] as unknown as [string, RequestInit])[1].signal;
    fireEvent.click(screen.getByRole('button', { name: 'Seguir sin esperar' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(request).toHaveBeenCalledTimes(1);
    expect(signal?.aborted).toBe(true);
  });

  it('cancels an unfinished probe when the entry unmounts', () => {
    const request = vi.fn(() => new Promise<Response>(() => {}));
    vi.stubGlobal('fetch', request);
    const view = renderNotice('/login');
    const signal = (request.mock.calls[0] as unknown as [string, RequestInit])[1].signal;
    view.unmount();
    expect(signal?.aborted).toBe(true);
  });
});
