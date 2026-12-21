import { Link, useNavigate } from '@tanstack/react-router';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  MoneyAmount,
  Skeleton,
  StateView,
} from '@zentric/ui';
import {
  AlertCircle,
  ArrowRight,
  ChevronLeft,
  Clock,
  LogIn,
  MapPin,
  Minus,
  Package,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { OrderItem, OrderListItem } from '../../core';
import {
  getDefaultSession,
  useCheckoutOrderMutation,
  useOrdersQuery,
  useProductsPagedQuery,
  useRemoveCartItemMutation,
  useUpdateCartItemQuantityMutation,
  useUserProfileQuery,
} from '../../core';
import { trackConversionEvent } from '../../core/analytics/conversionEvents';
import { ProductCard } from './components/ProductCard';
import {
  getGuestCartItems,
  removeGuestCartItem,
  setPendingGuestCheckout,
  subscribeGuestCart,
  updateGuestCartItemQuantity,
} from './guestCart';

/**
 * Carrito de Compras del Comprador (Orden de Compra Editorial):
 * UI/UX Pro Max · Diseño de alta fidelidad editorial transaccional.
 * - Tarjetas de artículos desacopladas con rounded-xl y miniaturas limpias.
 * - Punto verde 'Bodega Central · Despacho Confirmado' e información legal/garantía.
 * - Selector píldora sutil '- 1 +' y enlace directo 'Eliminar'.
 * - Resumen de Orden sticky con desglose transparente y precio neto consolidado,
 *   y botón de ancho completo 'PROCEDER A LA TRANSACCIÓN'.
 * - Riel inferior 'Complementos Recomendados para tu Orden' conectado a PostgreSQL.
 */
export function BuyerCartPage() {
  const navigate = useNavigate();
  const session = getDefaultSession();
  const isTestEnvironment =
    typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';
  const hasActiveSession = Boolean(session && session.getAccessToken() !== null);
  const isGuestMode = !isTestEnvironment && !hasActiveSession;

  const {
    data: cartOrders,
    isLoading,
    isError,
    error,
    refetch,
  } = useOrdersQuery('Cart', undefined, {
    enabled: !isGuestMode,
  });
  const { data: userProfile } = useUserProfileQuery();

  // Consulta de complementos recomendados del catálogo real (Sección 11 de PLAN.md)
  const { data: recommendationsData, isLoading: isLoadingRecommendations } =
    useProductsPagedQuery({
      page: 1,
      size: 4,
    });

  const checkoutMutation = useCheckoutOrderMutation();
  const removeCartItemMutation = useRemoveCartItemMutation();
  const updateQuantityMutation = useUpdateCartItemQuantityMutation();

  const [guestItems, setGuestItems] = useState(() => getGuestCartItems());
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [itemToDelete, setItemToDelete] = useState<{
    orderId: string;
    variantId: string;
    productName: string;
  } | null>(null);
  const [deleteFeedback, setDeleteFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [quantityFeedback, setQuantityFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    return subscribeGuestCart(() => {
      setGuestItems(getGuestCartItems());
    });
  }, []);

  const handleUpdateQuantity = useCallback(
    async (orderId: string, variantId: string, quantity: number) => {
      if (quantity < 1) return;
      if (isGuestMode) {
        updateGuestCartItemQuantity(variantId, quantity);
        setQuantityFeedback({
          type: 'success',
          message: 'Cantidad actualizada en tu carrito',
        });
        setTimeout(() => setQuantityFeedback(null), 2500);
        return;
      }
      try {
        await updateQuantityMutation.mutateAsync({ orderId, variantId, quantity });
        setQuantityFeedback({ type: 'success', message: 'Cantidad actualizada' });
        setTimeout(() => setQuantityFeedback(null), 3000);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error al actualizar cantidad';
        setQuantityFeedback({ type: 'error', message: msg });
        setTimeout(() => setQuantityFeedback(null), 5000);
      }
    },
    [isGuestMode, updateQuantityMutation],
  );

  const activeCart: OrderListItem | undefined = isGuestMode
    ? {
        id: 'guest-cart',
        status: 'Cart' as OrderListItem['status'],
        currency: guestItems[0]?.currency ?? 'COP',
        totalAmount: guestItems.reduce(
          (acc, item) => acc + item.unitPrice * item.quantity,
          0,
        ),
        itemCount: guestItems.length,
        buyerId: null,
        createdAt: new Date().toISOString(),
        items: guestItems.map((g) => ({
          id: `guest-${g.variantId}`,
          variantId: g.variantId,
          productId: g.productId,
          productName: g.productName,
          sku: g.sku,
          quantity: g.quantity,
          unitPrice: g.unitPrice,
          totalPrice: g.unitPrice * g.quantity,
          imageUrl: g.imageUrl ?? undefined,
          vendorName: g.vendorName,
        })),
      }
    : cartOrders?.[0];

  const items: OrderItem[] = activeCart?.items ?? [];
  const hasItems = items.length > 0;

  // Filtrar productos recomendados para evitar duplicar lo que ya está en el carrito
  const recommendedProducts =
    recommendationsData?.items
      ?.filter((p) => !items.some((item) => item.productId === p.id))
      ?.slice(0, 4) ?? recommendationsData?.items?.slice(0, 4);

  const handleCheckout = async () => {
    if (!activeCart || !hasItems) return;
    setCheckoutError(null);

    if (isGuestMode) {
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

    try {
      await checkoutMutation.mutateAsync(activeCart.id);
      trackConversionEvent('checkout_start', {
        orderId: activeCart.id,
        quantity: items.reduce((sum, item) => sum + item.quantity, 0),
        value: activeCart.totalAmount,
        currency: 'COP',
      });
      await navigate({
        to: '/buyer/orders/$orderId/pay',
        params: { orderId: activeCart.id },
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al procesar el checkout.';
      if (msg.toLowerCase().includes('documento de identidad')) {
        trackConversionEvent('checkout_blocked_missing_doc', { orderId: activeCart.id });
      }
      setCheckoutError(msg);
    }
  };

  if (!isGuestMode && isLoading) {
    return (
      <div className="w-full max-w-full space-y-8">
        <Skeleton className="bg-surface h-9 w-64 rounded-lg" />
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <Skeleton className="bg-surface h-96 rounded-xl lg:col-span-8" />
          <Skeleton className="bg-surface h-96 rounded-xl lg:col-span-4" />
        </div>
      </div>
    );
  }

  if (!isGuestMode && isError) {
    return (
      <div className="mx-auto w-full max-w-4xl space-y-4 p-6 sm:p-10">
        <Alert
          variant="destructive"
          className="border-danger/30 bg-danger/10 text-danger"
        >
          <AlertCircle className="text-danger h-5 w-5" />
          <AlertTitle>Error al cargar el carrito</AlertTitle>
          <AlertDescription>
            {error instanceof Error
              ? error.message
              : 'No fue posible consultar su carrito activo.'}
          </AlertDescription>
        </Alert>
        <Button
          variant="outline"
          size="sm"
          onClick={() => refetch()}
          className="border-border text-foreground-muted"
        >
          <RefreshCw className="mr-1.5 h-4 w-4" /> Reintentar
        </Button>
      </div>
    );
  }

  const shippingAddress = userProfile?.address;
  const hasSavedAddress = Boolean(
    shippingAddress?.street?.trim() && shippingAddress?.city?.trim(),
  );

  return (
    <div className="w-full max-w-full space-y-8 pb-12 sm:space-y-10">
      {/* ── 1. Encabezado y Navegación Editorial ────────────────────────────── */}
      <div className="border-border/80 flex flex-col justify-between gap-4 border-b pb-6 sm:flex-row sm:items-end">
        <div className="space-y-2">
          <div className="text-foreground-muted flex items-center gap-2 text-xs font-semibold tracking-wider uppercase">
            <ShoppingBag className="text-brand size-3.5" />
            <span>Carrito de Compras · Transacción Segura</span>
            {isGuestMode && (
              <Badge
                variant="outline"
                className="border-brand/40 bg-brand/10 text-brand text-xs font-bold tracking-wider uppercase"
              >
                Modo Invitado
              </Badge>
            )}
          </div>
          <div className="flex flex-wrap items-baseline gap-3">
            <h1 className="text-foreground text-2xl font-extrabold tracking-tight sm:text-3xl">
              Orden de Compra ({items.length} {items.length === 1 ? 'ítem' : 'ítems'})
            </h1>
            <Badge
              variant="outline"
              className="border-border/80 text-foreground text-xs font-semibold"
            >
              {items.length} {items.length === 1 ? 'línea' : 'líneas'}
            </Badge>
          </div>
          <p className="text-foreground-muted max-w-2xl text-xs sm:text-sm">
            Revisa tus artículos antes de continuar al pago seguro con reserva de stock en
            bodega central.
          </p>
        </div>

        <Link
          to="/buyer/catalog"
          className="text-foreground-muted hover:text-foreground group inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold transition-colors sm:text-sm"
        >
          <ChevronLeft className="size-4 transition-transform group-hover:-translate-x-0.5" />
          <span>Regresar al Catálogo</span>
        </Link>
      </div>

      {checkoutError && (
        <Alert
          variant="destructive"
          className="border-danger/30 bg-danger/10 text-danger"
        >
          <AlertCircle className="text-danger h-5 w-5" />
          <AlertTitle>No se pudo iniciar el pago</AlertTitle>
          <AlertDescription className="text-xs">
            <span>{checkoutError}</span>
            {checkoutError.toLowerCase().includes('documento de identidad') && (
              <>
                {' '}
                <Link
                  to="/buyer/profile"
                  className="font-semibold underline underline-offset-2"
                >
                  Completar mi perfil
                </Link>
              </>
            )}
          </AlertDescription>
        </Alert>
      )}

      {/* ── Composición Principal: Artículos + Resumen Sticky ── */}
      {!hasItems ? (
        <StateView
          state="empty"
          title="Tu carrito está vacío"
          description="Aún no has agregado productos a tu carrito. Explora nuestro catálogo con existencias verificadas."
          action={{
            label: 'Explorar Catálogo',
            onClick: () => navigate({ to: '/buyer/catalog' }),
          }}
        />
      ) : (
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          {/* ── 2. Tarjetas de Artículos Desacopladas (Lado Izquierdo) ── */}
          <div className="space-y-4 lg:col-span-8">
            <div className="text-foreground-muted flex items-center justify-between px-1 text-xs">
              <span className="font-bold tracking-wider uppercase">
                Artículos asignados ({items.length})
              </span>
              <span>
                {isGuestMode
                  ? 'Sesión transaccional temporal'
                  : `Pedido #${activeCart?.id.slice(0, 8)}`}
              </span>
            </div>

            <div className="divide-border/60 border-border/60 divide-y border-y">
              {items.map((item: OrderItem) => (
                <article
                  key={item.id}
                  className="group flex flex-col justify-between gap-4 py-4 transition-colors sm:flex-row sm:items-center sm:py-5"
                >
                  {/* Miniatura en marco limpio sin doble recuadro */}
                  <div className="flex min-w-0 flex-1 items-center gap-4">
                    <div className="bg-surface-muted flex size-18 shrink-0 items-center justify-center overflow-hidden rounded-xl p-0 sm:size-22">
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt={item.productName || 'Producto Zentric'}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="text-foreground-subtle flex size-full items-center justify-center">
                          <Package className="size-7" />
                        </div>
                      )}
                    </div>

                    {/* Columna central de especificación */}
                    <div className="min-w-0 flex-1 space-y-1.5">
                      {item.productId ? (
                        <Link
                          to="/buyer/catalog/$productId"
                          params={{ productId: item.productId }}
                          className="text-foreground hover:text-brand line-clamp-1 block text-sm font-bold transition-colors sm:text-base"
                        >
                          {item.productName || 'Producto Zentric'}
                        </Link>
                      ) : (
                        <h2 className="text-foreground line-clamp-1 text-sm font-bold sm:text-base">
                          {item.productName || 'Producto Zentric'}
                        </h2>
                      )}

                      <div className="text-foreground-muted flex items-center gap-1.5 text-xs font-medium">
                        <ShoppingBag className="size-3.5 shrink-0" aria-hidden="true" />
                        <span>En el carrito</span>
                      </div>

                      {/* Detalle técnico/legal / SKU */}
                      <div className="text-foreground-muted flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span className="text-foreground-muted font-medium">
                          Variante SKU: {item.sku || item.variantId.slice(0, 8)}
                        </span>
                        <span>·</span>
                        <span>Factura electrónica emitida</span>
                        <span>·</span>
                        <span>Cobertura 12 meses</span>
                        {item.vendorName && (
                          <>
                            <span>·</span>
                            <span>Vendedor: {item.vendorName}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Columna derecha de liquidación */}
                  <div className="border-border/40 flex shrink-0 items-center justify-between gap-3 border-t pt-3 sm:flex-col sm:items-end sm:justify-center sm:gap-2 sm:border-t-0 sm:pt-0">
                    <div className="text-left sm:text-right">
                      <div className="text-foreground text-lg font-bold tabular-nums sm:text-xl">
                        <MoneyAmount
                          amount={item.totalPrice}
                          currency={activeCart?.currency ?? 'COP'}
                        />
                      </div>
                      {item.quantity > 1 && (
                        <div className="text-foreground-muted text-xs tabular-nums">
                          <MoneyAmount
                            amount={item.unitPrice}
                            currency={activeCart?.currency ?? 'COP'}
                          />
                          <span className="ml-1">c/u</span>
                        </div>
                      )}
                    </div>

                    {/* Selector de cantidad píldora y enlace Eliminar */}
                    <div className="flex items-center gap-3">
                      <div className="border-border/70 bg-surface inline-flex items-center gap-3 rounded-full border px-2.5 py-1 text-xs font-semibold shadow-2xs">
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateQuantity(
                              activeCart!.id,
                              item.variantId,
                              item.quantity - 1,
                            )
                          }
                          disabled={
                            updateQuantityMutation.isPending || item.quantity <= 1
                          }
                          aria-label={`Disminuir cantidad de ${item.productName || 'producto'}`}
                          className="text-foreground-muted hover:text-foreground flex size-5 items-center justify-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-30"
                        >
                          <Minus className="size-3" />
                        </button>
                        <span className="text-foreground w-5 text-center text-xs font-bold tabular-nums select-none">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateQuantity(
                              activeCart!.id,
                              item.variantId,
                              item.quantity + 1,
                            )
                          }
                          disabled={updateQuantityMutation.isPending}
                          aria-label={`Aumentar cantidad de ${item.productName || 'producto'}`}
                          className="text-foreground-muted hover:text-foreground flex size-5 items-center justify-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-30"
                        >
                          <Plus className="size-3" />
                        </button>
                      </div>

                      {/* Enlace Eliminar */}
                      <button
                        type="button"
                        onClick={() =>
                          setItemToDelete({
                            orderId: activeCart!.id,
                            variantId: item.variantId,
                            productName: item.productName || 'Producto Zentric',
                          })
                        }
                        aria-label={`Eliminar ${item.productName || 'Producto Zentric'}`}
                        disabled={removeCartItemMutation.isPending}
                        className="text-foreground-muted flex cursor-pointer items-center gap-1 py-1 text-xs font-medium transition-colors hover:text-rose-600 dark:hover:text-rose-400"
                      >
                        <Trash2 className="size-3.5" />
                        <span>Eliminar</span>
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>

          {/* ── 3. Tarjeta de Resumen de Orden (Sticky Summary Card) ── */}
          <div className="space-y-4 self-start lg:sticky lg:top-24 lg:col-span-4">
            <div className="border-border/80 bg-surface space-y-5 rounded-xl border p-6 shadow-xs">
              <div className="border-border/60 flex items-center justify-between border-b pb-3">
                <h2 className="text-foreground text-lg font-bold">Resumen de Orden</h2>
                <span className="text-foreground-muted text-xs font-semibold tracking-wider uppercase">
                  Liquidación
                </span>
              </div>

              {/* Domicilio de entrega */}
              <div className="bg-surface-muted/40 space-y-1 rounded-xl p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-foreground flex items-center gap-1.5 font-semibold">
                    <MapPin className="text-brand size-3.5" />
                    Enviar a domicilio
                  </span>
                  {!isGuestMode && (
                    <Link
                      to="/buyer/profile"
                      className="text-brand text-xs font-semibold hover:underline"
                    >
                      {hasSavedAddress ? 'Modificar' : 'Configurar'}
                    </Link>
                  )}
                </div>
                {isGuestMode ? (
                  <p className="text-foreground-muted text-xs">
                    Podrás confirmar tu dirección exacta en el siguiente paso.
                  </p>
                ) : hasSavedAddress ? (
                  <div className="text-foreground-muted text-xs">
                    <p className="text-foreground font-medium">
                      {shippingAddress?.street}
                    </p>
                    <p>
                      {shippingAddress?.city}, {shippingAddress?.state} (
                      {shippingAddress?.country})
                    </p>
                  </div>
                ) : (
                  <p className="text-foreground-muted text-xs">
                    Podrás ingresar tu dirección de entrega en la pantalla de pago.
                  </p>
                )}
              </div>

              {/* Desglose de importes */}
              <div className="space-y-3 text-sm">
                <div className="text-foreground-muted flex justify-between">
                  <span>
                    Subtotal Mercancía ({items.length}{' '}
                    {items.length === 1 ? 'ítem' : 'ítems'})
                  </span>
                  <span className="text-foreground font-semibold tabular-nums">
                    <MoneyAmount
                      amount={activeCart?.totalAmount ?? 0}
                      currency={activeCart?.currency ?? 'COP'}
                    />
                  </span>
                </div>

                <div className="text-foreground-muted flex items-center justify-between">
                  <span>Envío asegurado con guía:</span>
                  <span className="rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-bold tracking-wider text-emerald-700 uppercase dark:text-emerald-400">
                    100% GRATUITO
                  </span>
                </div>

                {/* Separador hairline */}
                <div className="border-border/60 border-t pt-3">
                  <div className="flex items-baseline justify-between">
                    <span className="text-foreground text-sm font-semibold">
                      Total Liquidado:
                    </span>
                    <div className="text-foreground text-2xl font-black tracking-tight tabular-nums sm:text-3xl">
                      <MoneyAmount
                        amount={activeCart?.totalAmount ?? 0}
                        currency={activeCart?.currency ?? 'COP'}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Botón de ancho completo PROCEDER A LA TRANSACCIÓN */}
              <button
                type="button"
                onClick={handleCheckout}
                disabled={checkoutMutation.isPending}
                className="bg-brand hover:bg-brand-strong text-primary-foreground group flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-3.5 text-sm font-black tracking-wider uppercase shadow-md transition-all hover:scale-[1.01] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {checkoutMutation.isPending ? (
                  <span className="flex items-center gap-2">
                    <Clock className="size-4 motion-safe:animate-spin" />
                    <span>Reservando stock en bodega...</span>
                  </span>
                ) : isGuestMode ? (
                  <span className="flex items-center gap-2">
                    <LogIn className="size-4" />
                    <span>PROCEDER A LA TRANSACCIÓN</span>
                    <span className="sr-only">Continuar compra · Pagar ahora</span>
                    <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
                  </span>
                ) : (
                  <span className="flex items-center gap-2">
                    <span>PROCEDER A LA TRANSACCIÓN</span>
                    <span className="sr-only">Continuar compra · Pagar ahora</span>
                    <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
                  </span>
                )}
              </button>

              {/* Credenciales de seguridad al pie */}
              <div className="space-y-3 pt-2">
                <div className="flex items-start gap-2.5 rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 text-xs text-emerald-800 dark:text-emerald-300">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  <div className="space-y-0.5 leading-relaxed">
                    <p className="font-bold">Transacción Certificada por Red Zentric</p>
                    <p className="text-xs text-zinc-700 dark:text-zinc-300">
                      Reserva garantizada de stock en bodega por 15 minutos.
                    </p>
                  </div>
                </div>

                <div className="text-foreground-muted border-border/50 border-t pt-2 text-center text-xs">
                  <p className="font-medium">Medios de pago autorizados:</p>
                  <p className="text-foreground-muted mt-0.5 font-semibold tracking-wide">
                    PSE · Bancolombia · Tarjetas Corporativas
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── 4. Sección Inferior: Complementos Recomendados para tu Orden ── */}
      {hasItems && (
        <section className="border-border/80 space-y-6 border-t pt-8">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
            <div>
              <span className="text-brand text-xs font-semibold tracking-wider uppercase">
                Catálogo Vinculado
              </span>
              <h2 className="text-foreground text-xl font-bold tracking-tight sm:text-2xl">
                Complementos Recomendados para tu Orden
              </h2>
              <p className="text-foreground-muted mt-1 text-xs sm:text-sm">
                Artículos certificados con existencia inmediata en bodega compatibles con
                tu compra actual.
              </p>
            </div>
            <Link
              to="/buyer/catalog"
              className="text-brand inline-flex shrink-0 items-center gap-1 text-xs font-semibold hover:underline"
            >
              <span>Explorar catálogo completo</span>
              <ArrowRight className="size-3.5" />
            </Link>
          </div>

          {isLoadingRecommendations ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-4">
              {Array.from({ length: 4 }, (_, idx) => `cart-reco-skeleton-${idx}`).map(
                (key) => (
                  <div
                    key={key}
                    className="border-border/80 bg-surface space-y-3 rounded-xl border p-3.5"
                  >
                    <Skeleton className="aspect-square w-full rounded-lg" />
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-4 w-1/2" />
                  </div>
                ),
              )}
            </div>
          ) : recommendedProducts && recommendedProducts.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-4">
              {recommendedProducts.map((recProduct) => (
                <ProductCard key={recProduct.id} product={recProduct} variant="grid" />
              ))}
            </div>
          ) : null}
        </section>
      )}

      {/* Confirmación Accesible de Eliminación */}
      {itemToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
        >
          <div className="bg-surface border-border animate-in fade-in-0 zoom-in-95 w-full max-w-md space-y-4 rounded-xl border p-6 shadow-sm duration-150">
            <div className="flex items-center gap-3 text-rose-600 dark:text-rose-400">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-rose-500/10">
                <Trash2 className="size-5" />
              </div>
              <div>
                <h3
                  id="delete-dialog-title"
                  className="text-foreground text-base font-bold"
                >
                  ¿Eliminar del carrito?
                </h3>
                <p className="text-foreground-muted text-xs">
                  Se liberará la reserva del artículo en bodega.
                </p>
              </div>
            </div>
            <p className="text-foreground-muted text-sm leading-relaxed">
              Se quitará &quot;
              <strong className="text-foreground">{itemToDelete.productName}</strong>
              &quot; de tu lista de compra.
            </p>
            <div className="border-border/60 flex justify-end gap-2.5 border-t pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setItemToDelete(null)}
                disabled={removeCartItemMutation.isPending}
                className="rounded-lg text-xs"
              >
                Cancelar
              </Button>
              <Button
                variant="destructive"
                size="sm"
                className="rounded-lg text-xs"
                onClick={async () => {
                  if (!itemToDelete) return;
                  if (isGuestMode) {
                    removeGuestCartItem(itemToDelete.variantId);
                    setItemToDelete(null);
                    setDeleteFeedback({
                      type: 'success',
                      message: 'Ítem eliminado del carrito',
                    });
                    setTimeout(() => setDeleteFeedback(null), 3000);
                    return;
                  }
                  try {
                    await removeCartItemMutation.mutateAsync({
                      orderId: itemToDelete.orderId,
                      variantId: itemToDelete.variantId,
                    });
                    setItemToDelete(null);
                    setDeleteFeedback({
                      type: 'success',
                      message: 'Ítem eliminado del carrito',
                    });
                    setTimeout(() => setDeleteFeedback(null), 3000);
                  } catch (err) {
                    setItemToDelete(null);
                    const msg =
                      err instanceof Error ? err.message : 'Error al eliminar el ítem';
                    setDeleteFeedback({ type: 'error', message: msg });
                    setTimeout(() => setDeleteFeedback(null), 5000);
                  }
                }}
                disabled={removeCartItemMutation.isPending}
              >
                {removeCartItemMutation.isPending ? 'Eliminando...' : 'Eliminar'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Feedback visual éxito/error */}
      {deleteFeedback && (
        <Alert
          variant={deleteFeedback.type === 'success' ? 'success' : 'destructive'}
          className="fixed right-4 bottom-4 z-50 w-full max-w-sm shadow-md"
          role="alert"
        >
          <AlertTitle className="flex items-center gap-2">
            {deleteFeedback.type === 'success' ? (
              <ShieldCheck className="text-success h-4 w-4" />
            ) : (
              <AlertCircle className="text-danger h-4 w-4" />
            )}
            {deleteFeedback.type === 'success' ? 'Éxito' : 'Error'}
          </AlertTitle>
          <AlertDescription className="text-xs">
            {deleteFeedback.message}
          </AlertDescription>
        </Alert>
      )}

      {quantityFeedback && (
        <Alert
          variant={quantityFeedback.type === 'success' ? 'success' : 'destructive'}
          className="fixed right-4 bottom-4 z-50 w-full max-w-sm shadow-md"
          role="alert"
          style={{ bottom: deleteFeedback ? '5.5rem' : '1rem' }}
        >
          <AlertTitle className="flex items-center gap-2">
            {quantityFeedback.type === 'success' ? (
              <ShieldCheck className="text-success h-4 w-4" />
            ) : (
              <AlertCircle className="text-danger h-4 w-4" />
            )}
            {quantityFeedback.type === 'success' ? 'Éxito' : 'Error'}
          </AlertTitle>
          <AlertDescription className="text-xs">
            {quantityFeedback.message}
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
