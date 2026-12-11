import { Link } from '@tanstack/react-router';
import { MoneyAmount } from '@zentric/ui';
import { ArrowRight, Heart, ShoppingBag, Star } from 'lucide-react';
import { useState } from 'react';
import type { Product } from '../../../core';
import { getProductImageUrl, getProductImageUrls } from '../productImages';
import { useFavorite } from '../useFavorite';
import {
  formatProductType,
  type ProductAvailability,
  resolveProductAvailability,
} from './productPresentation';

const AVAILABILITY: Record<ProductAvailability, { label: string; dot: string }> = {
  'in-stock': { label: 'Disponible', dot: 'bg-emerald-500' },
  'low-stock': { label: 'Stock limitado', dot: 'bg-amber-500' },
  'out-of-stock': { label: 'Agotado', dot: 'bg-rose-500' },
  digital: { label: 'Entrega digital', dot: 'bg-emerald-500' },
};

export interface ProductCardProps {
  product: Product;
  /**
   * Disposición visual unificada:
   * - 'grid': Vista de cuadrícula comercial del catálogo (2 cols móvil, 4 cols desktop).
   * - 'carousel': Vista horizontal para carruseles/rieles (Más Vendidos, Vistos recientemente).
   * - 'compact': Fila compacta para carrito o recomendaciones.
   */
  variant?: 'grid' | 'carousel' | 'compact';
  rating?: number;
  reviewCount?: number;
  className?: string;
  isFavorite?: boolean;
  onToggleFavorite?: (productId: string) => void;
  onAddToCart?: (product: Product) => Promise<void> | void;
}

/**
 * Tarjeta Universal Unificada de Producto:
 * Réplica fiel del prototipo interactivo `prototypes/buyer-marketplace-v2.html`:
 * - Marco de imagen de estudio con esquinas suaves.
 * - Botón de favoritos con corazón interactivo en esquina superior derecha.
 * - Píldora de categoría y disponibilidad 'Envío 24h' con punto esmeralda.
 * - Calificación real conectada sin datos mock (`product.averageRating`).
 * - Precio en Geist Mono tabular-nums con 'COP IVA incl.'.
 * - Botón 'Agregar' al pie de alta conversión.
 */
export function ProductCard({
  product,
  variant = 'grid',
  rating,
  reviewCount,
  className,
  isFavorite: isFavoriteProp,
  onToggleFavorite,
  onAddToCart,
}: ProductCardProps) {
  const { isFavorite: remoteFavorite, toggle: toggleRemoteFavorite } =
    useFavorite(product);
  const isFavorite = isFavoriteProp !== undefined ? isFavoriteProp : remoteFavorite;

  const handleFavoriteClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isFavoriteProp !== undefined) {
      onToggleFavorite?.(product.id);
      return;
    }

    void toggleRemoteFavorite();
    onToggleFavorite?.(product.id);
  };

  const handleAddToCart = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!onAddToCart || isAdding) return;

    setIsAdding(true);
    setAddFeedback(null);
    try {
      await onAddToCart(product);
      setAddFeedback('success');
      window.setTimeout(() => setAddFeedback(null), 2500);
    } catch {
      setAddFeedback('error');
      window.setTimeout(() => setAddFeedback(null), 4000);
    } finally {
      setIsAdding(false);
    }
  };

  const availability = AVAILABILITY[resolveProductAvailability(product)];
  const imageUrls = getProductImageUrls(product);
  const primaryImageUrl = imageUrls[0] ?? getProductImageUrl(product);
  const secondaryImageUrl = imageUrls[1];
  const [imageFailed, setImageFailed] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [addFeedback, setAddFeedback] = useState<'success' | 'error' | null>(null);

  // Calificación real (cero mocks hardcodeados)
  const productRating = rating ?? product.averageRating;
  const productReviewCount = reviewCount ?? product.reviewsCount;
  const hasRating = productRating !== undefined && productRating > 0;

  const vendorName =
    product.brandName ??
    (product.vendorId ? `Vendedor #${product.vendorId.slice(0, 6)}` : undefined);

  const categoryTitle = product.category ?? formatProductType(product.type);

  // Disposición 1: COMPACT (para Carrito o Drawer de recomendaciones)
  if (variant === 'compact') {
    return (
      <Link
        to="/buyer/catalog/$productId"
        params={{ productId: product.id }}
        className={`group border-border bg-surface hover:border-brand/50 flex w-full items-center gap-3 rounded-xl border p-3 transition-colors ${
          className ?? ''
        }`}
      >
        <div className="border-border bg-surface-muted/30 relative size-16 shrink-0 overflow-hidden rounded-lg border">
          <img
            src={primaryImageUrl}
            alt={product.name}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover object-center"
          />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          {vendorName && (
            <div className="text-foreground-muted truncate text-[9px] font-semibold tracking-[0.12em] uppercase">
              {vendorName}
            </div>
          )}
          <h4 className="text-foreground group-hover:text-brand line-clamp-1 text-xs font-semibold transition-colors">
            {product.name}
          </h4>
          <div className="text-foreground text-xs font-bold tabular-nums">
            <MoneyAmount amount={product.price} currency={product.currency ?? 'COP'} />
          </div>
        </div>
        <ArrowRight className="text-foreground-muted group-hover:text-brand h-4 w-4 shrink-0 transition-colors" />
      </Link>
    );
  }

  // Disposición 2: GRID & CAROUSEL (Anatomía del prototipo v2)
  const containerClasses = variant === 'carousel' ? 'w-72 sm:w-80 shrink-0' : 'w-full';

  return (
    <article
      className={`group relative flex h-full flex-col justify-between rounded-xl border border-zinc-200 bg-white p-2.5 shadow-xs transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-lg sm:p-4 dark:border-zinc-800 dark:bg-zinc-900/50 dark:hover:border-zinc-700 ${containerClasses} ${
        className ?? ''
      }`}
    >
      <div className="flex flex-1 flex-col">
        {/* Marco de Imagen de Estudio Cuadrado */}
        <div className="relative mb-2 aspect-square w-full overflow-hidden rounded-lg border border-zinc-200 bg-white sm:mb-2.5 dark:border-zinc-800 dark:bg-zinc-950">
          {/* Botón de Favoritos (Corazón) circular en esquina superior derecha */}
          <button
            type="button"
            onClick={handleFavoriteClick}
            aria-label={isFavorite ? 'Quitar de favoritos' : 'Agregar a favoritos'}
            className={`absolute top-1.5 right-1.5 z-10 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-zinc-200 bg-white/95 text-zinc-600 shadow-xs transition-colors hover:text-red-500 sm:top-2 sm:right-2 sm:h-9 sm:w-9 dark:border-zinc-700 dark:bg-zinc-900/95 dark:text-zinc-300 ${
              isFavorite
                ? 'border-red-200 text-red-500 dark:border-red-900/60 dark:text-red-500'
                : ''
            }`}
          >
            <Heart
              className={`h-4 w-4 transition-colors ${
                isFavorite ? 'fill-red-500 text-red-500' : ''
              }`}
            />
          </button>

          {/* Badges Pill Flotantes en esquina superior izquierda */}
          {resolveProductAvailability(product) === 'low-stock' && (
            <div className="absolute top-1.5 left-1.5 z-10 max-w-[calc(100%-3.25rem)] sm:top-2 sm:left-2">
              <span className="inline-block max-w-full truncate rounded-full bg-rose-700 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-white uppercase shadow-sm">
                Últimas unidades
              </span>
            </div>
          )}

          {/* Enlace de imagen hacia el detalle con marca de agua institucional como fallback */}
          <Link
            to="/buyer/catalog/$productId"
            params={{ productId: product.id }}
            className="block h-full w-full focus-visible:outline-none"
            tabIndex={-1}
            aria-hidden="true"
          >
            {imageFailed ? (
              <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-zinc-50 text-zinc-300 select-none dark:bg-zinc-900/50 dark:text-zinc-700">
                <span className="text-xl font-bold tracking-tight opacity-40">
                  zentric<span className="text-emerald-500">.</span>
                </span>
                <span className="text-[10px] font-medium tracking-wider text-zinc-400 uppercase dark:text-zinc-500">
                  Fotografía de Estudio
                </span>
              </div>
            ) : (
              <img
                src={primaryImageUrl}
                alt={product.name}
                loading="lazy"
                decoding="async"
                onError={() => setImageFailed(true)}
                className={`h-full w-full object-cover object-center transition-transform duration-300 ease-out group-hover:scale-105 ${
                  secondaryImageUrl ? 'group-hover:opacity-0' : ''
                }`}
              />
            )}
            {secondaryImageUrl && !imageFailed && (
              <img
                src={secondaryImageUrl}
                alt=""
                loading="lazy"
                decoding="async"
                aria-hidden="true"
                className="absolute inset-0 m-auto h-full w-full object-cover object-center opacity-0 transition-all duration-300 ease-out group-hover:scale-105 group-hover:opacity-100"
              />
            )}
          </Link>
        </div>

        {/* Metadatos superiores: Categoría / Tipo + Disponibilidad adaptables en móvil */}
        <div className="mb-1.5 flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[10px] sm:text-[11px]">
          <span className="max-w-full truncate font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
            {categoryTitle}
          </span>
          <span className="inline-flex shrink-0 items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${availability.dot || 'bg-emerald-500'}`}
            />
            <span>{availability.label}</span>
          </span>
        </div>

        {/* Título completo enlazado a la ficha (sin recortar nombres largos en móvil) */}
        <Link
          to="/buyer/catalog/$productId"
          params={{ productId: product.id }}
          className="block rounded focus-visible:ring-1 focus-visible:ring-zinc-400 focus-visible:outline-none"
        >
          <h3 className="min-h-9 text-xs leading-snug font-semibold break-words text-zinc-900 transition-colors hover:text-emerald-600 sm:min-h-10 sm:text-sm dark:text-zinc-100 dark:hover:text-emerald-400">
            {product.name}
          </h3>
        </Link>

        {/* Calificación: Honesta y de altura fija a 20px (h-5) para evitar desfase vertical */}
        <div className="mt-1 flex h-5 items-center gap-1 text-[11px] sm:text-xs">
          {hasRating ? (
            <>
              <Star
                className="h-3 w-3 shrink-0 fill-amber-400 text-amber-400 sm:h-3.5 sm:w-3.5"
                aria-hidden="true"
              />
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                {productRating.toFixed(1)}
              </span>
              {productReviewCount !== undefined && productReviewCount > 0 && (
                <span className="text-zinc-500 dark:text-zinc-400">
                  ({productReviewCount})
                </span>
              )}
            </>
          ) : (
            <span className="flex items-center gap-1 text-[10px] text-zinc-600 sm:text-[11px] dark:text-zinc-400">
              <Star
                className="h-3 w-3 shrink-0 text-zinc-400 dark:text-zinc-600"
                aria-hidden="true"
              />
              Sin reseñas
            </span>
          )}
        </div>
      </div>

      {/* Fila Inferior Anclada (mt-auto): Precio responsivo + Botón Agregar sin desfase */}
      <div className="mt-auto flex flex-col justify-end border-t border-zinc-200 pt-2 sm:pt-3 dark:border-zinc-800">
        <div className="mb-2 flex min-w-0 items-baseline gap-1 truncate sm:mb-2.5">
          <span className="truncate font-sans text-sm font-bold tracking-tight text-zinc-950 sm:text-base lg:text-lg dark:text-white">
            $ {Math.round(product.price).toLocaleString('es-CO')}
          </span>
          <span className="shrink-0 font-sans text-[9px] font-medium text-zinc-600 sm:text-[10px] dark:text-zinc-400">
            COP
          </span>
        </div>

        {resolveProductAvailability(product) === 'out-of-stock' ? (
          <button
            type="button"
            disabled
            aria-disabled="true"
            aria-label={`Producto ${product.name} agotado`}
            className="inline-flex h-10 w-full cursor-not-allowed items-center justify-center gap-1.5 overflow-hidden rounded-md bg-zinc-100 px-2.5 text-xs font-semibold whitespace-nowrap text-zinc-500 opacity-75 dark:bg-zinc-800 dark:text-zinc-400"
          >
            <span className="truncate">Agotado</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={handleAddToCart}
            disabled={isAdding}
            aria-label={
              addFeedback === 'success'
                ? 'Producto agregado al carrito'
                : addFeedback === 'error'
                  ? 'No fue posible agregar el producto'
                  : `Agregar ${product.name} al carrito`
            }
            className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 overflow-hidden rounded-md bg-zinc-900 px-2.5 text-xs font-semibold whitespace-nowrap text-white shadow-sm transition-colors hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            <ShoppingBag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {isAdding
                ? 'Agregando...'
                : addFeedback === 'success'
                  ? 'Agregado'
                  : addFeedback === 'error'
                    ? 'Reintentar'
                    : 'Agregar'}
            </span>
          </button>
        )}
      </div>
    </article>
  );
}
