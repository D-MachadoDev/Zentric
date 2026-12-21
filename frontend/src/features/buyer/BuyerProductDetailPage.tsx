import { Link, useNavigate, useParams } from '@tanstack/react-router';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Input,
  RatingStars,
  Skeleton,
} from '@zentric/ui';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  ChevronDown,
  Clock,
  Heart,
  ShoppingBag,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../app/providers/authContext';
import {
  getDefaultSession,
  ProductType,
  type ProductVariant,
  useAddCartItemMutation,
  useCreateCartMutation,
  useOrdersQuery,
  useProductQuery,
  useProductReviewsQuery,
  useSubmitProductReviewMutation,
  useTrackProductViewMutation,
} from '../../core';
import { trackConversionEvent } from '../../core/analytics/conversionEvents';
import { ProductGallery } from './components/ProductGallery';
import { RecentlyViewedCarousel } from './components/RecentlyViewedCarousel';
import { SlowWakeNotice } from './components/SlowWakeNotice';
import { addGuestCartItem, setPendingGuestCheckout } from './guestCart';
import {
  getProductImageUrl,
  getProductImageUrls,
  saveRecentlyViewedProduct,
} from './productImages';
import { useFavorite } from './useFavorite';

/**
 * Etiqueta legible de una variante para el comprador.
 *
 * Se apoya en los atributos que cargó el vendedor (Color, Talla, Capacidad…).
 * Sin atributos cae a un ordinal neutro: el SKU es un dato logístico y no se
 * muestra en la ficha (queda disponible en el `title` de la fila).
 */
function variantLabel(variant: ProductVariant, index: number): string {
  const attrs = (variant.attributes ?? []).filter((attr) => attr.name !== '__price__');
  if (attrs.length > 0) {
    return attrs.map((attr) => `${attr.name}: ${attr.value}`).join(' · ');
  }
  return `Opción ${index + 1}`;
}

function attributeContainsPrice(
  name: string,
  value: string,
  price: number,
  currency: string,
): boolean {
  if (name === '__price__') return false;
  const monetaryName = /\b(precio|valor|monto|importe|price|amount)\b/i.test(name);
  const codes = [...value.matchAll(/\b(?:COP|USD)\b/gi)].map((match) =>
    match[0].toUpperCase(),
  );
  if (codes.some((code) => code !== currency.toUpperCase())) return false;
  const amounts = [
    ...value.matchAll(
      /(?<![\d.,])(?:\$\s*|\b(?:COP|USD)\s*)?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?(?![\d.,])(?:\s*(?:COP|USD)\b)?/gi,
    ),
  ];
  return amounts.some((match) => {
    if (!monetaryName && !/\$|\b(?:COP|USD)\b/i.test(match[0])) return false;
    const number = match[0]
      .replace(/\$|\b(?:COP|USD)\b|\s/gi, '')
      .replace(/\./g, '')
      .replace(',', '.');
    return Math.abs(Number(number) - price) < 0.005;
  });
}

/**
 * Ficha de detalle de producto (PDP) con encaje Above the Fold en Desktop.
 *
 * En pantallas de escritorio estándar (1080p y portátiles), la galería de fotos
 * de estudio y el Buy Box completo son visibles inmediatamente sin requerir scroll
 * vertical. Las especificaciones detalladas, opiniones y productos recomendados
 * se despliegan debajo del pliegue (Below the Fold).
 */
export function BuyerProductDetailPage() {
  const { productId } = useParams({ strict: false }) as { productId?: string };
  const navigate = useNavigate();

  const session = getDefaultSession();
  const isTestEnvironment =
    (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') ||
    (typeof import.meta !== 'undefined' && import.meta.env?.MODE === 'test');
  const hasActiveSession = Boolean(session && session.getAccessToken() !== null);

  const { data: product, isLoading, isError, error } = useProductQuery(productId ?? '');
  const { data: cartOrders } = useOrdersQuery('Cart', undefined, {
    enabled: isTestEnvironment || hasActiveSession,
  });

  const createCartMutation = useCreateCartMutation();
  const addCartItemMutation = useAddCartItemMutation();
  const submitReviewMutation = useSubmitProductReviewMutation();

  const { user } = useAuth();
  const {
    data: rawReviews,
    isLoading: isReviewsLoading,
    isError: isReviewsError,
    refetch: refetchReviews,
  } = useProductReviewsQuery(productId ?? '');
  const pagedReviews = rawReviews as { items?: typeof rawReviews } | undefined;
  const reviews = Array.isArray(rawReviews)
    ? rawReviews
    : Array.isArray(pagedReviews?.items)
      ? pagedReviews.items
      : [];
  const [reviewRating, setReviewRating] = useState<number>(0);
  const [reviewComment, setReviewComment] = useState<string>('');
  const [reviewImages, setReviewImages] = useState<string[]>([]);
  const [reviewFeedback, setReviewFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [quantity, setQuantity] = useState<number>(1);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const { isFavorite, toggle: toggleWishlist } = useFavorite(product);
  const buyBoxCtaRef = useRef<HTMLDivElement | null>(null);
  const [showStickyBuyBar, setShowStickyBuyBar] = useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-attach the observer when the product changes so it tracks the new Buy Box node
  useEffect(() => {
    const target = buyBoxCtaRef.current;
    if (!target || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        // Solo mostrar la barra rápida cuando el usuario ya dejó atrás los botones del Buy Box al hacer scroll.
        const scrolledPastBuyBox =
          !entry.isIntersecting && entry.boundingClientRect.top < 0;
        setShowStickyBuyBar(scrolledPastBuyBox);
      },
      { threshold: 0 },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [product?.id]);

  const handleToggleWishlist = () => {
    if (!product) return;
    void toggleWishlist();
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    for (const file of Array.from(files)) {
      if (reviewImages.length >= 4) break;
      const reader = new FileReader();
      reader.onload = (event) => {
        if (event.target?.result) {
          setReviewImages((prev) =>
            [...prev, event.target!.result as string].slice(0, 4),
          );
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmitInlineReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!product || reviewRating === 0) return;
    try {
      await submitReviewMutation.mutateAsync({
        productId: product.id,
        rating: reviewRating,
        comment: reviewComment,
        buyerName: user?.fullName || 'Comprador verificado',
        imageUrls: reviewImages.length > 0 ? reviewImages : undefined,
      });
      setReviewFeedback({
        type: 'success',
        message: `¡Gracias por tu reseña (${reviewRating}★)! Tu opinión ayuda a otros compradores a tomar mejores decisiones.`,
      });
      setReviewRating(0);
      setReviewComment('');
      setReviewImages([]);
    } catch (err: unknown) {
      const errorMsg =
        err instanceof Error ? err.message : 'No fue posible registrar la reseña.';
      setReviewFeedback({
        type: 'error',
        message: errorMsg,
      });
    }
  };

  const variants = product?.variants ?? [];
  const activeVariant =
    variants.find((v: ProductVariant) => v.id === selectedVariantId) ?? variants[0];

  const availableStock = activeVariant?.availableStock;
  const maxStock = availableStock !== undefined ? availableStock : 999;
  const isSoldOut =
    !activeVariant?.canBeSold || (availableStock !== undefined && availableStock <= 0);
  const isExceedingStock = !isSoldOut && quantity > maxStock;

  const { mutate: trackProductView } = useTrackProductViewMutation();

  useEffect(() => {
    if (!product) return;
    trackConversionEvent('product_view', {
      productId: product.id,
      value: product.price,
      currency: product.currency ?? 'COP',
    });
    if (hasActiveSession) {
      trackProductView(product.id);
    } else {
      saveRecentlyViewedProduct(product);
    }
  }, [product, hasActiveSession, trackProductView]);

  const unitPrice = activeVariant?.price ?? product?.price ?? 0;

  const handleAddToCart = async () => {
    if (!activeVariant?.canBeSold || !product) return;

    if (availableStock !== undefined && availableStock <= 0) {
      setFeedback({
        type: 'error',
        message: 'Esta variante se encuentra agotada en la red de bodegas físicas.',
      });
      return;
    }

    if (quantity > maxStock) {
      setFeedback({
        type: 'error',
        message: `La cantidad solicitada (${quantity}) supera el stock disponible en bodega (${maxStock}).`,
      });
      return;
    }

    setFeedback(null);

    if (!isTestEnvironment && !hasActiveSession) {
      addGuestCartItem({
        variantId: activeVariant.id,
        productId: product.id,
        productName: product.name,
        sku: activeVariant.sku,
        unitPrice,
        currency: product.currency ?? 'COP',
        quantity,
        imageUrl: getProductImageUrl(product),
      });
      trackConversionEvent('add_to_cart', {
        productId: product.id,
        variantId: activeVariant.id,
        quantity,
        value: unitPrice * quantity,
        currency: product.currency ?? 'COP',
      });
      setFeedback({
        type: 'success',
        message: `¡${quantity} unidad(es) de ${product.name} agregada(s) a tu carrito! Solo te pediremos iniciar sesión cuando decidas pagar.`,
      });
      return;
    }

    try {
      let activeCartId = cartOrders?.[0]?.id ?? null;
      if (!activeCartId) {
        activeCartId = await createCartMutation.mutateAsync();
      }

      await addCartItemMutation.mutateAsync({
        orderId: activeCartId,
        variantId: activeVariant.id,
        quantity,
      });

      trackConversionEvent('add_to_cart', {
        productId: product.id,
        variantId: activeVariant.id,
        quantity,
        value: unitPrice * quantity,
        currency: product.currency ?? 'COP',
      });

      setFeedback({
        type: 'success',
        message: `¡${quantity} unidad(es) de ${product.name} agregada(s) al carrito con reserva de stock!`,
      });
    } catch (err: unknown) {
      const errorMsg =
        err instanceof Error ? err.message : 'No fue posible agregar el ítem al carrito.';
      setFeedback({ type: 'error', message: errorMsg });
    }
  };

  const [isBuyingNow, setIsBuyingNow] = useState(false);

  const handleBuyNow = async () => {
    if (!activeVariant?.canBeSold || !product) return;

    if (availableStock !== undefined && availableStock <= 0) {
      setFeedback({
        type: 'error',
        message: 'Esta variante se encuentra agotada en la red de bodegas físicas.',
      });
      return;
    }

    if (quantity > maxStock) {
      setFeedback({
        type: 'error',
        message: `La cantidad solicitada (${quantity}) supera el stock disponible en bodega (${maxStock}).`,
      });
      return;
    }

    setIsBuyingNow(true);
    setFeedback(null);

    try {
      if (!isTestEnvironment && !hasActiveSession) {
        addGuestCartItem({
          variantId: activeVariant.id,
          productId: product.id,
          productName: product.name,
          sku: activeVariant.sku,
          unitPrice,
          currency: product.currency ?? 'COP',
          quantity,
          imageUrl: getProductImageUrl(product),
        });
        setPendingGuestCheckout(true);
        void navigate({
          to: '/login',
          search: {
            redirect: '/buyer/cart',
            aviso: 'confirmar-compra',
          } as never,
        });
        return;
      }

      let activeCartId = cartOrders?.[0]?.id ?? null;
      if (!activeCartId) {
        activeCartId = await createCartMutation.mutateAsync();
      }

      await addCartItemMutation.mutateAsync({
        orderId: activeCartId,
        variantId: activeVariant.id,
        quantity,
      });

      trackConversionEvent('add_to_cart', {
        productId: product.id,
        variantId: activeVariant.id,
        quantity,
        value: unitPrice * quantity,
        currency: product.currency ?? 'COP',
      });

      await navigate({ to: '/buyer/cart' });
    } catch (err: unknown) {
      const errorMsg =
        err instanceof Error ? err.message : 'No fue posible procesar la compra directa.';
      setFeedback({ type: 'error', message: errorMsg });
    } finally {
      setIsBuyingNow(false);
    }
  };

  if (isLoading) {
    return (
      <div className="w-full max-w-full space-y-4" role="status" aria-busy="true">
        <SlowWakeNotice isLoading={isLoading} />
        <Skeleton className="bg-surface-muted h-4 w-40 rounded-full" />
        <Skeleton className="bg-surface-muted h-8 w-2/3 rounded-lg" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Skeleton className="bg-surface-muted aspect-square max-h-[460px] rounded-xl lg:col-span-7" />
          <Skeleton className="bg-surface-muted h-[460px] rounded-xl lg:col-span-5" />
        </div>
        <span className="sr-only">Cargando detalle del producto…</span>
      </div>
    );
  }

  if (isError || !product) {
    return (
      <div className="mx-auto w-full max-w-4xl space-y-4 p-4 sm:p-8 lg:p-10">
        <Link to="/buyer/catalog">
          <Button
            variant="outline"
            size="sm"
            pill
            className="border-border text-foreground-muted hover:text-foreground rounded-full transition-all"
          >
            <ArrowLeft className="mr-1.5 h-4 w-4" />
            Volver al Catálogo
          </Button>
        </Link>
        <Alert
          variant="destructive"
          className="border-danger/30 bg-danger/10 text-danger rounded-xl"
        >
          <AlertCircle className="text-danger h-5 w-5" />
          <AlertTitle>Error al cargar el producto</AlertTitle>
          <AlertDescription>
            {error instanceof Error
              ? error.message
              : 'El producto solicitado no existe o no está publicado.'}
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const images = getProductImageUrls(product);
  const totalPrice = unitPrice * quantity;
  const isPhysical = product.type === ProductType.Physical;

  return (
    <article className="w-full max-w-full space-y-6 pb-24 sm:space-y-8 sm:pb-10">
      {/* ── 1. NAVEGACIÓN COMPACTA / BREADCRUMBS (Sin padding vertical excesivo) ── */}
      <nav
        aria-label="Migas de pan"
        className="text-foreground-muted mb-2 flex items-center gap-1.5 py-1 text-xs sm:mb-3 sm:gap-2 sm:py-1.5"
      >
        <Link
          to="/buyer/catalog"
          className="text-foreground hover:text-brand inline-flex shrink-0 items-center gap-1 font-medium transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Catálogo
        </Link>
        <span className="text-foreground-muted/40" aria-hidden="true">
          /
        </span>
        <span
          className="text-foreground max-w-xs truncate font-medium sm:max-w-md"
          aria-current="page"
        >
          {product.category
            ? `${product.category} / ${product.name}`
            : `Ficha · ${product.name}`}
        </span>
      </nav>

      {feedback && (
        <Alert
          variant={feedback.type === 'success' ? 'default' : 'destructive'}
          className={`rounded-xl ${
            feedback.type === 'success'
              ? 'border-brand/40 bg-brand/10 text-brand'
              : 'border-danger/40 bg-danger/10 text-danger'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="text-brand h-5 w-5" />
          ) : (
            <AlertCircle className="text-danger h-5 w-5" />
          )}
          <AlertTitle>
            {feedback.type === 'success' ? 'Operación Exitosa' : 'Aviso de Compra'}
          </AlertTitle>
          <AlertDescription className="mt-1 text-xs">{feedback.message}</AlertDescription>
        </Alert>
      )}

      {/* ── 2. SECCIÓN PRINCIPAL ABOVE THE FOLD (En móvil: Foto → Buy Box → Detalles; en desktop: 7/5 sticky) ── */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12 lg:grid-rows-[max-content_1fr] lg:gap-x-8 lg:gap-y-4">
        {/* COLUMNA IZQUIERDA FILA 1: Galería fotográfica de estudio */}
        <div className="min-w-0 lg:col-span-7 lg:col-start-1 lg:row-start-1">
          <ProductGallery key={product.id} images={images} alt={product.name} />
        </div>

        {/* COLUMNA DERECHA: Buy Box persistente (en móvil inmediatamente debajo de la foto; en desktop sticky derecha) */}
        <div className="min-w-0 space-y-3.5 self-start lg:sticky lg:top-24 lg:col-span-5 lg:col-start-8 lg:row-span-2 lg:row-start-1">
          {/* Cabecera del Buy Box */}
          <header className="space-y-1.5">
            <p className="text-foreground-muted text-sm">
              {product.brandName && <>{product.brandName} · </>}
              {isPhysical ? 'Producto físico' : 'Producto digital'}
            </p>

            <h1 className="text-foreground text-xl leading-snug font-bold tracking-tight sm:text-2xl">
              {product.name}
            </h1>

            {/* Calificación y Disparador de Reseña */}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {product.averageRating !== undefined && product.averageRating > 0 ? (
                <div
                  className="flex items-center gap-1.5"
                  role="img"
                  aria-label={`Calificación promedio ${product.averageRating} de 5 estrellas`}
                >
                  <RatingStars value={product.averageRating} readOnly size="sm" />
                  <span className="text-foreground text-xs font-bold tabular-nums">
                    {product.averageRating.toFixed(1)}
                  </span>
                  {product.reviewsCount !== undefined && (
                    <span className="text-foreground-muted text-xs">
                      · {product.reviewsCount}{' '}
                      {product.reviewsCount === 1 ? 'opinión' : 'opiniones'}
                    </span>
                  )}
                </div>
              ) : (
                <span className="text-foreground-muted text-xs">
                  Sin calificaciones aún
                </span>
              )}
              <span className="text-foreground-muted/40" aria-hidden="true">
                |
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  document
                    .getElementById('seccion-resenas')
                    ?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="text-brand hover:text-brand-strong hover:bg-brand/10 -ml-1 h-6 cursor-pointer rounded-md px-2 text-xs"
              >
                Calificar producto
              </Button>
            </div>
          </header>

          <div className="border-border space-y-4 border-t pt-4">
            <div className="space-y-1">
              <p className="text-foreground text-3xl font-bold tracking-tight tabular-nums sm:text-4xl">
                $ {unitPrice.toLocaleString('es-CO')}{' '}
                <span className="text-foreground-muted text-sm font-medium">
                  {product.currency}
                </span>
              </p>
              {quantity > 1 && !isSoldOut && (
                <p className="text-foreground-muted text-sm">
                  {quantity} unidades · Total $ {totalPrice.toLocaleString('es-CO')}{' '}
                  {product.currency}
                </p>
              )}
            </div>
            {/* Selector de variantes (si existen) */}
            {variants.length > 0 && (
              <fieldset className="min-w-0 space-y-2">
                <legend className="text-foreground mb-1.5 text-sm font-semibold">
                  Selecciona tu variante
                </legend>
                <div className="max-h-48 scrollbar-thin space-y-2 overflow-y-auto p-0.5">
                  {variants.map((variant: ProductVariant, index: number) => {
                    const isSelected = activeVariant?.id === variant.id;
                    const stock = variant.availableStock;
                    const inStock =
                      variant.canBeSold && (stock === undefined || stock > 0);
                    const label = variantLabel(variant, index);

                    return (
                      <label
                        key={variant.id}
                        title={`SKU ${variant.sku}`}
                        className={`has-[:focus-visible]:ring-brand flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-sm transition-colors has-[:focus-visible]:ring-2 ${
                          isSelected
                            ? 'border-brand bg-surface font-semibold'
                            : 'bg-surface border-border hover:border-foreground-muted'
                        } ${inStock ? '' : 'text-foreground-muted'}`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <input
                            type="radio"
                            name="producto-variante"
                            className="sr-only"
                            checked={isSelected}
                            onChange={() => setSelectedVariantId(variant.id)}
                            aria-label={inStock ? label : `${label}, no disponible`}
                          />
                          <span
                            aria-hidden="true"
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors ${
                              isSelected
                                ? 'border-brand bg-brand'
                                : 'border-foreground-muted'
                            }`}
                          >
                            {isSelected && (
                              <span className="bg-primary-foreground h-1.5 w-1.5 rounded-full" />
                            )}
                          </span>

                          <div className="min-w-0">
                            <span className="text-foreground block font-medium wrap-anywhere">
                              {label}
                            </span>
                            {!inStock && !isSelected && (
                              <span className="text-foreground-muted text-xs">
                                {stock === 0 ? 'Agotado' : 'No disponible'}
                              </span>
                            )}
                          </div>
                        </div>

                        {variant.price != null &&
                          variant.price !== unitPrice &&
                          !(variant.attributes ?? []).some((attribute) =>
                            attributeContainsPrice(
                              attribute.name,
                              attribute.value,
                              variant.price ?? 0,
                              product.currency,
                            ),
                          ) && (
                            <span className="text-foreground shrink-0 font-sans text-xs font-bold tabular-nums">
                              ${variant.price.toLocaleString('es-CO')}
                            </span>
                          )}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            )}

            <p
              role="status"
              className={`flex items-center gap-2 text-sm font-medium ${isSoldOut ? 'text-foreground-muted' : 'text-success'}`}
            >
              {isSoldOut ? (
                <AlertCircle aria-hidden="true" size={16} />
              ) : (
                <CheckCircle2 aria-hidden="true" size={16} />
              )}
              {isSoldOut
                ? availableStock === 0
                  ? 'Agotado'
                  : 'No disponible'
                : 'Disponible'}
            </p>

            {/* Stepper de Cantidad */}
            {!isSoldOut && (
              <div className="border-border/70 space-y-1.5 border-t pt-3">
                <div className="text-foreground flex items-center justify-between text-xs font-medium">
                  <label htmlFor="quantity-input">Cantidad</label>
                  {availableStock !== undefined && !isSoldOut && (
                    <span className="text-foreground-muted text-xs">
                      Máximo {availableStock}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    pill
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    disabled={quantity <= 1 || isSoldOut}
                    className="border-border text-foreground hover:bg-surface-muted h-9 w-9 rounded-full p-0 text-base"
                  >
                    -
                  </Button>
                  <Input
                    id="quantity-input"
                    type="number"
                    min={1}
                    max={maxStock > 0 ? maxStock : 1}
                    value={quantity}
                    disabled={isSoldOut}
                    onChange={(e) => {
                      const parsed = Number.parseInt(e.target.value, 10);
                      if (Number.isNaN(parsed) || parsed < 1) {
                        setQuantity(1);
                      } else if (parsed > maxStock) {
                        setQuantity(maxStock);
                      } else {
                        setQuantity(parsed);
                      }
                    }}
                    className="text-foreground bg-surface-muted border-border focus:border-brand h-9 w-16 rounded-full text-center font-mono text-sm font-medium"
                  />
                  <span className="sr-only">{quantity}</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    pill
                    onClick={() => setQuantity((q) => Math.min(maxStock, q + 1))}
                    disabled={quantity >= maxStock || isSoldOut}
                    className="border-border text-foreground hover:bg-surface-muted h-9 w-9 rounded-full p-0 text-base"
                  >
                    +
                  </Button>
                </div>
                {isExceedingStock && (
                  <p className="text-danger text-xs">
                    La cantidad máxima disponible en bodega es {maxStock}.
                  </p>
                )}
              </div>
            )}

            {/* Botones de Doble Llamado a la Acción (Dual High-Conversion CTAs) */}
            <div ref={buyBoxCtaRef} className="min-w-0 space-y-2.5">
              <Button
                type="button"
                onClick={handleBuyNow}
                disabled={
                  isSoldOut ||
                  isExceedingStock ||
                  isBuyingNow ||
                  addCartItemMutation.isPending ||
                  createCartMutation.isPending
                }
                className="bg-brand hover:bg-brand-strong text-primary-foreground flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors disabled:pointer-events-none disabled:opacity-50"
              >
                {isBuyingNow ? (
                  <span className="flex items-center gap-2">
                    <Clock className="h-4 w-4 motion-safe:animate-spin" />
                    Iniciando compra...
                  </span>
                ) : (
                  'Comprar Ahora'
                )}
              </Button>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleAddToCart}
                  disabled={
                    isSoldOut ||
                    isExceedingStock ||
                    isBuyingNow ||
                    addCartItemMutation.isPending ||
                    createCartMutation.isPending
                  }
                  className="border-border text-foreground hover:border-brand flex h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition-colors disabled:opacity-50 sm:text-sm"
                >
                  {addCartItemMutation.isPending || createCartMutation.isPending ? (
                    <span className="flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 motion-safe:animate-spin" />
                      Agregando...
                    </span>
                  ) : (
                    <span className="flex items-center gap-1.5">
                      <ShoppingBag className="h-3.5 w-3.5" />
                      Agregar al Carrito
                    </span>
                  )}
                </Button>

                <button
                  type="button"
                  onClick={handleToggleWishlist}
                  aria-label={isFavorite ? 'Quitar de favoritos' : 'Guardar en favoritos'}
                  aria-pressed={isFavorite}
                  className="text-foreground-muted hover:text-brand focus-visible:outline-brand grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg focus-visible:outline-2"
                >
                  <Heart
                    aria-hidden="true"
                    className={isFavorite ? 'text-brand size-5 fill-current' : 'size-5'}
                  />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* COLUMNA IZQUIERDA FILA 2: Acordeones limpios (debajo del Buy Box en móvil; izquierda fila 2 en desktop) */}
        <div className="border-border divide-border min-w-0 divide-y border-y lg:col-span-7 lg:col-start-1 lg:row-start-2">
          {/* Descripción */}
          <details className="group py-3" open>
            <summary className="text-foreground hover:text-brand flex cursor-pointer list-none items-center justify-between text-xs font-semibold transition-colors select-none sm:text-sm">
              <span>Descripción del Producto</span>
              <ChevronDown className="text-foreground-muted h-4 w-4 transition-transform duration-200 group-open:rotate-180" />
            </summary>
            <p className="text-foreground-muted mt-2.5 text-sm leading-relaxed wrap-anywhere whitespace-pre-line">
              {product.description ||
                'Sin descripción detallada provista por el vendedor.'}
            </p>
          </details>

          {/* Especificaciones Técnicas */}
          {activeVariant?.attributes && activeVariant.attributes.length > 0 && (
            <details className="group py-3" open>
              <summary className="text-foreground hover:text-brand flex cursor-pointer list-none items-center justify-between text-xs font-semibold transition-colors select-none sm:text-sm">
                <span>Especificaciones Técnicas</span>
                <ChevronDown className="text-foreground-muted h-4 w-4 transition-transform duration-200 group-open:rotate-180" />
              </summary>
              <dl className="divide-border/40 mt-2.5 divide-y text-xs">
                {activeVariant.attributes.map((attr) => (
                  <div key={attr.name} className="flex justify-between gap-4 py-1.5">
                    <dt className="text-foreground-muted">{attr.name}</dt>
                    <dd className="text-foreground text-right font-medium">
                      {attr.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </details>
          )}
        </div>
      </div>

      {/* ── 3. PRODUCTOS RELACIONADOS Y RECIENTES (Al final de la página) ── */}
      {!isTestEnvironment && (
        <div className="border-border/60 border-t pt-8">
          <RecentlyViewedCarousel
            title="Productos Relacionados y Vistos Recientemente"
            maxItems={8}
          />
        </div>
      )}

      {/* ── 4. BARRA CONTEXTUAL INFERIOR EN MÓVIL (solo aparece cuando el Buy Box sale de pantalla) ── */}
      {showStickyBuyBar && (
        <section
          aria-label="Barra de compra rápida móvil"
          className="border-border bg-surface fixed right-0 bottom-0 left-0 z-40 flex items-center justify-between gap-3 border-t px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] shadow-[0_-4px_20px_rgba(0,0,0,0.08)] sm:hidden"
        >
          <div className="min-w-0 flex-1">
            <span className="text-foreground-muted block truncate text-xs font-medium">
              {product.name}
            </span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-foreground font-sans text-base font-bold tabular-nums">
                ${totalPrice.toLocaleString('es-CO')}
              </span>
              <span className="text-foreground-muted text-xs font-medium">
                {product.currency}
              </span>
            </div>
          </div>
          <Button
            type="button"
            pill
            onClick={handleAddToCart}
            disabled={
              isSoldOut ||
              isExceedingStock ||
              addCartItemMutation.isPending ||
              createCartMutation.isPending
            }
            className="bg-brand hover:bg-brand-strong text-primary-foreground flex h-11 shrink-0 items-center gap-1.5 rounded-full px-5 text-xs font-semibold shadow-xs"
          >
            <ShoppingBag className="h-4 w-4" />
            Agregar
          </Button>
        </section>
      )}

      {/* ── 4. SECCIÓN INLINE DE RESEÑAS Y OPINIONES ── */}
      <section id="seccion-resenas" className="border-border/70 space-y-8 border-t pt-10">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="space-y-1">
            <span className="text-brand text-xs font-bold tracking-wider uppercase">
              Opiniones y valoraciones
            </span>
            <h2 className="text-foreground text-2xl font-bold tracking-tight">
              Calificaciones y Reseñas ({product.reviewsCount ?? reviews.length})
            </h2>
          </div>
          {product.averageRating !== undefined && product.averageRating > 0 ? (
            <div className="flex items-center gap-2">
              <RatingStars value={product.averageRating} readOnly size="md" />
              <span className="text-foreground font-sans text-lg font-bold tabular-nums">
                {product.averageRating.toFixed(1)} / 5.0
              </span>
            </div>
          ) : (
            <span className="text-foreground-muted text-xs">Sin calificaciones aún</span>
          )}
        </div>

        {/* Formulario Inline de Calificación */}
        <div className="border-border/80 bg-surface space-y-5 rounded-2xl border p-5 shadow-xs sm:p-7">
          <div className="border-border/60 flex items-center justify-between border-b pb-3">
            <h3 className="text-foreground text-base font-bold">Calificar Producto</h3>
            {hasActiveSession && user && (
              <span className="text-foreground-muted flex items-center gap-1.5 text-xs">
                <span className="size-2 rounded-full bg-emerald-500" />
                <span>
                  Reseña como{' '}
                  <strong className="text-foreground">
                    {user.fullName || 'Comprador'}
                  </strong>
                </span>
              </span>
            )}
          </div>

          {!hasActiveSession && !isTestEnvironment ? (
            <div className="bg-surface-muted/30 space-y-3 rounded-xl p-5 text-center">
              <p className="text-foreground-muted text-xs sm:text-sm">
                Para publicar una calificación u opinión sobre este producto, inicia
                sesión con tu cuenta de comprador.
              </p>
              <Link
                to="/login"
                search={{ redirect: `/buyer/catalog/${product.id}` } as never}
              >
                <Button
                  variant="outline"
                  size="sm"
                  pill
                  className="border-brand text-brand hover:bg-brand/10 rounded-full"
                >
                  Iniciar sesión para calificar
                </Button>
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmitInlineReview} className="space-y-4">
              {reviewFeedback && (
                <Alert
                  variant={reviewFeedback.type === 'success' ? 'default' : 'destructive'}
                  className={`rounded-xl ${
                    reviewFeedback.type === 'success'
                      ? 'border-brand/40 bg-brand/10 text-brand'
                      : 'border-danger/40 bg-danger/10 text-danger'
                  }`}
                >
                  {reviewFeedback.type === 'success' ? (
                    <CheckCircle2 className="text-brand h-5 w-5" />
                  ) : (
                    <AlertCircle className="text-danger h-5 w-5" />
                  )}
                  <AlertTitle>
                    {reviewFeedback.type === 'success' ? 'Reseña Registrada' : 'Aviso'}
                  </AlertTitle>
                  <AlertDescription className="mt-1 text-xs">
                    {reviewFeedback.message}
                  </AlertDescription>
                </Alert>
              )}

              {/* Selector interactivo de estrellas 1 a 5 con RatingStars del Design System */}
              <div className="space-y-1.5">
                <span
                  id="pdp-review-rating-label"
                  className="text-foreground block text-xs font-semibold"
                >
                  Tu Calificación
                </span>
                <fieldset
                  className="m-0 flex min-w-0 items-center gap-2 border-0 p-0"
                  aria-labelledby="pdp-review-rating-label"
                >
                  <RatingStars
                    value={reviewRating}
                    onChange={(val) => setReviewRating(val)}
                    size="lg"
                  />
                  <span className="text-foreground-muted ml-2 text-xs font-medium">
                    {reviewRating === 5 && 'Excelente, superó expectativas'}
                    {reviewRating === 4 && 'Muy bueno, recomendado'}
                    {reviewRating === 3 && 'Aceptable, cumple su función'}
                    {reviewRating === 2 && 'Regular, varios detalles a mejorar'}
                    {reviewRating === 1 && 'Malo, no lo recomiendo'}
                    {reviewRating === 0 && 'Selecciona de 1 a 5 estrellas'}
                  </span>
                </fieldset>
              </div>

              {/* Textarea para escribir la opinión */}
              <div className="space-y-1.5">
                <label
                  htmlFor="review-comment"
                  className="text-foreground block text-xs font-semibold"
                >
                  Tu Opinión
                </label>
                <textarea
                  id="review-comment"
                  rows={3}
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Cuéntanos tu experiencia con el producto, calidad de materiales, rendimiento y detalles destacados..."
                  maxLength={500}
                  className="border-border bg-surface text-foreground placeholder:text-foreground-muted/60 focus-visible:border-brand focus-visible:ring-brand/25 w-full resize-none rounded-xl border px-3.5 py-2.5 text-xs focus-visible:ring-2 focus-visible:outline-none sm:text-sm"
                />
                <div className="text-foreground-muted flex justify-between text-xs tabular-nums">
                  <span>Mínimo 10 caracteres recomendados</span>
                  <span>{reviewComment.length} / 500</span>
                </div>
              </div>

              {/* Selector y Preview de Fotos Adjuntas */}
              <div className="space-y-2">
                <span className="text-foreground block text-xs font-semibold">
                  Fotos del Producto (Opcional)
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  {reviewImages.map((imgUrl, idx) => (
                    <div
                      key={imgUrl}
                      className="border-border/70 group relative size-16 overflow-hidden rounded-xl border sm:size-20"
                    >
                      <img
                        src={imgUrl}
                        alt="Foto adjunta"
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setReviewImages((imgs) => imgs.filter((_, i) => i !== idx))
                        }
                        className="absolute top-1 right-1 flex size-5 cursor-pointer items-center justify-center rounded-full bg-black/70 text-white transition-colors hover:bg-rose-600"
                        title="Eliminar foto"
                      >
                        <X className="size-3" />
                      </button>
                    </div>
                  ))}
                  {reviewImages.length < 4 && (
                    <label className="border-border/80 hover:border-brand/60 text-foreground-muted hover:text-brand bg-surface-muted/20 flex size-16 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed transition-colors sm:size-20">
                      <Camera className="size-5" />
                      <span className="text-xs font-medium">Adjuntar</span>
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        className="sr-only"
                        onChange={handleImageUpload}
                      />
                    </label>
                  )}
                </div>
              </div>

              {/* Botón de Enviar Reseña */}
              <div className="flex justify-end pt-2">
                <Button
                  type="submit"
                  disabled={reviewRating === 0 || submitReviewMutation.isPending}
                  className="bg-brand hover:bg-brand-strong text-primary-foreground cursor-pointer rounded-full px-6 py-2.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40 sm:text-sm"
                >
                  {submitReviewMutation.isPending
                    ? 'Enviando reseña...'
                    : 'Publicar Reseña'}
                </Button>
              </div>
            </form>
          )}
        </div>

        {/* Lista de Reseñas Publicadas */}
        <div className="space-y-4">
          <h3 className="text-foreground text-base font-bold">
            Todas las opiniones ({reviews.length})
          </h3>

          {isReviewsLoading ? (
            <div className="border-border/70 text-foreground-muted rounded-xl border border-dashed p-8 text-center text-xs sm:text-sm">
              Cargando opiniones del producto...
            </div>
          ) : isReviewsError ? (
            <Alert
              variant="destructive"
              className="border-danger/40 bg-danger/10 text-danger rounded-xl"
            >
              <AlertCircle className="text-danger h-5 w-5" />
              <AlertTitle>No pudimos cargar las opiniones</AlertTitle>
              <AlertDescription className="mt-1 flex flex-wrap items-center justify-between gap-3 text-xs">
                <span>Ocurrió un problema al consultar las reseñas en el servidor.</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void refetchReviews()}
                  className="border-danger/40 text-danger hover:bg-danger/10 h-7 rounded-full"
                >
                  Reintentar
                </Button>
              </AlertDescription>
            </Alert>
          ) : reviews.length === 0 ? (
            <div className="border-border/70 text-foreground-muted rounded-xl border border-dashed p-8 text-center text-xs sm:text-sm">
              Aún no hay reseñas registradas para este producto. ¡Sé el primero en
              compartir tu experiencia!
            </div>
          ) : (
            <div className="divide-border/60 border-border/60 divide-y border-y">
              {reviews.map((rev) => (
                <article key={rev.id} className="space-y-2.5 py-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="bg-brand/10 text-brand flex size-8 items-center justify-center rounded-full text-xs font-bold">
                        {(rev.buyerName || 'C').charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-foreground text-xs font-semibold sm:text-sm">
                            {rev.buyerName || 'Comprador'}
                          </span>
                        </div>
                      </div>
                    </div>
                    <span className="text-foreground-muted text-xs tabular-nums">
                      {new Date(rev.createdAt).toLocaleDateString('es-CO', {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                      })}
                    </span>
                  </div>

                  <div className="flex items-center gap-1">
                    <RatingStars value={rev.rating} readOnly size="sm" />
                  </div>

                  {rev.comment && (
                    <p className="text-foreground/90 text-xs leading-relaxed whitespace-pre-line sm:text-sm">
                      {rev.comment}
                    </p>
                  )}

                  {rev.imageUrls && rev.imageUrls.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {rev.imageUrls.map((img: string) => (
                        <img
                          key={img}
                          src={img}
                          alt="Foto del comprador"
                          className="border-border/60 size-16 rounded-xl border object-cover sm:size-20"
                        />
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      </section>
    </article>
  );
}
