import { Link } from '@tanstack/react-router';
import { Button, Skeleton } from '@zentric/ui';
import { ImageOff, ShoppingBag, Star } from 'lucide-react';
import { useState } from 'react';
import { useHeroProductsQuery } from '../../../core';
import { getProductImageUrl } from '../productImages';

interface CatalogHeroProps {
  onExploreAll?: () => void;
  onSelectCategory?: (categoryId: string) => void;
}

/**
 * Bento Hero Showcase (Dual Bento 8 cols + 4 cols).
 *
 * Muestra exclusivamente las referencias destacadas que devuelve el backend:
 * - Card 1 (8 cols): primera referencia destacada con su precio real.
 * - Card 2 (4 cols): segunda referencia destacada con su precio real.
 *
 * Sin productos ni precios inventados: si el backend no devuelve destacados la
 * sección cae a un estado honesto (carga, error o vacío) en lugar de inventar
 * nombres de producto o cifras de relleno.
 */
export function CatalogHero({ onExploreAll: _onExploreAll }: CatalogHeroProps) {
  const { data, isLoading, isError, refetch } = useHeroProductsQuery();
  const heroProducts = data ?? [];

  const featuredProduct = heroProducts[0];
  const secondaryProduct = heroProducts[1];

  const primaryImageUrl = featuredProduct ? getProductImageUrl(featuredProduct) : '';
  const secondaryImageUrl = secondaryProduct ? getProductImageUrl(secondaryProduct) : '';

  const [primaryImageFailed, setPrimaryImageFailed] = useState(false);
  const [secondaryImageFailed, setSecondaryImageFailed] = useState(false);

  return (
    <section
      id="destacados"
      aria-label="Referencias Destacadas"
      className="relative w-full overflow-hidden pt-0 pb-2 sm:pb-3"
    >
      {/* Estado de carga */}
      {isLoading && !featuredProduct && (
        <div
          className="grid grid-cols-1 items-stretch gap-4 sm:gap-6 lg:grid-cols-12"
          aria-busy="true"
        >
          <div className="min-h-[360px] rounded-2xl border border-zinc-200 bg-white p-5 sm:p-7 lg:col-span-8 lg:min-h-[430px] lg:p-8 dark:border-zinc-800 dark:bg-zinc-900">
            <Skeleton className="mb-4 h-6 w-1/3 rounded-full" />
            <Skeleton className="mb-3 h-10 w-2/3 rounded-lg" />
            <Skeleton className="mb-6 h-4 w-1/2 rounded-md" />
            <Skeleton className="h-10 w-40 rounded-md" />
          </div>
          <div className="min-h-[360px] rounded-xl border border-zinc-200 bg-white p-4 sm:p-6 lg:col-span-4 lg:min-h-[430px] dark:border-zinc-800 dark:bg-zinc-900">
            <Skeleton className="mb-4 h-6 w-24 rounded-full" />
            <Skeleton className="mb-3 h-8 w-3/4 rounded-lg" />
            <Skeleton className="mb-4 h-32 w-full rounded-xl" />
            <Skeleton className="h-10 w-full rounded-md" />
          </div>
        </div>
      )}

      {/* Estado de error */}
      {isError && !featuredProduct && (
        <div
          role="status"
          className="flex min-h-64 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-zinc-300 bg-zinc-50 p-8 text-center dark:border-zinc-800 dark:bg-zinc-900/40"
        >
          <ImageOff className="h-8 w-8 text-zinc-400" aria-hidden="true" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              No pudimos cargar los productos destacados
            </p>
            <p className="text-xs text-zinc-500">
              El catálogo completo sigue disponible abajo.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            pill
            onClick={() => refetch()}
            className="rounded-full"
          >
            Reintentar
          </Button>
        </div>
      )}

      {/* Bento Showcase Dual (solo con referencias reales del backend) */}
      {!isLoading && !isError && featuredProduct && (
        <div className="grid grid-cols-1 items-stretch gap-4 sm:gap-6 lg:grid-cols-12">
          {/* ── Bento Card 1: Banner Editorial Hero ── */}
          <article
            className={`${
              secondaryProduct ? 'lg:col-span-8' : 'lg:col-span-12'
            } relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-zinc-800/80 bg-gradient-to-br from-zinc-950 via-zinc-900 to-zinc-950 p-5 text-white shadow-lg sm:p-7 lg:p-8`}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 -left-24 h-64 w-64 rounded-full bg-emerald-500/15 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-12 -bottom-24 h-64 w-64 rounded-full bg-amber-500/10 blur-3xl"
            />
            <div className="relative grid flex-1 grid-cols-1 items-center gap-5 sm:gap-6 md:grid-cols-12">
              {/* Left Info (7 cols) */}
              <div className="flex h-full flex-col justify-between space-y-3 sm:space-y-4 md:col-span-7">
                <div>
                  <div className="mb-3 inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-white/15 bg-zinc-800/95 px-3 py-1.5 text-[11px] font-medium text-zinc-100 sm:rounded-full">
                    {featuredProduct.category && (
                      <>
                        <span className="max-w-[140px] truncate capitalize">
                          {featuredProduct.category}
                        </span>
                        <span className="text-zinc-500" aria-hidden="true">
                          ·
                        </span>
                      </>
                    )}
                    <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-400">
                      <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-emerald-400" />
                      <span>Destacado Colombia · Envío 24h</span>
                    </span>
                  </div>

                  <Link
                    to="/buyer/catalog/$productId"
                    params={{ productId: featuredProduct.id }}
                    className="group block rounded-lg focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:outline-none"
                  >
                    <h1 className="text-xl leading-tight font-bold tracking-tight text-white transition-colors group-hover:text-emerald-400 sm:text-3xl lg:text-4xl">
                      {featuredProduct.name}
                    </h1>
                    <div className="mt-3 flex flex-wrap items-baseline gap-1.5 sm:mt-4 sm:gap-2">
                      <span className="font-sans text-sm font-semibold text-zinc-400 sm:text-base">
                        $
                      </span>
                      <span className="font-sans text-xl font-bold tracking-tight text-white sm:text-3xl">
                        {Math.round(featuredProduct.price).toLocaleString('es-CO')}
                      </span>
                      <span className="font-sans text-xs font-medium text-zinc-400">
                        COP
                      </span>
                    </div>
                  </Link>

                  {featuredProduct.description && (
                    <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-zinc-300 sm:mt-3 sm:text-sm">
                      {featuredProduct.description}
                    </p>
                  )}

                  {featuredProduct.averageRating !== undefined &&
                  featuredProduct.averageRating > 0 ? (
                    <div className="mt-3 flex items-center gap-1.5 text-xs sm:mt-4">
                      <Star
                        className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-400"
                        aria-hidden="true"
                      />
                      <span className="font-semibold text-white">
                        {featuredProduct.averageRating.toFixed(1)}
                      </span>
                      {(featuredProduct.reviewsCount ?? 0) > 0 && (
                        <span className="text-zinc-400">
                          ({featuredProduct.reviewsCount} opiniones verificadas)
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="mt-3 flex items-center gap-1.5 text-xs text-zinc-400 sm:mt-4">
                      <span>Sin reseñas aún</span>
                    </div>
                  )}
                </div>

                <div className="flex flex-col items-stretch gap-2.5 pt-2 sm:flex-row sm:items-center sm:gap-3">
                  <Link
                    to="/buyer/catalog/$productId"
                    params={{ productId: featuredProduct.id }}
                    className="touch-target inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-md bg-white px-6 text-xs font-semibold text-zinc-950 shadow-sm transition-colors hover:bg-zinc-200"
                  >
                    <ShoppingBag className="h-4 w-4" />
                    <span>Agregar al Carrito</span>
                  </Link>

                  <Link
                    to="/buyer/catalog/$productId"
                    params={{ productId: featuredProduct.id }}
                    className="touch-target inline-flex h-10 cursor-pointer items-center justify-center rounded-md border border-white/15 bg-white/5 px-4 text-xs font-semibold text-zinc-200 transition-colors hover:bg-white/10"
                  >
                    Ficha Técnica
                  </Link>
                </div>
              </div>

              {/* Right Visual Frame (5 cols) */}
              <div className="flex h-52 w-full items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-zinc-950 shadow-2xl sm:h-64 md:col-span-5 md:h-72">
                {primaryImageFailed ? (
                  <div className="flex h-full w-full items-center justify-center text-zinc-600">
                    <ImageOff className="h-8 w-8" aria-hidden="true" />
                  </div>
                ) : (
                  <img
                    src={primaryImageUrl}
                    alt={featuredProduct.name}
                    fetchPriority="high"
                    decoding="async"
                    onError={() => setPrimaryImageFailed(true)}
                    className="h-full w-full object-cover object-center transition-transform duration-500 hover:scale-105"
                  />
                )}
              </div>
            </div>
          </article>

          {/* ── Bento Card 2: Héroe Secundario ── */}
          {secondaryProduct && (
            <article className="flex h-full flex-col justify-between rounded-xl border border-zinc-200 bg-white p-4 shadow-xs transition-all hover:border-zinc-300 sm:p-6 lg:col-span-4 dark:border-zinc-800 dark:bg-zinc-900/60 dark:hover:border-zinc-700">
              <div className="flex flex-1 flex-col justify-between">
                <div>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-md bg-zinc-100 px-2.5 py-0.5 text-[11px] font-medium tracking-wide text-zinc-800 capitalize dark:bg-zinc-800 dark:text-zinc-200">
                      {secondaryProduct.category || 'Destacado'}
                    </span>
                    <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      Stock en Bodega
                    </span>
                  </div>

                  <Link
                    to="/buyer/catalog/$productId"
                    params={{ productId: secondaryProduct.id }}
                    className="group block rounded-lg focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:outline-none"
                  >
                    <h2 className="text-xl font-bold tracking-tight text-zinc-900 transition-colors group-hover:text-emerald-600 dark:text-white dark:group-hover:text-emerald-400">
                      {secondaryProduct.name}
                    </h2>
                    <div className="mt-3 flex items-baseline gap-1 sm:gap-1.5">
                      <span className="font-sans text-xs font-semibold text-zinc-500 sm:text-sm dark:text-zinc-400">
                        $
                      </span>
                      <span className="font-sans text-xl font-bold tracking-tight text-zinc-950 dark:text-white">
                        {Math.round(secondaryProduct.price).toLocaleString('es-CO')}
                      </span>
                      <span className="ml-0.5 font-sans text-xs font-medium text-zinc-600 dark:text-zinc-400">
                        COP
                      </span>
                    </div>
                  </Link>

                  {secondaryProduct.description && (
                    <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                      {secondaryProduct.description}
                    </p>
                  )}

                  {secondaryProduct.averageRating !== undefined &&
                  secondaryProduct.averageRating > 0 ? (
                    <div className="mt-2.5 flex items-center gap-1.5 text-xs">
                      <Star
                        className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-400"
                        aria-hidden="true"
                      />
                      <span className="font-semibold text-zinc-900 dark:text-white">
                        {secondaryProduct.averageRating.toFixed(1)}
                      </span>
                      {(secondaryProduct.reviewsCount ?? 0) > 0 && (
                        <span className="text-zinc-600 dark:text-zinc-400">
                          ({secondaryProduct.reviewsCount} opiniones)
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="mt-2.5 flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                      <span>Sin reseñas aún</span>
                    </div>
                  )}
                </div>

                <div className="relative my-3 flex h-36 w-full items-center justify-center overflow-hidden rounded-lg border border-zinc-200 bg-white sm:my-4 sm:h-40 dark:border-zinc-800 dark:bg-zinc-950">
                  {secondaryImageFailed ? (
                    <div className="flex h-full w-full items-center justify-center text-zinc-300 dark:text-zinc-700">
                      <ImageOff className="h-8 w-8" aria-hidden="true" />
                    </div>
                  ) : (
                    <img
                      src={secondaryImageUrl}
                      alt={secondaryProduct.name}
                      onError={() => setSecondaryImageFailed(true)}
                      className="h-full w-full object-cover object-center transition-transform duration-300 hover:scale-105"
                    />
                  )}
                </div>
              </div>

              <Link
                to="/buyer/catalog/$productId"
                params={{ productId: secondaryProduct.id }}
                className="mt-auto inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-zinc-900 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
              >
                <ShoppingBag className="h-4 w-4 shrink-0" />
                <span>Agregar al Carrito</span>
              </Link>
            </article>
          )}
        </div>
      )}
    </section>
  );
}
