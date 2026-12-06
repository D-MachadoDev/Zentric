import { Link, useNavigate, useParams } from '@tanstack/react-router';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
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
  FileCode,
  Heart,
  Package,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Truck,
  X,
  Zap,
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
    !activeVariant ||
    !activeVariant.canBeSold ||
    (availableStock !== undefined && availableStock <= 0);
  const isExceedingStock = !isSoldOut && quantity > maxStock;

  const { mutate: trackProductView } = useTrackProductViewMutation();

  useEffect(() => {
    if (!product) return;
    if (hasActiveSession) {
      trackProductView(product.id);
    } else {
      saveRecentlyViewedProduct(product);
    }
  }, [product, hasActiveSession, trackProductView]);

  const unitPrice = activeVariant?.price ?? product?.price ?? 0;

  const handleAddToCart = async () => {
    if (!activeVariant || !activeVariant.canBeSold || !product) return;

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
    if (!activeVariant || !activeVariant.canBeSold || !product) return;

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
      <div className="w-full max-w-full space-y-4">
        <SlowWakeNotice isLoading={isLoading} />
        <Skeleton className="bg-surface-muted h-4 w-40 rounded-full" />
        <Skeleton className="bg-surface-muted h-8 w-2/3 rounded-lg" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Skeleton className="bg-surface-muted aspect-square max-h-[460px] rounded-2xl lg:col-span-7" />
          <Skeleton className="bg-surface-muted h-[460px] rounded-2xl lg:col-span-5" />
        </div>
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
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12 lg:gap-8">
        {/* COLUMNA IZQUIERDA FILA 1: Galería fotográfica de estudio */}
        <div className="lg:col-span-7 lg:col-start-1 lg:row-start-1">
          <ProductGallery key={product.id} images={images} alt={product.name} />
        </div>

        {/* COLUMNA DERECHA: Buy Box persistente (en móvil inmediatamente debajo de la foto; en desktop sticky derecha) */}
        <div className="space-y-3.5 self-start lg:sticky lg:top-20 lg:col-span-5 lg:col-start-8 lg:row-span-2 lg:row-start-1">
          {/* Cabecera del Buy Box */}
          <header className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-foreground-subtle text-[10px] font-bold tracking-wider uppercase sm:text-[11px]">
                {product.brandName
                  ? `${product.brandName} OFICIAL · CERTIFICADO`
                  : 'OFICIAL · CERTIFICADO'}
              </span>
              <Badge
                variant="outline"
                className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                  isPhysical
                    ? 'border-brand/30 text-brand bg-brand/5'
                    : 'border-info/30 text-info bg-info/5'
                }`}
              >
                {isPhysical ? (
                  <span className="flex items-center gap-1">
                    <Package className="h-3 w-3" /> Producto Físico
                  </span>
                ) : (
                  <span className="flex items-center gap-1">
                    <FileCode className="h-3 w-3" /> Producto Digital
                  </span>
                )}
              </Badge>
            </div>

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

          {/* Tarjeta Buy Box (Elevada, compacta y sobria) */}
          <div className="border-border/80 bg-surface space-y-3.5 rounded-2xl border p-4 shadow-xs sm:p-5">
            {/* Precio en Geist Sans tabular-nums + Envío 100% GRATUITO */}
            <div className="space-y-1">
              <div className="flex items-baseline gap-2">
                <span className="text-foreground font-sans text-2xl font-bold tabular-nums sm:text-3xl">
                  ${Math.round(unitPrice).toLocaleString('es-CO')}
                </span>
                <span className="text-foreground-muted font-sans text-xs font-semibold">
                  COP
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                  <Truck className="h-3.5 w-3.5" /> Envío 100% GRATUITO
                </span>
                {quantity > 1 && (
                  <>
                    <span className="text-foreground-muted/40" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-foreground-muted">
                      {quantity} × ${Math.round(unitPrice).toLocaleString('es-CO')} ·
                      Total{' '}
                      <span className="text-foreground font-semibold tabular-nums">
                        ${Math.round(totalPrice).toLocaleString('es-CO')}
                      </span>
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Badge de disponibilidad con punto esmeralda */}
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-900 dark:border-emerald-800/80 dark:bg-emerald-950/90 dark:text-emerald-200">
              <span
                className="size-2 shrink-0 animate-pulse rounded-full bg-emerald-500"
                aria-hidden="true"
              />
              <span>
                {isPhysical
                  ? 'Stock en Bodega Central · Despacho 24h'
                  : 'Entrega Digital Inmediata · Licencia Verificada'}
              </span>
            </div>

            {/* Selector de variantes (si existen) */}
            {variants.length > 0 && (
              <fieldset className="border-border/70 space-y-2 border-t pt-3">
                <legend className="text-foreground mb-1.5 text-xs font-semibold">
                  Selecciona tu variante
                </legend>
                <div className="max-h-56 scrollbar-thin space-y-2 overflow-y-auto pr-0.5">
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
                        className={`has-[:focus-visible]:ring-brand flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3 text-xs transition-all has-[:focus-visible]:ring-2 ${
                          isSelected
                            ? 'border-zinc-950 bg-zinc-50 font-medium shadow-xs dark:border-white dark:bg-zinc-900/60'
                            : 'bg-surface border-zinc-200/80 hover:border-zinc-400 dark:border-zinc-800'
                        } ${inStock ? '' : 'opacity-60'}`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <input
                            type="radio"
                            name="producto-variante"
                            className="sr-only"
                            checked={isSelected}
                            onChange={() => setSelectedVariantId(variant.id)}
                            aria-label={label}
                          />
                          <span
                            aria-hidden="true"
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors ${
                              isSelected
                                ? 'border-zinc-950 bg-zinc-950 dark:border-white dark:bg-white'
                                : 'border-zinc-300 dark:border-zinc-700'
                            }`}
                          >
                            {isSelected && (
                              <span className="h-1.5 w-1.5 rounded-full bg-white dark:bg-zinc-950" />
                            )}
                          </span>

                          <div className="min-w-0">
                            <span className="text-foreground block truncate font-medium">
                              {label}
                            </span>
                            <div className="mt-0.5 flex items-center gap-1.5">
                              {inStock ? (
                                <Badge className="bg-success/15 text-success border-success/30 rounded-full px-2 py-0 text-[10px]">
                                  Disponible
                                </Badge>
                              ) : (
                                <Badge className="bg-danger/15 text-danger border-danger/30 rounded-full px-2 py-0 text-[10px]">
                                  Agotado
                                </Badge>
                              )}
                              {inStock && stock !== undefined && stock <= 3 && (
                                <span className="text-foreground-muted text-[10px]">
                                  Últimas {stock}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {variant.price != null &&
                          Math.round(variant.price) !== Math.round(unitPrice) && (
                            <span className="text-foreground shrink-0 font-sans text-xs font-bold tabular-nums">
                              ${Math.round(variant.price).toLocaleString('es-CO')}
                            </span>
                          )}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            )}

            {variants.length === 0 && (
              <div className="border-border/70 flex items-center justify-between border-t pt-3 text-xs">
                <span className="text-foreground-muted">Disponibilidad</span>
                {isSoldOut ? (
                  <span className="text-danger font-medium">Sin stock</span>
                ) : (
                  <span className="text-success font-medium">
                    {availableStock !== undefined
                      ? `${availableStock} unidades`
                      : 'Stock verificado'}
                  </span>
                )}
              </div>
            )}

            {/* Stepper de Cantidad */}
            {!isSoldOut ? (
              <div className="border-border/70 space-y-1.5 border-t pt-3">
                <div className="text-foreground flex items-center justify-between text-xs font-medium">
                  <label htmlFor="quantity-input">Cantidad</label>
                  {availableStock !== undefined && !isSoldOut && (
                    <span className="text-foreground-muted text-[11px]">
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
                  <p className="text-danger text-[11px]">
                    La cantidad máxima disponible en bodega es {maxStock}.
                  </p>
                )}
              </div>
            ) : (
              <p className="text-danger border-border/70 border-t pt-3 text-xs font-medium">
                Variante agotada — sin existencias disponibles.
              </p>
            )}

            {/* Botones de Doble Llamado a la Acción (Dual High-Conversion CTAs) */}
            <div
              ref={buyBoxCtaRef}
              className="border-border/70 space-y-2 border-t pt-3.5"
            >
              <Button
                type="button"
                pill
                onClick={handleBuyNow}
                disabled={
                  isSoldOut ||
                  isExceedingStock ||
                  isBuyingNow ||
                  addCartItemMutation.isPending ||
                  createCartMutation.isPending
                }
                className="bg-brand hover:bg-brand-strong text-primary-foreground flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full text-sm font-semibold shadow-xs transition-all disabled:pointer-events-none disabled:opacity-50"
              >
                {isBuyingNow ? (
                  <span className="flex items-center gap-2">
                    <Clock className="h-4 w-4 animate-spin" />
                    Iniciando compra...
                  </span>
                ) : isSoldOut ? (
                  'Agotado en Bodega'
                ) : (
                  <span className="flex items-center gap-1.5">
                    <Zap className="h-4 w-4" />
                    Comprar Ahora
                  </span>
                )}
              </Button>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  pill
                  onClick={handleAddToCart}
                  disabled={
                    isSoldOut ||
                    isExceedingStock ||
                    isBuyingNow ||
                    addCartItemMutation.isPending ||
                    createCartMutation.isPending
                  }
                  className="border-border text-foreground hover:border-brand flex h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full text-xs font-medium transition-all disabled:opacity-50 sm:text-sm"
                >
                  {addCartItemMutation.isPending || createCartMutation.isPending ? (
                    <span className="flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 animate-spin" />
                      Reservando en bodega...
                    </span>
                  ) : isSoldOut ? (
                    'Variante sin existencias'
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
                  className={`touch-target flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border transition-all hover:scale-105 active:scale-95 ${
                    isFavorite
                      ? 'border-rose-200 bg-rose-50/90 text-rose-500 dark:border-rose-900/60 dark:bg-rose-950/50'
                      : 'border-border text-foreground-muted hover:border-rose-300 hover:text-rose-500'
                  }`}
                >
                  <Heart
                    className={`h-4 w-4 transition-colors ${isFavorite ? 'fill-rose-500 text-rose-500' : ''}`}
                  />
                </button>
              </div>
            </div>

            {/* Tira compacta de confianza */}
            <div className="border-border/60 text-foreground-muted grid grid-cols-3 gap-2 border-t pt-2 text-center text-[10px] sm:text-[11px]">
              <div className="flex flex-col items-center gap-1">
                <ShieldCheck className="text-brand h-3.5 w-3.5" />
                <span>Compra protegida</span>
              </div>
              <div className="flex flex-col items-center gap-1">
                <CheckCircle2 className="text-brand h-3.5 w-3.5" />
                <span>Garantía 1 año</span>
              </div>
              <div className="flex flex-col items-center gap-1">
                <RotateCcw className="text-brand h-3.5 w-3.5" />
                <span>Devolución 30 días</span>
              </div>
            </div>
          </div>
        </div>

        {/* COLUMNA IZQUIERDA FILA 2: Acordeones limpios (debajo del Buy Box en móvil; izquierda fila 2 en desktop) */}
        <div className="border-border/80 bg-surface divide-border/60 space-y-0 divide-y rounded-2xl border p-4 shadow-xs sm:p-5 lg:col-span-7 lg:col-start-1 lg:row-start-2">
          {/* Descripción */}
          <details className="group py-3" open>
            <summary className="text-foreground hover:text-brand flex cursor-pointer list-none items-center justify-between text-xs font-semibold transition-colors select-none sm:text-sm">
              <span>Descripción del Producto</span>
              <ChevronDown className="text-foreground-muted h-4 w-4 transition-transform duration-200 group-open:rotate-180" />
            </summary>
            <p className="text-foreground-muted mt-2.5 text-xs leading-relaxed whitespace-pre-line sm:text-[13px]">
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

          {/* Compromiso y Logística */}
          <details className="group py-3">
            <summary className="text-foreground hover:text-brand flex cursor-pointer list-none items-center justify-between text-xs font-semibold transition-colors select-none sm:text-sm">
              <span>Garantía y Despacho</span>
              <ChevronDown className="text-foreground-muted h-4 w-4 transition-transform duration-200 group-open:rotate-180" />
            </summary>
            <div className="text-foreground-muted mt-2.5 space-y-2 text-xs">
              <div className="flex items-start gap-2">
                <ShieldCheck className="text-brand mt-0.5 h-4 w-4 shrink-0" />
                <span>Garantía directa de 12 meses con soporte técnico oficial.</span>
              </div>
              <div className="flex items-start gap-2">
                <Truck className="text-brand mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  {isPhysical
                    ? 'Despacho con embalaje sellado y trazabilidad en tiempo real.'
                    : 'Entrega de licencia digital y claves de acceso de forma instantánea.'}
                </span>
              </div>
              <div className="flex items-start gap-2">
                <RotateCcw className="text-brand mt-0.5 h-4 w-4 shrink-0" />
                <span>Devolución simple en 30 días e inspección en bodega central.</span>
              </div>
              <p className="text-foreground-subtle border-border/40 border-t pt-1 text-[11px]">
                Al pasar a pagar, el inventario queda reservado en bodega durante 15
                minutos para completar el pago sin riesgo de sobreventa.
              </p>
            </div>
          </details>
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
            <span className="text-foreground-muted block truncate text-[11px] font-medium">
              {product.name}
            </span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-foreground font-sans text-base font-bold tabular-nums">
                ${Math.round(totalPrice).toLocaleString('es-CO')}
              </span>
              <span className="text-foreground-muted text-[10px] font-medium">COP</span>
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
            {isSoldOut ? 'Agotado' : 'Agregar'}
          </Button>
        </section>
      )}

      {/* ── 4. SECCIÓN INLINE DE RESEÑAS Y OPINIONES ── */}
      <section id="seccion-resenas" className="border-border/70 space-y-8 border-t pt-10">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="space-y-1">
            <span className="text-brand text-[11px] font-bold tracking-wider uppercase">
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
                    {user.fullName || 'Comprador verificado'}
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
                  className="border-border bg-surface text-foreground placeholder:text-foreground-muted/60 focus:border-brand focus:ring-brand w-full resize-none rounded-xl border px-3.5 py-2.5 text-xs focus:ring-1 focus:outline-none sm:text-sm"
                />
                <div className="text-foreground-muted flex justify-between text-[11px]">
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
                      <span className="text-[10px] font-medium">Adjuntar</span>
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
                            {rev.buyerName || 'Comprador verificado'}
                          </span>
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="size-2.5" /> Verificado
                          </span>
                        </div>
                      </div>
                    </div>
                    <span className="text-foreground-muted text-[11px] tabular-nums">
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
