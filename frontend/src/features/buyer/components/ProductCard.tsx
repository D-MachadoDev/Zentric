import { Link } from '@tanstack/react-router';
import { MoneyAmount } from '@zentric/ui';
import { ArrowRight, Heart, ShoppingBag, Star } from 'lucide-react';
import { useState } from 'react';
import type { Product } from '../../../core';
import { getProductImageUrl, getProductImageUrls } from '../productImages';
import { useFavorite } from '../useFavorite';
import { formatProductType, resolveProductAvailability } from './productPresentation';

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

  const availability = resolveProductAvailability(product);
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
        <div className="bg-surface-muted/50 relative size-16 shrink-0 overflow-hidden rounded-md">
          <img
            src={primaryImageUrl}
            alt={product.name}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-contain p-1"
          />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          {vendorName && (
            <div className="text-foreground-muted truncate text-[9px] font-semibold tracking-[0.12em] uppercase">
              {vendorName}
            </div>
          )}
          <h4 className="text-foreground group-hover:text-brand text-xs font-semibold wrap-anywhere transition-colors">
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
      className={`group border-border bg-surface hover:border-foreground/25 relative flex h-full min-w-0 flex-col justify-between overflow-hidden rounded-xl border motion-safe:transition-colors ${containerClasses} ${
        className ?? ''
      }`}
    >
      <div className="flex flex-1 flex-col">
        {/* Marco de Imagen de Estudio Cuadrado */}
        <div className="bg-surface-muted/50 relative aspect-square w-full overflow-hidden">
          {/* Botón de Favoritos (Corazón) circular en esquina superior derecha */}
          <button
            type="button"
            onClick={handleFavoriteClick}
            aria-label={isFavorite ? 'Quitar de favoritos' : 'Agregar a favoritos'}
            className={`focus-visible:outline-brand absolute top-1.5 right-1.5 z-10 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-zinc-200 bg-white/95 text-zinc-600 shadow-xs transition-colors hover:text-red-500 focus-visible:outline-2 sm:top-2 sm:right-2 sm:h-9 sm:w-9 dark:border-zinc-700 dark:bg-zinc-900/95 dark:text-zinc-300 ${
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

          {/* Enlace de imagen hacia el detalle con marca de agua institucional como fallback */}
          <Link
            to="/buyer/catalog/$productId"
            params={{ productId: product.id }}
            className="block h-full w-full"
            tabIndex={-1}
            aria-hidden="true"
          >
            {imageFailed ? (
              <span className="text-foreground-muted grid size-full place-items-center text-xs">
                Sin imagen
              </span>
            ) : (
              <img
                src={primaryImageUrl}
                alt={product.name}
                loading="lazy"
                decoding="async"
                onError={() => setImageFailed(true)}
                className={`size-full object-cover object-center motion-safe:transition-[scale,opacity] motion-safe:duration-300 motion-safe:ease-out motion-safe:group-hover:scale-103 ${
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
                className="absolute inset-0 size-full object-cover object-center opacity-0 group-hover:opacity-100 motion-safe:transition-[scale,opacity] motion-safe:duration-300 motion-safe:ease-out motion-safe:group-hover:scale-103"
              />
            )}
          </Link>
        </div>

        <div className="px-2 pt-2 sm:px-4 sm:pt-3">
          <p className="text-foreground-muted mb-1 truncate text-xs">
            {availability === 'low-stock' ? 'Stock limitado' : categoryTitle}
          </p>

          {/* Título completo enlazado a la ficha (sin recortar nombres largos en móvil) */}
          <Link
            to="/buyer/catalog/$productId"
            params={{ productId: product.id }}
            className="focus-visible:ring-brand block rounded focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
          >
            <h3 className="text-foreground hover:text-brand text-sm leading-snug font-semibold wrap-anywhere transition-colors">
              {product.name}
            </h3>
          </Link>

          {hasRating && (
            <div className="mt-1 flex items-center gap-1 text-xs">
              <Star
                className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-400"
                aria-hidden="true"
              />
              <span className="text-foreground font-semibold">
                {productRating.toFixed(1)}
              </span>
              {productReviewCount !== undefined && productReviewCount > 0 && (
                <span className="text-foreground-muted">({productReviewCount})</span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Fila Inferior Anclada (mt-auto): Precio + Botón Agregar alineados */}
      <div className="mt-auto flex flex-col justify-end p-2 sm:px-4 sm:pb-4">
        <div className="mb-2 flex min-w-0 flex-wrap items-baseline gap-1">
          <span className="text-foreground font-sans text-lg font-bold tracking-tight wrap-anywhere tabular-nums sm:text-xl">
            $ {product.price.toLocaleString('es-CO', { maximumFractionDigits: 2 })}
          </span>
          <span className="text-foreground-muted shrink-0 font-sans text-xs font-medium">
            {product.currency}
          </span>
        </div>

        {availability === 'out-of-stock' ? (
          <button
            type="button"
            disabled
            aria-disabled="true"
            aria-label={`Producto ${product.name} agotado`}
            className="bg-surface-muted text-foreground-muted inline-flex h-10 w-full cursor-not-allowed items-center justify-center gap-1.5 overflow-hidden rounded-lg px-2.5 text-xs font-semibold whitespace-nowrap opacity-75"
          >
            <span className="truncate">Agotado</span>
          </button>
        ) : (product.variants?.length ?? 0) > 1 ? (
          <Link
            to="/buyer/catalog/$productId"
            params={{ productId: product.id }}
            className="bg-foreground text-background flex h-10 items-center justify-center rounded-lg text-sm font-medium"
          >
            Elegir opción
          </Link>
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
            className="bg-foreground text-background hover:bg-foreground/90 focus-visible:ring-foreground inline-flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 overflow-hidden rounded-lg px-2.5 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-50"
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
        {addFeedback === 'success' && (
          <Link
            to="/buyer/cart"
            className="text-foreground mt-2 text-center text-sm underline"
          >
            Ver carrito
          </Link>
        )}
      </div>
    </article>
  );
}
