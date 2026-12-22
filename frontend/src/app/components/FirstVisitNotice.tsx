import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

/** Optional liveness probe; it never gates the route or retries user actions. */
export function FirstVisitNotice({ path }: { path: string }) {
  const active = path === '/buyer' || path === '/login';
  const [dismissed, setDismissed] = useState(false);

  if (!active || dismissed) return null;
  return <HealthProbe onDismiss={() => setDismissed(true)} />;
}

function HealthProbe({ onDismiss }: { onDismiss: () => void }) {
  const [delayed, setDelayed] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDelayed(true), 2_000);
    return () => window.clearTimeout(timer);
  }, []);

  const health = useQuery({
    queryKey: ['first-visit-health'],
    enabled: typeof window !== 'undefined',
    queryFn: async ({ signal }) => {
      const controller = new AbortController();
      const cancel = () => controller.abort();
      if (signal.aborted) cancel();
      signal.addEventListener('abort', cancel, { once: true });
      const timeout = window.setTimeout(cancel, 30_000);
      try {
        const response = await fetch('/health', {
          method: 'GET',
          cache: 'no-store',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          signal: controller.signal,
        });
        if (!response.ok) {
          throw Object.assign(new Error('Health check failed'), {
            status: response.status,
          });
        }
        return true;
      } finally {
        window.clearTimeout(timeout);
        signal.removeEventListener('abort', cancel);
      }
    },
    staleTime: Number.POSITIVE_INFINITY,
    retryOnMount: false,
    refetchOnWindowFocus: false,
    retry: (count, error) => {
      const status = (error as { status?: number }).status;
      return !(typeof status === 'number' && status >= 400 && status < 500) && count < 2;
    },
    retryDelay: (attempt) => Math.min(1_000 * 2 ** attempt, 4_000),
  });

  if (!delayed || health.isSuccess) return null;

  return (
    <aside
      role="status"
      aria-live="polite"
      className="border-border bg-surface text-foreground fixed right-4 bottom-4 left-4 z-50 max-w-sm rounded-xl border p-4 shadow-lg sm:right-auto"
    >
      <p className="text-sm font-medium">
        {health.isError
          ? 'La conexión aún no responde. Puedes seguir navegando.'
          : 'Estamos conectando con la tienda. Puedes seguir navegando.'}
      </p>
      <div className="mt-3 flex gap-3 text-sm">
        {health.isError && (
          <button
            type="button"
            className="text-brand underline"
            disabled={health.isFetching}
            onClick={() => void health.refetch()}
          >
            Reintentar conexión
          </button>
        )}
        <button type="button" className="text-foreground underline" onClick={onDismiss}>
          Seguir sin esperar
        </button>
      </div>
    </aside>
  );
}
