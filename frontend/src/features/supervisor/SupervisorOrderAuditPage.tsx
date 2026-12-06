import { Link, useParams } from '@tanstack/react-router';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@zentric/ui';
import {
  AlertCircle,
  ArrowLeft,
  FileText,
  Layers,
  PackageCheck,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
} from 'lucide-react';
import type {
  FulfillmentOrder,
  Invoice,
  Order,
  OrderItem,
  SellerOrderView,
} from '../../core';
import {
  InvoiceType,
  NOMBRES_DE_ESTADO_DE_DESPACHO,
  NOMBRES_DE_ESTADO_DE_PEDIDO,
  useFulfillmentsQuery,
  useInvoicesByOrderQuery,
  useOrderQuery,
} from '../../core';

export interface SupervisorOrderAuditPageProps {
  orderId?: string;
}

/**
 * Expediente 360° de Auditoría de Pedido (/supervisor/orders/$orderId).
 *
 * Frontend-Role-Modules.md sección 2.6:
 * Cruza en Split-Frame (65% / 35%) las líneas del pedido (`GET /api/orders/{id}`),
 * los despachos por bodega (`GET /api/logistics/fulfillments`) y las tres facturas
 * del split tributario (`Master`, `ZentricDetail`, `VendorDetail` vía
 * `GET /api/billing/invoices/order/{orderId}`).
 */
export function SupervisorOrderAuditPage({
  orderId: propOrderId,
}: SupervisorOrderAuditPageProps = {}) {
  const params = useParams({ strict: false }) as { orderId?: string; id?: string };
  const resolvedOrderId = propOrderId ?? params?.orderId ?? params?.id ?? '';

  const {
    data: orderDetail,
    isLoading: isLoadingOrder,
    isError: isErrorOrder,
    error: orderError,
    refetch: refetchOrder,
  } = useOrderQuery(resolvedOrderId);

  const {
    data: allFulfillments = [],
    isLoading: isLoadingFulfillments,
    isError: isErrorFulfillments,
    refetch: refetchFulfillments,
  } = useFulfillmentsQuery();

  const {
    data: orderInvoices = [],
    isLoading: isLoadingInvoices,
    isError: isErrorInvoices,
    refetch: refetchInvoices,
  } = useInvoicesByOrderQuery(resolvedOrderId);

  const isLoading = isLoadingOrder || isLoadingFulfillments || isLoadingInvoices;
  const isError = isErrorOrder || isErrorFulfillments || isErrorInvoices;

  const handleRetry = () => {
    void refetchOrder();
    void refetchFulfillments();
    void refetchInvoices();
  };

  if (isLoading) {
    return (
      <div className="space-y-8 w-full max-w-full">
        <Skeleton className="h-10 w-72 bg-surface rounded-none" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <Skeleton className="lg:col-span-8 h-96 rounded-none border border-border bg-surface" />
          <Skeleton className="lg:col-span-4 h-96 rounded-none border border-border bg-surface" />
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="space-y-6 p-6 sm:p-10 max-w-4xl mx-auto w-full">
        <Alert
          variant="destructive"
          className="rounded-none border-destructive bg-destructive/10 text-destructive"
        >
          <AlertCircle className="h-5 w-5 text-destructive" />
          <AlertTitle>Error al cargar el expediente 360° del pedido</AlertTitle>
          <AlertDescription>
            {orderError instanceof Error
              ? orderError.message
              : 'No fue posible recuperar la trazabilidad cruzada del pedido.'}
          </AlertDescription>
        </Alert>
        <Button
          onClick={handleRetry}
          variant="outline"
          pill={true}
          className="border-border text-foreground hover:bg-border transition-all active:scale-[0.98]"
        >
          <RefreshCw className="h-4 w-4 mr-2" /> Reintentar
        </Button>
      </div>
    );
  }

  if (!orderDetail) {
    return (
      <div className="space-y-6 p-6 sm:p-10 max-w-4xl mx-auto w-full">
        <div className="rounded-none border border-border bg-surface p-12 text-center space-y-3">
          <ShoppingBag className="h-10 w-10 text-foreground-muted mx-auto" />
          <h2 className="text-base font-semibold text-foreground">
            Expediente de pedido no encontrado
          </h2>
          <p className="text-xs text-foreground-muted">
            No se encontró información para el identificador solicitado (
            {resolvedOrderId || 'Sin ID'}).
          </p>
          <Link
            to="/supervisor/orders"
            className="inline-flex items-center gap-2 text-xs font-mono text-brand hover:underline pt-2"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Volver al listado de pedidos
          </Link>
        </div>
      </div>
    );
  }

  const isFullOrder = (o: Order | SellerOrderView): o is Order => 'totalAmount' in o;
  const totalAmount = isFullOrder(orderDetail)
    ? orderDetail.totalAmount
    : orderDetail.vendorSubtotal;
  const buyerId = isFullOrder(orderDetail) ? orderDetail.buyerId : null;

  const orderFulfillments = allFulfillments.filter(
    (f: FulfillmentOrder) => f.customerOrderId === orderDetail.id,
  );

  const masterInvoice = orderInvoices.find(
    (inv: Invoice) => inv.type === InvoiceType.Master,
  );
  const zentricInvoice = orderInvoices.find(
    (inv: Invoice) => inv.type === InvoiceType.ZentricDetail,
  );
  const vendorInvoices = orderInvoices.filter(
    (inv: Invoice) => inv.type === InvoiceType.VendorDetail,
  );

  const masterTotal = masterInvoice?.totalAmount ?? 0;
  const commissionTotal = zentricInvoice?.totalAmount ?? 0;
  const vendorNetTotal = vendorInvoices.reduce((acc, inv) => acc + inv.totalAmount, 0);
  const isSplitBalanced =
    orderInvoices.length > 0 &&
    Math.abs(masterTotal - (commissionTotal + vendorNetTotal)) < 0.01;

  return (
    <div className="space-y-8 w-full max-w-full">
      {/* ── Encabezado ─────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-border">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Link
              to="/supervisor/orders"
              className="text-xs font-mono text-foreground-muted hover:text-foreground flex items-center gap-1 mr-2"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Pedidos
            </Link>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground font-sans">
              Expediente 360° de Pedido
            </h1>
            <Badge
              variant="outline"
              pill={true}
              className="border-border text-brand font-mono text-xs"
            >
              #{orderDetail.id.substring(0, 8)}
            </Badge>
            <Badge
              variant="outline"
              pill={true}
              className="border-border text-warning font-mono text-xs"
            >
              {NOMBRES_DE_ESTADO_DE_PEDIDO[orderDetail.status]}
            </Badge>
          </div>
          <p className="text-sm text-foreground-muted">
            Auditoría cruzada de líneas de compra, despachos particionados por bodega y
            facturación split.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          pill={true}
          onClick={handleRetry}
          className="border-border text-foreground-muted hover:text-foreground transition-all active:scale-[0.98]"
        >
          <RefreshCw className="h-4 w-4 mr-2" /> Sincronizar Expediente
        </Button>
      </div>

      {/* ── Split-Frame (65% / 35%) ─────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Lado Izquierdo (65%): Líneas del Pedido y Despachos Logísticos ─ */}
        <section className="lg:col-span-8 space-y-6">
          {/* Bloque 1: Líneas del Pedido */}
          <div className="rounded-none border border-border bg-surface p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-sm font-bold uppercase tracking-wider text-foreground font-sans flex items-center gap-2">
                <ShoppingBag className="h-4 w-4 text-brand" />
                Líneas de Variantes del Pedido
              </h2>
              <span className="text-xs font-mono text-foreground-muted">
                {orderDetail.items.length} ítems
              </span>
            </div>

            {orderDetail.items.length === 0 ? (
              <p className="text-xs text-foreground-muted py-4 text-center">
                El pedido no contiene líneas registradas.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <Table density="compact">
                  <TableHeader>
                    <TableRow className="border-b border-border text-foreground-muted uppercase">
                      <TableHead className="py-2.5 px-3">Línea ID</TableHead>
                      <TableHead className="py-2.5 px-3">Variante (SKU ID)</TableHead>
                      <TableHead numeric className="py-2.5 px-3 text-right">
                        Cantidad
                      </TableHead>
                      <TableHead numeric className="py-2.5 px-3 text-right">
                        Precio Unit.
                      </TableHead>
                      <TableHead numeric className="py-2.5 px-3 text-right">
                        Subtotal
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="divide-y divide-border/40">
                    {orderDetail.items.map((item: OrderItem) => (
                      <TableRow key={item.id} className="hover:bg-surface-muted/40">
                        <TableCell className="py-3 px-3 font-mono text-foreground-muted">
                          #{item.id.substring(0, 8)}
                        </TableCell>
                        <TableCell className="py-3 px-3 font-mono text-brand">
                          {item.variantId}
                        </TableCell>
                        <TableCell
                          numeric
                          className="py-3 px-3 text-right font-mono text-foreground tabular-nums"
                        >
                          {item.quantity}
                        </TableCell>
                        <TableCell
                          numeric
                          className="py-3 px-3 text-right font-mono text-foreground-muted tabular-nums"
                        >
                          ${item.unitPrice.toLocaleString('es-CO')}
                        </TableCell>
                        <TableCell
                          numeric
                          className="py-3 px-3 text-right font-mono font-bold text-foreground tabular-nums"
                        >
                          ${item.totalPrice.toLocaleString('es-CO')}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>

          {/* Bloque 2: Despachos Particionados por Bodega */}
          <div className="rounded-none border border-border bg-surface p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-sm font-bold uppercase tracking-wider text-foreground font-sans flex items-center gap-2">
                <PackageCheck className="h-4 w-4 text-warning" />
                Órdenes de Empaque y Despacho Asociadas
              </h2>
              <span className="text-xs font-mono text-foreground-muted">
                {orderFulfillments.length} despachos
              </span>
            </div>

            {orderFulfillments.length === 0 ? (
              <p className="text-xs text-foreground-muted py-4 text-center">
                No se han emitido órdenes de despacho para este pedido.
              </p>
            ) : (
              <div className="space-y-3">
                {orderFulfillments.map((ful: FulfillmentOrder) => (
                  <div
                    key={ful.id}
                    className="p-4 rounded-none bg-surface-muted/60 border border-border space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-foreground">
                        Despacho #{ful.id.substring(0, 8)}
                      </span>
                      <Badge
                        variant="outline"
                        pill={true}
                        className="border-border text-brand font-mono text-caption"
                      >
                        {NOMBRES_DE_ESTADO_DE_DESPACHO[ful.status]}
                      </Badge>
                    </div>
                    <div className="flex justify-between font-mono text-[11px] text-foreground-muted">
                      <span>Vendedor: #{ful.vendorId.substring(0, 8)}</span>
                      <span>Paquetes: {ful.shipments.length}</span>
                    </div>
                    {ful.cancellationReason && (
                      <div className="text-[11px] font-mono text-destructive">
                        Motivo Cancelación: {ful.cancellationReason}
                      </div>
                    )}
                    {ful.shipments.length > 0 && (
                      <div className="pt-2 border-t border-border/60 space-y-1">
                        {ful.shipments.map((ship) => (
                          <div
                            key={ship.id}
                            className="flex justify-between font-mono text-[11px] text-foreground-muted"
                          >
                            <span>Bodega: #{ship.warehouseId.substring(0, 8)}</span>
                            <span className="text-brand">
                              Guía: {ship.trackingNumber}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Lado Derecho (35%): Auditoría del Split Tributario ───────────── */}
        <section className="lg:col-span-4 space-y-6">
          <div className="rounded-none border border-border bg-surface p-6 space-y-5">
            <div className="border-b border-border pb-4">
              <span className="text-[11px] font-mono text-foreground-muted block uppercase">
                Conciliación Financiera
              </span>
              <h3 className="text-base font-bold text-foreground mt-1 flex items-center gap-2">
                <FileText className="h-4 w-4 text-brand" />
                Split Tributario (3 Comprobantes)
              </h3>
            </div>

            <div className="space-y-2 text-xs font-mono">
              <div className="flex justify-between">
                <span className="text-foreground-muted font-sans">Ref. Comprador:</span>
                <span className="text-foreground">{buyerId ?? 'Protegido'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-foreground-muted font-sans">Total Pedido:</span>
                <span className="text-foreground font-bold tabular-nums">
                  ${totalAmount.toLocaleString('es-CO')} {orderDetail.currency}
                </span>
              </div>
            </div>

            {orderInvoices.length === 0 ? (
              <div className="p-4 rounded-none bg-surface-muted border border-border text-xs text-foreground-muted text-center">
                Aún no se han emitido comprobantes tributarios para este pedido.
              </div>
            ) : (
              <div className="space-y-3">
                {orderInvoices.map((inv: Invoice) => (
                  <div
                    key={inv.id}
                    className="p-3.5 rounded-none bg-surface-muted border border-border space-y-1.5 text-xs font-mono"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-foreground font-semibold">
                        #{inv.id.substring(0, 8)}
                      </span>
                      <Badge
                        variant="outline"
                        pill={true}
                        className="border-border text-brand text-[10px]"
                      >
                        {inv.type === InvoiceType.Master
                          ? 'Factura Maestra'
                          : inv.type === InvoiceType.ZentricDetail
                            ? 'Comisión Zentric (5%)'
                            : 'Liquidación Vendedor (95%)'}
                      </Badge>
                    </div>
                    <div className="flex justify-between text-[11px] text-foreground-muted">
                      <span>
                        {inv.vendorId
                          ? `Vend: #${inv.vendorId.substring(0, 8)}`
                          : 'Plataforma'}
                      </span>
                      <span className="text-foreground font-bold tabular-nums">
                        ${inv.totalAmount.toLocaleString('es-CO')} {inv.currency}
                      </span>
                    </div>
                  </div>
                ))}

                <div className="p-3 rounded-none bg-brand/10 border border-brand/30 text-[11px] font-mono space-y-1">
                  <div className="flex items-center justify-between text-brand font-bold">
                    <span className="flex items-center gap-1">
                      <Layers className="h-3.5 w-3.5" />
                      Invariante Contable:
                    </span>
                    <span>{isSplitBalanced ? 'Verificada (100%)' : 'En Revisión'}</span>
                  </div>
                  <div className="text-foreground-muted tabular-nums">
                    Maestra (${masterTotal.toLocaleString('es-CO')}) = Comisión ($
                    {commissionTotal.toLocaleString('es-CO')}) + Vendedores ($
                    {vendorNetTotal.toLocaleString('es-CO')})
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="rounded-none border border-border bg-surface p-5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-brand">
              <ShieldCheck className="h-4 w-4" />
              <span>Expediente 360° en Modo Sólo Lectura</span>
            </div>
            <p className="text-[11px] text-foreground-muted leading-relaxed">
              Esta vista consolida la trazabilidad de extremo a extremo del pedido sin
              habilitar botones de facturación, anulación ni alteración logística.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
