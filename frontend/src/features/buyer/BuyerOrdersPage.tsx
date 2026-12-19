import { Link } from '@tanstack/react-router';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  MoneyAmount,
  Skeleton,
  StatCard,
  StateView,
  StatusBadge,
} from '@zentric/ui';
import {
  Check,
  CheckCircle,
  Clock,
  Copy,
  CreditCard,
  Eye,
  Package,
  RefreshCw,
  RotateCcw,
  ShoppingBag,
  Truck,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import {
  NOMBRES_DE_ESTADO_DE_DEVOLUCION,
  NOMBRES_DE_ESTADO_DE_PEDIDO,
  type OrderListItem,
  OrderStatus,
  type ReturnRequest,
  TONOS_DE_ESTADO_DE_DEVOLUCION,
  TONOS_DE_ESTADO_DE_PEDIDO,
  useCancelOrderMutation,
  useOrdersQuery,
  useProductsPagedQuery,
  useReturnsQuery,
} from '../../core';
import { getProductImageUrl } from './productImages';

/**
 * Historial de Pedidos del Comprador (Frontend-Role-Modules sección 2.4).
 * - Los pedidos en `PendingPayment` solo permanecen en "Pendientes de Pago" mientras su
 *   ventana de 15 minutos esté vigente (`expiresAt > now`). Si expiran, salen de la lista.
 * - Incluye botón "Cancelar pedido" para liberar manualmente la reserva sin esperar 15 minutos.
 * - Todos los elementos (título del pedido, productos, miniaturas y devoluciones) son clicables.
 */
export function BuyerOrdersPage() {
  const [selectedStatus, setSelectedStatus] = useState<string>('All');
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);
  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(null);
  const {
    data: orders,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useOrdersQuery();
  const { data: productsResult } = useProductsPagedQuery();
  const products = productsResult?.items ?? [];
  const { data: returns } = useReturnsQuery();
  const cancelOrderMutation = useCancelOrderMutation();
  const buyerReturns = returns ?? [];

  const handleCopyOrderId = (id: string) => {
    try {
      void navigator.clipboard?.writeText(id);
      setCopiedOrderId(id);
      setTimeout(() => setCopiedOrderId(null), 2500);
    } catch {
      // Fallback silencioso si el portapapeles no está disponible
    }
  };

  const handleCancelPendingOrder = async (orderId: string) => {
    setCancellingOrderId(orderId);
    try {
      await cancelOrderMutation.mutateAsync(orderId);
      void refetch();
    } finally {
      setCancellingOrderId(null);
    }
  };

  const allOrders = orders ?? [];

  const isPendingPaymentActive = (o: OrderListItem): boolean => {
    if (o.status !== OrderStatus.PendingPayment) return false;
    // El backend es la autoridad sobre la ventana de 15 min (expiresAt/canStillPay).
    // El frontend solo refleja ese veredicto para evitar desfases por reloj del cliente.
    if (o.canStillPay === false) return false;
    return true;
  };

  // Excluir carritos abiertos y pedidos pendientes de pago cuyo tiempo de checkout de 15 min ya expiró
  const nonCartOrders = allOrders.filter((o: OrderListItem) => {
    if (o.status === OrderStatus.Cart) return false;
    if (o.status === OrderStatus.PendingPayment) {
      return isPendingPaymentActive(o);
    }
    return true;
  });

  // Métricas para el Hero KPI Strip
  const pendingPaymentOrders = nonCartOrders.filter((o: OrderListItem) =>
    isPendingPaymentActive(o),
  );
  const deliveredOrders = nonCartOrders.filter(
    (o: OrderListItem) => o.status === OrderStatus.Delivered,
  );
  const paidOrDispatchedOrders = nonCartOrders.filter(
    (o: OrderListItem) =>
      o.status === OrderStatus.Paid || o.status === OrderStatus.Dispatched,
  );

  // Filtrado de lista por estado
  const filteredOrders = nonCartOrders.filter((o: OrderListItem) => {
    if (selectedStatus === 'All') return true;
    return o.status === selectedStatus;
  });

  if (isLoading) {
    return (
      <div className="w-full max-w-full space-y-8" role="status" aria-busy="true">
        <Skeleton className="bg-surface-muted h-8 w-48" />
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
          <Skeleton className="bg-surface-muted h-28 rounded-xl" />
          <Skeleton className="bg-surface-muted h-28 rounded-xl" />
          <Skeleton className="bg-surface-muted h-28 rounded-xl" />
        </div>
        <Skeleton className="bg-surface-muted h-80 rounded-xl" />
        <span className="sr-only">Cargando historial de pedidos…</span>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="mx-auto w-full max-w-4xl space-y-4 p-6 sm:p-10">
        <Alert
          variant="destructive"
          className="border-danger/30 bg-danger/10 text-danger"
        >
          <AlertTitle>Error al cargar el historial de pedidos</AlertTitle>
          <AlertDescription>
            {error instanceof Error
              ? error.message
              : 'No fue posible consultar sus compras.'}
          </AlertDescription>
        </Alert>
        <Button
          variant="outline"
          size="sm"
          onClick={() => refetch()}
          className="border-border text-foreground-muted transition-all active:scale-[0.98]"
        >
          <RefreshCw className="mr-1.5 h-4 w-4" /> Reintentar
        </Button>
      </div>
    );
  }

  return (
    <div className="w-full max-w-full space-y-8">
      {/* ── Encabezado ─────────────────────────────────────────────────── */}
      <div className="border-border flex flex-col justify-between gap-4 border-b pb-6 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h1 className="text-foreground font-sans text-2xl font-bold tracking-tight sm:text-3xl">
              Mis Pedidos
            </h1>
            <Badge
              variant="outline"
              className="border-border/80 text-foreground text-xs font-semibold"
            >
              {nonCartOrders.length} totales
            </Badge>
          </div>
          <p className="text-foreground-muted text-sm">
            Historial de transacciones, estado de despachos y facturas tributarias de la
            plataforma.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
            className="border-border text-foreground-muted hover:text-foreground"
          >
            <RefreshCw
              className={`mr-1.5 h-3.5 w-3.5 ${isFetching ? 'motion-safe:animate-spin' : ''}`}
            />
            Refrescar
          </Button>

          <Link to="/buyer/cart">
            <Button
              variant="secondary"
              size="sm"
              className="bg-surface border-border text-brand border"
            >
              <ShoppingBag className="mr-1.5 h-4 w-4" /> Ver Carrito
            </Button>
          </Link>
        </div>
      </div>

      {/* ── Hero KPI Strip Asimétrico ───────────────────────────────────── */}
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
        <StatCard
          title="Pendientes de Pago (15 min)"
          value={pendingPaymentOrders.length.toString()}
          badge={{
            label: pendingPaymentOrders.length > 0 ? 'Acción Requerida' : 'Al Día',
            tone: pendingPaymentOrders.length > 0 ? 'warning' : 'neutral',
          }}
          icon={Clock}
          subtitle="Pedidos en ventana de checkout atómico"
        />
        <StatCard
          title="En Proceso y Despacho"
          value={paidOrDispatchedOrders.length.toString()}
          badge={{ label: 'En Ruta', tone: 'info' }}
          icon={Truck}
          subtitle="Pagados y en preparación o en camino"
        />
        <StatCard
          title="Entregados"
          value={deliveredOrders.length.toString()}
          badge={{ label: 'Completados', tone: 'success' }}
          icon={CheckCircle}
          subtitle="Entregas completadas satisfactoriamente"
        />
      </div>

      {/* ── Seguimiento de Devoluciones y Garantías Activas (Clicables) ── */}
      {buyerReturns.length > 0 && (
        <div className="border-border bg-surface space-y-3 rounded-none border p-5">
          <div className="border-border flex flex-wrap items-center justify-between gap-2 border-b pb-3">
            <div className="flex items-center gap-2">
              <RotateCcw className="text-brand h-4 w-4" />
              <h2 className="text-foreground font-sans text-sm font-bold">
                Mis Solicitudes de Devolución y Garantía
              </h2>
            </div>
            <Badge
              variant="outline"
              className="border-border text-foreground rounded-full text-xs font-semibold"
            >
              {buyerReturns.length}{' '}
              {buyerReturns.length === 1 ? 'expediente' : 'expedientes'}
            </Badge>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {buyerReturns.map((ret: ReturnRequest) => (
              <Link
                key={ret.id}
                to="/buyer/orders/$orderId"
                params={{ orderId: ret.customerOrderId }}
                className="border-border bg-surface-muted/30 hover:border-brand/50 hover:bg-surface-muted flex items-center justify-between gap-3 rounded-none border p-3.5 text-xs transition-colors"
              >
                <div className="space-y-0.5">
                  <div className="text-foreground hover:text-brand font-bold">
                    Devolución #{ret.id.slice(0, 8).toUpperCase()}
                  </div>
                  <div className="text-foreground-muted text-xs">
                    Pedido #{ret.customerOrderId.slice(0, 8).toUpperCase()} · Cant:{' '}
                    {ret.quantity} ud(s)
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <StatusBadge tone={TONOS_DE_ESTADO_DE_DEVOLUCION[ret.status]}>
                    {NOMBRES_DE_ESTADO_DE_DEVOLUCION[ret.status]}
                  </StatusBadge>
                  <span className="text-foreground-muted text-xs">
                    {ret.isGoodCondition
                      ? 'Inspección: Intacto'
                      : 'Inspección física en proceso'}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* ── Filtros por Estado (Pills) ── */}
      <div className="flex scrollbar-none items-center gap-2 overflow-x-auto pb-2">
        {[
          { id: 'All', label: 'Todos' },
          { id: OrderStatus.PendingPayment, label: 'Pendientes de Pago' },
          { id: OrderStatus.Paid, label: 'Pagados' },
          { id: OrderStatus.Dispatched, label: 'Despachados' },
          { id: OrderStatus.Delivered, label: 'Entregados' },
          { id: OrderStatus.Cancelled, label: 'Cancelados' },
        ].map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setSelectedStatus(f.id)}
            className={`rounded-full px-4 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              selectedStatus === f.id
                ? 'bg-brand text-primary-foreground font-semibold'
                : 'bg-surface text-foreground-muted hover:text-foreground hover:bg-surface-muted border-border border'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* ── Lista de Pedidos ────────────────────────────────────────────── */}
      {filteredOrders.length === 0 ? (
        <StateView
          state="empty"
          title="No se encontraron pedidos"
          description={
            selectedStatus !== 'All'
              ? 'No tienes pedidos registrados en el estado seleccionado.'
              : 'Aún no has confirmado ningún pedido. Explora el catálogo para comenzar.'
          }
          action={
            selectedStatus !== 'All'
              ? {
                  label: 'Mostrar todos',
                  onClick: () => setSelectedStatus('All'),
                }
              : {
                  label: 'Explorar Catálogo',
                  onClick: () => window.location.assign('/buyer/catalog'),
                }
          }
        />
      ) : (
        <div className="space-y-6">
          {filteredOrders.map((order: OrderListItem) => {
            const isPendingPayment = order.status === OrderStatus.PendingPayment;
            const isDelivered = order.status === OrderStatus.Delivered;

            return (
              <div
                key={order.id}
                className={`bg-surface overflow-hidden rounded-none border transition-all ${
                  isPendingPayment
                    ? 'border-warning/50 shadow-warning/5 shadow-md'
                    : 'border-border hover:border-brand/40 shadow-2xs'
                }`}
              >
                {/* ── Cabecera del Pedido ── */}
                <div className="border-border bg-surface-muted/30 flex flex-wrap items-center justify-between gap-3 border-b p-4 sm:px-6">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-1.5">
                      <Link
                        to="/buyer/orders/$orderId"
                        params={{ orderId: order.id }}
                        className="text-foreground hover:text-brand text-sm font-bold transition-colors"
                      >
                        Pedido #{order.id.slice(0, 8).toUpperCase()}
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleCopyOrderId(order.id)}
                        className="text-foreground-muted hover:bg-surface-muted hover:text-foreground border-border inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors"
                        title="Copiar ID completo del pedido"
                        aria-label="Copiar ID del pedido"
                      >
                        {copiedOrderId === order.id ? (
                          <>
                            <Check className="text-brand h-3 w-3" />
                            <span className="text-brand text-xs font-semibold">
                              ¡Copiado!
                            </span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span className="text-xs">Copiar ID</span>
                          </>
                        )}
                      </button>
                    </div>
                    <StatusBadge tone={TONOS_DE_ESTADO_DE_PEDIDO[order.status]}>
                      {NOMBRES_DE_ESTADO_DE_PEDIDO[order.status]}
                    </StatusBadge>
                    {isPendingPayment && (
                      <Badge className="bg-warning/20 text-warning border-warning/30 rounded-full text-xs font-medium">
                        <Clock className="mr-1 inline h-3 w-3" />
                        Reserva activa (15 min)
                      </Badge>
                    )}
                  </div>

                  <div className="text-foreground-muted flex items-center gap-3 text-xs">
                    <span>
                      {new Date(order.createdAt).toLocaleDateString('es-CO', {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                      })}
                    </span>
                    <span>•</span>
                    <span>
                      {order.itemCount} {order.itemCount === 1 ? 'artículo' : 'artículos'}
                    </span>
                  </div>
                </div>

                {/* ── Desglose de Artículos del Pedido (100% Clicable) ── */}
                <div className="divide-border/50 divide-y p-4 sm:p-6">
                  {order.items && order.items.length > 0 ? (
                    order.items.map((item) => {
                      const matchedProduct = products?.find((p) =>
                        p.variants?.some((v) => v.id === item.variantId),
                      );
                      const matchedVariant = matchedProduct?.variants?.find(
                        (v) => v.id === item.variantId,
                      );
                      const productName =
                        item.productName || matchedProduct?.name || 'Artículo de compra';
                      const sku = item.sku || matchedVariant?.sku;
                      const imageUrl =
                        item.imageUrl ||
                        (matchedProduct ? getProductImageUrl(matchedProduct) : '');
                      const vendorName = item.vendorName;
                      const targetProductId = item.productId || matchedProduct?.id;

                      return (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            {targetProductId ? (
                              <Link
                                to="/buyer/catalog/$productId"
                                params={{ productId: targetProductId }}
                                className="shrink-0"
                              >
                                {imageUrl ? (
                                  <img
                                    src={imageUrl}
                                    alt={productName}
                                    className="bg-surface-muted border-border hover:border-brand h-12 w-12 rounded-none border object-cover transition-colors"
                                    loading="lazy"
                                  />
                                ) : (
                                  <div className="bg-surface-muted border-border text-foreground-subtle flex h-12 w-12 items-center justify-center border">
                                    <Package className="h-5 w-5" aria-hidden="true" />
                                  </div>
                                )}
                              </Link>
                            ) : (
                              <Link
                                to="/buyer/orders/$orderId"
                                params={{ orderId: order.id }}
                                className="shrink-0"
                              >
                                {imageUrl ? (
                                  <img
                                    src={imageUrl}
                                    alt={productName}
                                    className="bg-surface-muted border-border hover:border-brand h-12 w-12 rounded-none border object-cover transition-colors"
                                    loading="lazy"
                                  />
                                ) : (
                                  <div className="bg-surface-muted border-border text-foreground-subtle flex h-12 w-12 items-center justify-center border">
                                    <Package className="h-5 w-5" aria-hidden="true" />
                                  </div>
                                )}
                              </Link>
                            )}
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center gap-2">
                                {targetProductId ? (
                                  <Link
                                    to="/buyer/catalog/$productId"
                                    params={{ productId: targetProductId }}
                                    className="text-foreground hover:text-brand truncate text-sm font-semibold transition-colors"
                                  >
                                    {productName}
                                  </Link>
                                ) : (
                                  <Link
                                    to="/buyer/orders/$orderId"
                                    params={{ orderId: order.id }}
                                    className="text-foreground hover:text-brand truncate text-sm font-semibold transition-colors"
                                  >
                                    {productName}
                                  </Link>
                                )}
                                {vendorName && (
                                  <Badge
                                    variant="outline"
                                    className="border-border text-foreground-muted shrink-0 px-1.5 py-0 text-xs font-medium"
                                  >
                                    {vendorName}
                                  </Badge>
                                )}
                              </div>
                              <div className="text-foreground-muted flex flex-wrap items-center gap-2 text-xs">
                                {sku && (
                                  <span className="text-brand text-xs font-medium">
                                    SKU: {sku}
                                  </span>
                                )}
                                <span>•</span>
                                <span>Cant: {item.quantity}</span>
                                <span>•</span>
                                <span>
                                  $
                                  {item.unitPrice.toLocaleString('es-CO', {
                                    minimumFractionDigits: 0,
                                  })}{' '}
                                  c/u
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="shrink-0 text-right">
                            <span className="text-foreground block text-sm font-bold tabular-nums">
                              $
                              {item.totalPrice.toLocaleString('es-CO', {
                                minimumFractionDigits: 0,
                              })}
                            </span>
                            <span className="text-foreground-muted text-xs">
                              {order.currency || 'COP'}
                            </span>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <Link
                      to="/buyer/orders/$orderId"
                      params={{ orderId: order.id }}
                      className="text-foreground-muted hover:text-brand flex items-center gap-2 py-2 text-xs transition-colors"
                    >
                      <Package className="text-brand h-4 w-4" />
                      <span>
                        {order.itemCount} artículo(s) procesados en esta orden. Ver
                        desglose →
                      </span>
                    </Link>
                  )}
                </div>

                {/* ── Pie del Pedido con Total y Acciones ── */}
                <div className="border-border/70 bg-surface-muted/20 flex flex-col justify-between gap-4 border-t p-4 sm:flex-row sm:items-center sm:px-6">
                  <div>
                    <span className="text-foreground-muted block text-xs font-semibold tracking-wider uppercase">
                      Importe Total
                    </span>
                    <div className="text-foreground text-xl font-bold tabular-nums">
                      <MoneyAmount amount={order.totalAmount} currency={order.currency} />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isPendingPayment && (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          pill
                          onClick={() => void handleCancelPendingOrder(order.id)}
                          disabled={
                            cancellingOrderId === order.id ||
                            cancelOrderMutation.isPending
                          }
                          className="border-danger/40 text-danger hover:bg-danger/10 rounded-full text-xs font-medium"
                        >
                          <XCircle className="mr-1.5 h-3.5 w-3.5" />
                          {cancellingOrderId === order.id
                            ? 'Cancelando...'
                            : 'Cancelar pedido'}
                        </Button>

                        <Link
                          to="/buyer/orders/$orderId/pay"
                          params={{ orderId: order.id }}
                        >
                          <Button
                            size="sm"
                            pill
                            className="bg-warning hover:bg-warning/90 text-primary-foreground shadow-warning/20 rounded-full text-xs font-bold shadow-md"
                          >
                            <CreditCard className="mr-1.5 h-3.5 w-3.5" />
                            Pagar Pedido
                          </Button>
                        </Link>
                      </>
                    )}

                    {isDelivered &&
                      (buyerReturns.some((r) => r.customerOrderId === order.id) ? (
                        <Button
                          variant="outline"
                          size="sm"
                          pill
                          disabled
                          className="border-border text-foreground-muted rounded-full text-xs opacity-60"
                        >
                          <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                          Devolución solicitada
                        </Button>
                      ) : (
                        <Link to="/buyer/returns/new" search={{ orderId: order.id }}>
                          <Button
                            variant="outline"
                            size="sm"
                            pill
                            className="border-border text-foreground-muted hover:text-foreground rounded-full text-xs"
                          >
                            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                            Devolución
                          </Button>
                        </Link>
                      ))}

                    <Link to="/buyer/orders/$orderId" params={{ orderId: order.id }}>
                      <Button
                        variant="outline"
                        size="sm"
                        pill
                        className="border-border text-foreground-muted hover:text-foreground hover:bg-surface-muted rounded-full text-xs"
                      >
                        <Eye className="mr-1.5 h-3.5 w-3.5" />
                        Ver Detalle
                      </Button>
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
