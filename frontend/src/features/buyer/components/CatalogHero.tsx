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
          className="grid grid-cols-1 items-stretch gap-3.5 sm:gap-4 lg:grid-cols-12"
          aria-busy="true"
        >
          <div className="border-border bg-surface flex min-h-[210px] items-center justify-between gap-6 rounded-2xl border p-5 sm:p-6 lg:col-span-8">
            <div className="flex-1 space-y-3">
              <Skeleton className="h-5 w-32 rounded-full" />
              <Skeleton className="h-8 w-3/4 rounded-lg" />
              <Skeleton className="h-4 w-1/2 rounded-md" />
              <Skeleton className="h-9 w-36 rounded-md" />
            </div>
            <Skeleton className="hidden h-44 w-56 shrink-0 rounded-xl md:block" />
          </div>
          <div className="border-border bg-surface flex min-h-[210px] flex-col justify-between rounded-2xl border p-5 lg:col-span-4">
            <Skeleton className="h-5 w-24 rounded-full" />
            <div className="flex items-center gap-4">
              <div className="flex-1 space-y-2">
                <Skeleton className="h-5 w-full rounded-md" />
                <Skeleton className="h-6 w-28 rounded-md" />
              </div>
              <Skeleton className="size-24 shrink-0 rounded-xl" />
            </div>
            <Skeleton className="h-9 w-full rounded-md" />
          </div>
        </div>
      )}

      {/* Estado de error */}
      {isError && !featuredProduct && (
        <div
          role="alert"
          className="border-border bg-surface-muted/40 flex min-h-40 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed p-6 text-center"
        >
          <ImageOff className="text-foreground-muted h-7 w-7" aria-hidden="true" />
          <div className="space-y-1">
            <p className="text-foreground text-sm font-semibold">
              No pudimos cargar los productos destacados
            </p>
            <p className="text-foreground-muted text-xs">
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

      {/* Showcase Editorial de Marketplace (compacto para mostrar el catálogo arriba del pliegue) */}
      {!isLoading && !isError && featuredProduct && (
        <div className="grid grid-cols-1 items-stretch gap-3.5 sm:gap-4 lg:grid-cols-12">
          {/* ── Card Principal (8 cols): Limpia, legible, alto balanceado ── */}
          <article
            className={`${
              secondaryProduct ? 'lg:col-span-8' : 'lg:col-span-12'
            } border-border bg-surface-muted/60 dark:bg-surface relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border p-5 shadow-xs sm:p-6`}
          >
            <div className="grid flex-1 grid-cols-1 items-center gap-5 md:grid-cols-12">
              <div className="flex h-full flex-col justify-between gap-3 md:col-span-7">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="bg-surface border-border text-foreground inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-medium capitalize">
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-emerald-500"
                        aria-hidden="true"
                      />
                      {featuredProduct.category || 'Destacado'}
                    </span>
                    <span className="text-foreground-muted font-medium">
                      Destacado · Envío 24h
                    </span>
                  </div>

                  <Link
                    to="/buyer/catalog/$productId"
                    params={{ productId: featuredProduct.id }}
                    className="group focus-visible:ring-brand block rounded-lg focus-visible:ring-2 focus-visible:outline-none"
                  >
                    <h1 className="text-foreground group-hover:text-brand line-clamp-2 text-xl leading-tight font-bold tracking-tight transition-colors sm:text-2xl lg:text-3xl">
                      {featuredProduct.name}
                    </h1>
                    <div className="mt-2 flex flex-wrap items-baseline gap-1.5">
                      <span className="text-foreground text-xl font-bold tracking-tight tabular-nums sm:text-2xl">
                        $ {Math.round(featuredProduct.price).toLocaleString('es-CO')}
                      </span>
                      <span className="text-foreground-muted text-xs font-medium">
                        COP
                      </span>
                    </div>
                  </Link>

                  {featuredProduct.description && (
                    <p className="text-foreground-muted line-clamp-2 text-xs leading-relaxed sm:text-sm">
                      {featuredProduct.description}
                    </p>
                  )}

                  {featuredProduct.averageRating !== undefined &&
                  featuredProduct.averageRating > 0 ? (
                    <div className="flex items-center gap-1.5 text-xs">
                      <Star
                        className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-400"
                        aria-hidden="true"
                      />
                      <span className="text-foreground font-semibold">
                        {featuredProduct.averageRating.toFixed(1)}
                      </span>
                      {(featuredProduct.reviewsCount ?? 0) > 0 && (
                        <span className="text-foreground-muted">
                          ({featuredProduct.reviewsCount} opiniones)
                        </span>
                      )}
                    </div>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <Link
                    to="/buyer/catalog/$productId"
                    params={{ productId: featuredProduct.id }}
                    className="bg-brand text-primary-foreground hover:bg-brand-strong focus-visible:ring-brand/30 inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:outline-none"
                  >
                    <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Ver y comprar</span>
                  </Link>

                  {_onExploreAll ? (
                    <button
                      type="button"
                      onClick={_onExploreAll}
                      className="border-border bg-surface text-foreground hover:bg-surface-muted focus-visible:ring-brand/30 inline-flex h-9 cursor-pointer items-center justify-center rounded-lg border px-4 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:outline-none"
                    >
                      Explorar catálogo
                    </button>
                  ) : (
                    <Link
                      to="/buyer/catalog/$productId"
                      params={{ productId: featuredProduct.id }}
                      className="border-border bg-surface text-foreground hover:bg-surface-muted inline-flex h-9 cursor-pointer items-center justify-center rounded-lg border px-4 text-xs font-semibold transition-colors"
                    >
                      Ficha técnica
                    </Link>
                  )}
                </div>
              </div>

              <div className="border-border bg-surface flex h-44 w-full items-center justify-center overflow-hidden rounded-xl border sm:h-48 md:col-span-5 md:h-52">
                {primaryImageFailed ? (
                  <div className="text-foreground-muted flex h-full w-full items-center justify-center">
                    <ImageOff className="h-8 w-8" aria-hidden="true" />
                  </div>
                ) : (
                  <img
                    src={primaryImageUrl}
                    alt={featuredProduct.name}
                    fetchPriority="high"
                    decoding="async"
                    onError={() => setPrimaryImageFailed(true)}
                    className="h-full w-full object-cover object-center transition-transform duration-300 hover:scale-105"
                  />
                )}
              </div>
            </div>
          </article>

          {/* ── Card Secundaria (4 cols): Horizontal compacta con miniatura cuadrada ── */}
          {secondaryProduct && (
            <article className="border-border bg-surface hover:border-foreground/20 flex h-full flex-col justify-between gap-3 rounded-2xl border p-5 shadow-xs transition-colors lg:col-span-4">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="bg-surface-muted text-foreground rounded-full px-2.5 py-0.5 font-medium capitalize">
                  {secondaryProduct.category || 'Destacado'}
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-emerald-500"
                    aria-hidden="true"
                  />
                  Stock en bodega
                </span>
              </div>

              <Link
                to="/buyer/catalog/$productId"
                params={{ productId: secondaryProduct.id }}
                className="group focus-visible:ring-brand flex flex-1 items-center gap-4 rounded-xl focus-visible:ring-2 focus-visible:outline-none"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <h2 className="text-foreground group-hover:text-brand line-clamp-2 text-base leading-snug font-bold tracking-tight transition-colors">
                    {secondaryProduct.name}
                  </h2>
                  <div className="flex items-baseline gap-1">
                    <span className="text-foreground text-lg font-bold tracking-tight tabular-nums">
                      $ {Math.round(secondaryProduct.price).toLocaleString('es-CO')}
                    </span>
                    <span className="text-foreground-muted text-xs font-medium">COP</span>
                  </div>
                  {secondaryProduct.averageRating !== undefined &&
                  secondaryProduct.averageRating > 0 ? (
                    <div className="flex items-center gap-1 text-xs">
                      <Star
                        className="h-3 w-3 shrink-0 fill-amber-400 text-amber-400"
                        aria-hidden="true"
                      />
                      <span className="text-foreground font-semibold">
                        {secondaryProduct.averageRating.toFixed(1)}
                      </span>
                      {(secondaryProduct.reviewsCount ?? 0) > 0 && (
                        <span className="text-foreground-muted">
                          ({secondaryProduct.reviewsCount})
                        </span>
                      )}
                    </div>
                  ) : null}
                </div>

                <div className="border-border bg-surface-muted/40 flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border sm:size-28">
                  {secondaryImageFailed ? (
                    <ImageOff
                      className="text-foreground-muted h-6 w-6"
                      aria-hidden="true"
                    />
                  ) : (
                    <img
                      src={secondaryImageUrl}
                      alt={secondaryProduct.name}
                      onError={() => setSecondaryImageFailed(true)}
                      className="h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-105"
                    />
                  )}
                </div>
              </Link>

              <Link
                to="/buyer/catalog/$productId"
                params={{ productId: secondaryProduct.id }}
                className="border-border bg-surface-muted/60 text-foreground hover:bg-brand hover:text-primary-foreground focus-visible:ring-brand/30 inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:outline-none"
              >
                <ShoppingBag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Ver producto</span>
              </Link>
            </article>
          )}
        </div>
      )}
    </section>
  );
}
