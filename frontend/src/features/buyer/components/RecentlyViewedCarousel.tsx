import { Button, Skeleton } from '@zentric/ui';
import { ArrowRight, Clock } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Product } from '../../../core';
import { getDefaultSession, useRecentlyViewedQuery } from '../../../core';
import { getRecentlyViewedProducts } from '../productImages';
import { ProductRailCard } from './ProductRailCard';

interface RecentlyViewedCarouselProps {
  title?: string;
  maxItems?: number;
}

const SCROLL_STEP_PX = 320;

/**
 * Banda de productos vistos recientemente.
 *
 * Una sola fuente de verdad por visitante: con sesión manda el historial del
 * backend (aislado por usuario); como invitado se usa el historial local que
 * ya guardaba la ficha. Reutiliza `ProductRailCard` para no inventar una
 * tarjeta paralela, y no pinta contenedores propios porque vive dentro de la
 * página, que ya aporta el ancho y el ritmo vertical.
 */
export function RecentlyViewedCarousel({
  title = 'Vistos Recientemente por Ti',
  maxItems = 10,
}: RecentlyViewedCarouselProps) {
  const hasActiveSession = Boolean(getDefaultSession()?.getAccessToken() ?? null);
  const { data, isLoading, isError, refetch } = useRecentlyViewedQuery(
    maxItems,
    undefined,
    {
      enabled: hasActiveSession,
    },
  );
  const localHistory = useMemo(() => getRecentlyViewedProducts(), []);

  // Con sesion el historial es del backend. Si la API falla se muestra el error
  // y nunca el historial local: hacerlo pasar por datos reales confunde y, con
  // el servidor caido, dejaria la banda como lo unico "vivo" de la pagina.
  const products = useMemo<Product[]>(() => {
    if (!hasActiveSession) return localHistory.slice(0, maxItems);
    if (isError || !data) return [];
    return data.slice(0, maxItems);
  }, [data, hasActiveSession, isError, localHistory, maxItems]);

  const railRef = useRef<HTMLUListElement>(null);
  const [scrollBounds, setScrollBounds] = useState({
    left: false,
    right: false,
    overflow: false,
  });
  const hasProducts = products.length > 0;
  useEffect(() => {
    if (!hasProducts) return;
    const rail = railRef.current;
    if (!rail) return;
    const update = () =>
      setScrollBounds({
        left: rail.scrollLeft > 1,
        right: rail.scrollLeft + rail.clientWidth < rail.scrollWidth - 1,
        overflow: rail.scrollWidth > rail.clientWidth + 1,
      });
    update();
    rail.addEventListener('scroll', update);
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(rail);
    return () => {
      rail.removeEventListener('scroll', update);
      observer?.disconnect();
    };
  }, [hasProducts]);
  const scrollStep = (direction: -1 | 1) => {
    railRef.current?.scrollBy({ left: direction * SCROLL_STEP_PX, behavior: 'smooth' });
  };

  if (!isLoading && !isError && !hasProducts) {
    return null;
  }

  return (
    <section aria-label={title} className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Clock className="text-brand h-5 w-5" aria-hidden="true" />
          <h2 className="text-foreground text-lg font-bold sm:text-xl">{title}</h2>
        </div>
        {hasProducts && scrollBounds.overflow && (
          <div className="hidden items-center gap-2 sm:flex">
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              className="rounded-full"
              aria-label="Desplazar a la izquierda"
              disabled={!scrollBounds.left}
              onClick={() => scrollStep(-1)}
            >
              <ArrowRight className="h-4 w-4 rotate-180" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              className="rounded-full"
              aria-label="Desplazar a la derecha"
              disabled={!scrollBounds.right}
              onClick={() => scrollStep(1)}
            >
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        )}
      </div>

      {isLoading && !hasProducts ? (
        <div
          className="flex gap-4 overflow-hidden"
          role="status"
          aria-busy="true"
          aria-label="Cargando historial"
        >
          {Array.from(
            { length: 4 },
            (_, index) => `recently-viewed-skeleton-${index}`,
          ).map((key) => (
            <Skeleton
              key={key}
              className="bg-surface-muted h-80 w-72 shrink-0 rounded-none sm:w-80"
            />
          ))}
        </div>
      ) : hasProducts ? (
        <ul
          ref={railRef}
          aria-label={title}
          className="flex scrollbar-none list-none gap-4 overflow-x-auto pb-2"
        >
          {products.map((product) => (
            <li key={product.id} className="shrink-0">
              <ProductRailCard product={product} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="border-border bg-surface-muted/30 flex items-start gap-3.5 rounded-none border border-dashed p-5">
          <Clock
            className="text-foreground-subtle mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <div className="space-y-1.5">
            <p className="text-foreground text-sm font-medium">
              {isError ? 'No pudimos cargar tu historial' : 'Aún no has visto productos'}
            </p>
            <p className="text-foreground-muted text-xs">
              {isError
                ? 'El resto del catálogo sigue disponible más abajo.'
                : 'Los productos que visites aparecerán aquí para que los encuentres rápido.'}
            </p>
            {isError && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                pill
                onClick={() => refetch()}
                className="rounded-full text-xs"
              >
                Reintentar
              </Button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
