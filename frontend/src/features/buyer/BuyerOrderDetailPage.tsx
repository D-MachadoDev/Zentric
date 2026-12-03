import { useParams, Link, useNavigate } from '@tanstack/react-router';
import { useOrderQuery, useCancelOrderMutation } from '../../core';
import { useProductsPagedQuery } from '../../core';
import { useInvoicesByOrderQuery } from '../../core';
import { useFulfillmentsQuery } from '../../core';
import { useReturnsQuery } from '../../core';
import { resolveApi } from '../../core';
import {
  OrderStatus,
  InvoiceType,
  type Order,
  type OrderItem,
  type FulfillmentOrder,
  type Invoice,
  type ReturnRequest,
} from '../../core';
import {
  NOMBRES_DE_ESTADO_DE_PEDIDO,
  TONOS_DE_ESTADO_DE_PEDIDO,
  NOMBRES_DE_ESTADO_DE_DESPACHO,
  TONOS_DE_ESTADO_DE_DESPACHO,
  NOMBRES_DE_ESTADO_DE_DEVOLUCION,
  TONOS_DE_ESTADO_DE_DEVOLUCION,
} from '../../core';
import {
  Button,
  Badge,
  Skeleton,
  Alert,
  AlertTitle,
  AlertDescription,
  MoneyAmount,
  StatusBadge,
  OrderTimeline,
} from '@zentric/ui';
import {
  ArrowLeft,
  CreditCard,
  Truck,
  FileText,
  Package,
  RotateCcw,
  AlertCircle,
  ShieldCheck,
  Copy,
  Check,
  XCircle,
  Calendar,
  PackageCheck,
  Download,
  Loader2,
} from 'lucide-react';
import { useState } from 'react';
import { getProductImageUrl } from './productImages';

/**
 * Expediente de Detalle del Pedido para el Comprador (100% Perspectiva de Usuario).
 * Diseño limpio y sin jerga técnica:
 * - Estados en lenguaje humano natural con microinteracciones fluidas.
 * - Miniaturas de estudio de alta resolución sin recuadros toscos.
 * - Guías de despacho y factura electrónica directas y descargables.
 * - Trazabilidad en tiempo real con fecha estimada de entrega.
 */
export function BuyerOrderDetailPage() {
  const { orderId } = useParams({ strict: false }) as { orderId?: string };
  const navigate = useNavigate();
  const [copiedId, setCopiedId] = useState(false);
  const [copiedTracking, setCopiedTracking] = useState<string | null>(null);

  const handleCopyOrderId = () => {
    if (!orderId) return;
    try {
      void navigator.clipboard?.writeText(orderId);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2500);
    } catch {
      // Fallback
    }
  };

  const handleCopyTracking = (trk: string) => {
    try {
      void navigator.clipboard?.writeText(trk);
      setCopiedTracking(trk);
      setTimeout(() => setCopiedTracking(null), 2500);
    } catch {
      // Fallback
    }
  };

  const {
    data: orderData,
    isLoading: isLoadingOrder,
    isError: isErrorOrder,
    error: orderError,
  } = useOrderQuery(orderId ?? '');
  const { data: productsResult } = useProductsPagedQuery();
  const products = productsResult?.items ?? [];
  const cancelOrderMutation = useCancelOrderMutation();

  const { data: invoices, isLoading: isLoadingInvoices } = useInvoicesByOrderQuery(
    orderId ?? '',
  );
  const { data: fulfillments } = useFulfillmentsQuery();
  const { data: returns } = useReturnsQuery();

  const handleCancelOrder = async () => {
    if (!orderId) return;
    try {
      await cancelOrderMutation.mutateAsync(orderId);
      await navigate({ to: '/buyer/orders' });
    } catch {
      // Error manejado por estado
    }
  };

  const orderFulfillments: FulfillmentOrder[] = (fulfillments ?? []).filter(
    (f: FulfillmentOrder) => f.customerOrderId === orderId,
  );
  const orderReturns: ReturnRequest[] = (returns ?? []).filter(
    (r: ReturnRequest) => r.customerOrderId === orderId,
  );

  const masterInvoice: Invoice | undefined = (invoices ?? []).find(
    (inv: Invoice) => inv.type === InvoiceType.Master,
  );

  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  const handleDownloadInvoice = async () => {
    if (!masterInvoice) return;
    setIsDownloadingPdf(true);
    try {
      const api = resolveApi();
      const blob = await api.getInvoicePdf(masterInvoice.id);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Factura-DIAN-${masterInvoice.id.slice(0, 8).toUpperCase()}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch {
      // Fallback a impresión ante entornos locales o desconectados
      window.print();
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  if (isLoadingOrder) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <Skeleton className="bg-surface h-8 w-48 rounded-lg" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Skeleton className="bg-surface h-96 rounded-2xl lg:col-span-8" />
          <Skeleton className="bg-surface h-96 rounded-2xl lg:col-span-4" />
        </div>
      </div>
    );
  }

  if (isErrorOrder || !orderData) {
    return (
      <div className="mx-auto w-full max-w-4xl space-y-4 p-6 sm:p-10">
        <Link to="/buyer/orders">
          <Button
            variant="outline"
            size="sm"
            className="border-border text-foreground-muted rounded-full"
          >
            <ArrowLeft className="mr-1.5 h-4 w-4" /> Volver a Mis Pedidos
          </Button>
        </Link>
        <Alert
          variant="destructive"
          className="border-danger/30 bg-danger/10 text-danger rounded-xl"
        >
          <AlertCircle className="text-danger h-5 w-5" />
          <AlertTitle>Error al cargar el pedido</AlertTitle>
          <AlertDescription>
            {orderError instanceof Error
              ? orderError.message
              : 'El pedido solicitado no fue encontrado.'}
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const order = orderData as Order;
  const isPendingPayment = order.status === OrderStatus.PendingPayment;
  const isDelivered = order.status === OrderStatus.Delivered;

  // Cálculo de fecha estimada de entrega (3 a 5 días hábiles a partir de la creación)
  const orderDate = new Date(order.createdAt);
  const estimatedDeliveryDate = new Date(orderDate.getTime() + 4 * 24 * 60 * 60 * 1000);
  const estimatedDeliveryText = estimatedDeliveryDate.toLocaleDateString('es-CO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      {/* ── Encabezado Principal y Acciones ───────────────────────────── */}
      <div className="border-border/70 flex flex-col justify-between gap-4 border-b pb-4 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <Link to="/buyer/orders">
              <Button
                variant="outline"
                size="sm"
                pill
                className="border-border text-foreground-muted hover:text-foreground flex size-9 cursor-pointer items-center justify-center rounded-full p-0"
              >
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </Link>
            <h1 className="text-foreground font-sans text-xl font-bold tracking-tight sm:text-2xl">
              Pedido #{order.id.slice(0, 8).toUpperCase()}
            </h1>
            <button
              type="button"
              onClick={handleCopyOrderId}
              className="text-foreground-muted hover:bg-surface-muted hover:text-foreground border-border/80 inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs transition-colors"
              title="Copiar ID del pedido"
              aria-label="Copiar ID del pedido"
            >
              {copiedId ? (
                <>
                  <Check className="text-brand h-3 w-3" />
                  <span className="text-brand text-[11px] font-semibold">¡Copiado!</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  <span className="text-[11px]">Copiar ID</span>
                </>
              )}
            </button>
            <StatusBadge tone={TONOS_DE_ESTADO_DE_PEDIDO[order.status]}>
              {NOMBRES_DE_ESTADO_DE_PEDIDO[order.status]}
            </StatusBadge>
          </div>
          <div className="text-foreground-muted flex flex-wrap items-center gap-2 pt-0.5 text-xs">
            <span className="flex items-center gap-1">
              <Calendar className="text-foreground-muted/80 size-3.5" />
              Realizado el{' '}
              {orderDate.toLocaleDateString('es-CO', {
                year: 'numeric',
                month: 'short',
                day: 'numeric',
              })}
            </span>
            <span>•</span>
            <span className="font-medium text-emerald-600 dark:text-emerald-400">
              Entrega estimada: {estimatedDeliveryText}
            </span>
          </div>
        </div>

        {/* Acciones Rápidas */}
        {isPendingPayment && (
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              pill
              onClick={() => void handleCancelOrder()}
              disabled={cancelOrderMutation.isPending}
              className="border-danger/30 text-danger hover:bg-danger/10 cursor-pointer rounded-full border text-xs"
            >
              <XCircle className="mr-1.5 h-3.5 w-3.5" />
              {cancelOrderMutation.isPending ? 'Cancelando...' : 'Cancelar pedido'}
            </Button>

            <Link to="/buyer/orders/$orderId/pay" params={{ orderId: order.id }}>
              <Button
                pill
                className="bg-brand hover:bg-brand-strong text-primary-foreground cursor-pointer rounded-full px-5 py-2 text-xs font-bold shadow-sm sm:text-sm"
              >
                <CreditCard className="mr-2 h-4 w-4" />
                Pagar Pedido (15 min)
              </Button>
            </Link>
          </div>
        )}
      </div>

      {/* ── Composición 2 Columnas: Detalle de Compra y Línea de Tiempo ── */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12 lg:gap-8">
        {/* Columna Izquierda (8 cols): Productos, Despacho y Facturación */}
        <div className="space-y-5 lg:col-span-8">
          {/* 1. Lista de Productos Comprados */}
          <div className="border-border/80 bg-surface overflow-hidden rounded-2xl border shadow-xs">
            <div className="border-border/60 bg-surface-muted/30 flex items-center justify-between border-b p-4 sm:p-5">
              <div className="flex items-center gap-2">
                <PackageCheck className="text-brand size-4" />
                <h2 className="text-foreground text-xs font-bold tracking-wider uppercase">
                  Artículos del Pedido ({order.items.length})
                </h2>
              </div>
              <span className="text-foreground text-xs font-bold">
                Total:{' '}
                <span className="font-mono text-sm tabular-nums">
                  <MoneyAmount amount={order.totalAmount} currency={order.currency} />
                </span>
              </span>
            </div>

            <div className="divide-border/60 divide-y">
              {order.items.map((item: OrderItem) => {
                const matchedProduct = products?.find((p) =>
                  p.variants?.some((v) => v.id === item.variantId),
                );
                const productName =
                  item.productName ||
                  matchedProduct?.name ||
                  `Artículo #${item.variantId.slice(0, 8)}`;
                const sku = item.sku || item.variantId.slice(0, 8);
                const imageUrl =
                  item.imageUrl ||
                  (matchedProduct ? getProductImageUrl(matchedProduct) : '');
                const vendorName = item.vendorName;
                const targetProductId = item.productId || matchedProduct?.id;

                return (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center sm:p-5"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      {targetProductId ? (
                        <Link
                          to="/buyer/catalog/$productId"
                          params={{ productId: targetProductId }}
                          className="group shrink-0"
                        >
                          {imageUrl ? (
                            <img
                              src={imageUrl}
                              alt={productName}
                              className="bg-surface-muted border-border/80 group-hover:border-brand size-16 rounded-xl border object-cover transition-colors sm:size-20"
                              loading="lazy"
                            />
                          ) : (
                            <div className="bg-surface-muted border-border/80 text-foreground-subtle flex size-16 items-center justify-center rounded-xl border sm:size-20">
                              <Package className="h-6 w-6" aria-hidden="true" />
                            </div>
                          )}
                        </Link>
                      ) : imageUrl ? (
                        <img
                          src={imageUrl}
                          alt={productName}
                          className="bg-surface-muted border-border/80 size-16 shrink-0 rounded-xl border object-cover sm:size-20"
                          loading="lazy"
                        />
                      ) : (
                        <div className="bg-surface-muted border-border/80 text-foreground-subtle flex size-16 shrink-0 items-center justify-center rounded-xl border sm:size-20">
                          <Package className="h-6 w-6" aria-hidden="true" />
                        </div>
                      )}
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {targetProductId ? (
                            <Link
                              to="/buyer/catalog/$productId"
                              params={{ productId: targetProductId }}
                              className="text-foreground hover:text-brand truncate text-sm font-semibold transition-colors"
                            >
                              {productName}
                            </Link>
                          ) : (
                            <h3 className="text-foreground truncate text-sm font-semibold">
                              {productName}
                            </h3>
                          )}
                        </div>

                        {/* Metadatos limpios */}
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          {vendorName && (
                            <Badge
                              variant="outline"
                              className="border-border text-foreground-muted rounded-full px-2 py-0.5 text-[11px] font-medium"
                            >
                              Vendedor: {vendorName}
                            </Badge>
                          )}
                          <Badge
                            variant="outline"
                            className="border-brand/30 text-brand rounded-full px-2 py-0.5 font-mono text-[11px] font-medium"
                          >
                            SKU: {sku}
                          </Badge>
                        </div>
                      </div>
                    </div>

                    <div className="border-border/50 flex shrink-0 items-center justify-between gap-5 border-t pt-2 text-right sm:justify-end sm:border-t-0 sm:pt-0">
                      <div>
                        <span className="text-foreground-muted block text-[11px] tracking-wider uppercase">
                          Cantidad
                        </span>
                        <span className="text-foreground text-xs font-bold tabular-nums">
                          {item.quantity} ud(s)
                        </span>
                      </div>
                      <div>
                        <span className="text-foreground-muted block text-[11px] tracking-wider uppercase">
                          Unitario
                        </span>
                        <div className="text-foreground-muted font-mono text-xs tabular-nums">
                          <MoneyAmount
                            amount={item.unitPrice}
                            currency={order.currency}
                          />
                        </div>
                      </div>
                      <div>
                        <span className="text-foreground-muted block text-[11px] tracking-wider uppercase">
                          Subtotal
                        </span>
                        <div className="text-foreground font-mono text-sm font-bold tabular-nums">
                          <MoneyAmount
                            amount={item.totalPrice}
                            currency={order.currency}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 2. Despachos y Guías de Envío */}
          <div className="border-border/80 bg-surface space-y-4 rounded-2xl border p-5 shadow-xs sm:p-6">
            <div className="border-border/60 flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <Truck className="text-brand h-4 w-4" />
                <h2 className="text-foreground text-sm font-bold">
                  Guías de Despacho y Envío
                </h2>
              </div>
              <Badge
                variant="outline"
                className="border-border/80 text-foreground-muted rounded-full text-xs"
              >
                {orderFulfillments.length === 1
                  ? '1 paquete'
                  : `${orderFulfillments.length} paquetes`}
              </Badge>
            </div>

            {orderFulfillments.length === 0 ? (
              <p className="text-foreground-muted py-2 text-xs leading-relaxed">
                {isPendingPayment
                  ? 'Las guías y paquetes de despacho se generan automáticamente tras acreditar el pago.'
                  : 'Tu pedido está siendo procesado para embalaje en bodega. La guía se asignará en breve.'}
              </p>
            ) : (
              <div className="space-y-3">
                {orderFulfillments.map((ful: FulfillmentOrder) => (
                  <div
                    key={ful.id}
                    className="border-border/70 bg-surface-muted/20 space-y-3 rounded-xl border p-4"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-foreground text-xs font-bold">
                          Paquete #{ful.id.slice(0, 8).toUpperCase()}
                        </span>
                        <span className="text-foreground-muted text-[11px]">
                          · Centro de Distribución
                        </span>
                      </div>
                      <StatusBadge tone={TONOS_DE_ESTADO_DE_DESPACHO[ful.status]}>
                        {NOMBRES_DE_ESTADO_DE_DESPACHO[ful.status]}
                      </StatusBadge>
                    </div>

                    {ful.shipments && ful.shipments.length > 0 && (
                      <div className="border-border/60 space-y-2 border-t pt-1">
                        {ful.shipments.map((s) => (
                          <div
                            key={s.id}
                            className="flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <span className="text-foreground-muted flex items-center gap-1.5">
                              <Truck className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                              <span>Transportadora Nacional Aliada</span>
                            </span>
                            <div className="flex items-center gap-2">
                              <span className="text-brand bg-brand/10 rounded-md px-2 py-0.5 font-mono font-bold">
                                TRK-{s.trackingNumber.replace(/^TRK-/, '')}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopyTracking(s.trackingNumber)}
                                className="text-foreground-muted hover:text-foreground border-border inline-flex cursor-pointer items-center gap-1 rounded-md border p-1 text-[11px] transition-colors"
                                title="Copiar número de guía"
                              >
                                {copiedTracking === s.trackingNumber ? (
                                  <Check className="text-brand size-3" />
                                ) : (
                                  <Copy className="size-3" />
                                )}
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 3. Factura Electrónica Tributaria */}
          <div className="border-border/80 bg-surface space-y-4 rounded-2xl border p-5 shadow-xs sm:p-6">
            <div className="border-border/60 flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <FileText className="text-brand h-4 w-4" />
                <h2 className="text-foreground text-sm font-bold">
                  Facturación Electrónica DIAN
                </h2>
              </div>
              <Badge
                variant="outline"
                className="border-brand/30 text-brand bg-brand/5 rounded-full px-2 py-0.5 text-xs"
              >
                Factura Maestra
              </Badge>
            </div>

            {isLoadingInvoices ? (
              <Skeleton className="bg-surface-muted h-16 w-full rounded-xl" />
            ) : masterInvoice ? (
              <div className="border-border/70 bg-surface-muted/20 flex flex-col justify-between gap-4 rounded-xl border p-4 sm:flex-row sm:items-center">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-foreground text-xs font-bold">
                      Factura #{masterInvoice.id.slice(0, 8).toUpperCase()}
                    </span>
                    <Badge
                      variant="outline"
                      className="rounded-full border-emerald-500/30 bg-emerald-500/10 px-2 py-0 text-[10px] font-medium text-emerald-700 dark:text-emerald-300"
                    >
                      Validez Tributaria
                    </Badge>
                  </div>
                  <p className="text-foreground-muted text-xs">
                    Emitida el{' '}
                    {new Date(masterInvoice.issuedAt).toLocaleDateString('es-CO', {
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric',
                    })}
                  </p>
                </div>
                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <span className="text-foreground-muted block text-[11px] tracking-wider uppercase">
                      Total Facturado
                    </span>
                    <div className="text-brand font-mono text-sm font-bold tabular-nums">
                      <MoneyAmount
                        amount={masterInvoice.totalAmount}
                        currency={masterInvoice.currency}
                      />
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    pill
                    onClick={handleDownloadInvoice}
                    disabled={isDownloadingPdf}
                    className="border-border text-foreground flex cursor-pointer items-center gap-1.5 rounded-full text-xs"
                  >
                    {isDownloadingPdf ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Download className="size-3.5" />
                    )}
                    {isDownloadingPdf ? 'Descargando...' : 'Descargar'}
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-foreground-muted py-2 text-xs leading-relaxed">
                {isPendingPayment
                  ? 'La Factura Maestra se emitirá automáticamente una vez se complete el pago.'
                  : 'Generando comprobante fiscal electrónico certificado por la DIAN.'}
              </p>
            )}
          </div>
        </div>

        {/* Columna Derecha (4 cols): Línea de Tiempo y Garantía */}
        <div className="space-y-5 lg:col-span-4">
          <div className="border-border/80 bg-surface space-y-6 rounded-2xl border p-5 shadow-xs sm:p-6 lg:sticky lg:top-6">
            <div className="border-border/60 border-b pb-3">
              <h2 className="text-foreground text-xs font-bold tracking-wider uppercase">
                Trazabilidad del Pedido
              </h2>
              <p className="text-foreground-muted mt-0.5 text-xs">
                Seguimiento en vivo desde la confirmación hasta la entrega.
              </p>
            </div>

            <OrderTimeline currentStatus={order.status} orientation="vertical" />

            {/* Expedientes de Devolución si existen */}
            {orderReturns.length > 0 && (
              <div className="border-border/60 space-y-3 border-t pt-4">
                <span className="text-foreground flex items-center gap-1.5 text-xs font-bold">
                  <RotateCcw className="text-brand h-3.5 w-3.5" />
                  Expedientes de Devolución ({orderReturns.length})
                </span>
                <div className="space-y-2">
                  {orderReturns.map((ret: ReturnRequest) => (
                    <div
                      key={ret.id}
                      className="border-border/70 bg-surface-muted/30 space-y-1.5 rounded-xl border p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-foreground font-bold">
                          #{ret.id.slice(0, 8).toUpperCase()}
                        </span>
                        <StatusBadge tone={TONOS_DE_ESTADO_DE_DEVOLUCION[ret.status]}>
                          {NOMBRES_DE_ESTADO_DE_DEVOLUCION[ret.status]}
                        </StatusBadge>
                      </div>
                      <div className="text-foreground-muted flex items-center justify-between text-[11px]">
                        <span>Cantidad: {ret.quantity} ud(s)</span>
                        <span>
                          {ret.isGoodCondition
                            ? 'Físico: Intacto'
                            : 'Físico: En revisión'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Opción de Devolución si el pedido ya fue entregado */}
            {isDelivered && (
              <div className="border-border/60 space-y-2.5 border-t pt-4">
                <div className="space-y-1">
                  <span className="text-foreground flex items-center gap-1.5 text-xs font-bold">
                    <RotateCcw className="text-brand h-3.5 w-3.5" />
                    Devolución de Producto
                  </span>
                  <p className="text-foreground-muted text-xs leading-relaxed">
                    ¿Algún problema con tu producto físico recibido? Cuentas con 30 días
                    de cobertura para iniciar devolución con reembolso asegurado.
                  </p>
                </div>

                {orderReturns.length > 0 ? (
                  <Button
                    variant="outline"
                    size="sm"
                    pill
                    disabled
                    className="border-border text-foreground-muted w-full rounded-full text-xs font-semibold opacity-60"
                  >
                    Devolución ya solicitada
                  </Button>
                ) : (
                  <Link to="/buyer/returns/new" search={{ orderId: order.id }}>
                    <Button
                      variant="outline"
                      size="sm"
                      pill
                      className="border-brand/40 text-brand hover:bg-brand/10 w-full cursor-pointer rounded-full text-xs font-semibold"
                    >
                      Solicitar Devolución
                    </Button>
                  </Link>
                )}
              </div>
            )}

            {/* Sello de Garantía Zentric */}
            <div className="border-border/70 bg-surface-muted/20 space-y-1.5 rounded-xl border p-4 text-xs">
              <div className="text-brand flex items-center gap-1.5 font-bold">
                <ShieldCheck className="h-4 w-4" />
                <span>Garantía Oficial Zentric</span>
              </div>
              <p className="text-foreground-muted text-[11px] leading-relaxed">
                Despacho con embalaje certificado, póliza de transporte asegurado y
                política de satisfacción directa.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
