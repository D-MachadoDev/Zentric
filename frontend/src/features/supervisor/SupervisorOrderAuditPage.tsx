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
      <div className="w-full max-w-full space-y-8">
        <Skeleton className="bg-surface h-10 w-72 rounded-none" />
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <Skeleton className="border-border bg-surface h-96 rounded-none border lg:col-span-8" />
          <Skeleton className="border-border bg-surface h-96 rounded-none border lg:col-span-4" />
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="mx-auto w-full max-w-4xl space-y-6 p-6 sm:p-10">
        <Alert
          variant="destructive"
          className="border-destructive bg-destructive/10 text-destructive rounded-none"
        >
          <AlertCircle className="text-destructive h-5 w-5" />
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
          <RefreshCw className="mr-2 h-4 w-4" /> Reintentar
        </Button>
      </div>
    );
  }

  if (!orderDetail) {
    return (
      <div className="mx-auto w-full max-w-4xl space-y-6 p-6 sm:p-10">
        <div className="border-border bg-surface space-y-3 rounded-none border p-12 text-center">
          <ShoppingBag className="text-foreground-muted mx-auto h-10 w-10" />
          <h2 className="text-foreground text-base font-semibold">
            Expediente de pedido no encontrado
          </h2>
          <p className="text-foreground-muted text-xs">
            No se encontró información para el identificador solicitado (
            {resolvedOrderId || 'Sin ID'}).
          </p>
          <Link
            to="/supervisor/orders"
            className="text-brand inline-flex items-center gap-2 pt-2 font-mono text-xs hover:underline"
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
    <div className="w-full max-w-full space-y-8">
      {/* ── Encabezado ─────────────────────────────────────────────────── */}
      <div className="border-border flex flex-col justify-between gap-4 border-b pb-6 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/supervisor/orders"
              className="text-foreground-muted hover:text-foreground mr-2 flex items-center gap-1 font-mono text-xs"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Pedidos
            </Link>
            <h1 className="text-foreground font-sans text-2xl font-bold tracking-tight sm:text-3xl">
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
          <p className="text-foreground-muted text-sm">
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
          <RefreshCw className="mr-2 h-4 w-4" /> Sincronizar Expediente
        </Button>
      </div>

      {/* ── Split-Frame (65% / 35%) ─────────────────────────────────────── */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* Lado Izquierdo (65%): Líneas del Pedido y Despachos Logísticos ─ */}
        <section className="space-y-6 lg:col-span-8">
          {/* Bloque 1: Líneas del Pedido */}
          <div className="border-border bg-surface space-y-4 rounded-none border p-6">
            <div className="border-border flex items-center justify-between border-b pb-3">
              <h2 className="text-foreground flex items-center gap-2 font-sans text-sm font-bold tracking-wider uppercase">
                <ShoppingBag className="text-brand h-4 w-4" />
                Líneas de Variantes del Pedido
              </h2>
              <span className="text-foreground-muted font-mono text-xs">
                {orderDetail.items.length} ítems
              </span>
            </div>

            {orderDetail.items.length === 0 ? (
              <p className="text-foreground-muted py-4 text-center text-xs">
                El pedido no contiene líneas registradas.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <Table density="compact">
                  <TableHeader>
                    <TableRow className="border-border text-foreground-muted border-b uppercase">
                      <TableHead className="px-3 py-2.5">Línea ID</TableHead>
                      <TableHead className="px-3 py-2.5">Variante (SKU ID)</TableHead>
                      <TableHead numeric className="px-3 py-2.5 text-right">
                        Cantidad
                      </TableHead>
                      <TableHead numeric className="px-3 py-2.5 text-right">
                        Precio Unit.
                      </TableHead>
                      <TableHead numeric className="px-3 py-2.5 text-right">
                        Subtotal
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="divide-border/40 divide-y">
                    {orderDetail.items.map((item: OrderItem) => (
                      <TableRow key={item.id} className="hover:bg-surface-muted/40">
                        <TableCell className="text-foreground-muted px-3 py-3 font-mono">
                          #{item.id.substring(0, 8)}
                        </TableCell>
                        <TableCell className="text-brand px-3 py-3 font-mono">
                          {item.variantId}
                        </TableCell>
                        <TableCell
                          numeric
                          className="text-foreground px-3 py-3 text-right font-mono tabular-nums"
                        >
                          {item.quantity}
                        </TableCell>
                        <TableCell
                          numeric
                          className="text-foreground-muted px-3 py-3 text-right font-mono tabular-nums"
                        >
                          ${item.unitPrice.toLocaleString('es-CO')}
                        </TableCell>
                        <TableCell
                          numeric
                          className="text-foreground px-3 py-3 text-right font-mono font-bold tabular-nums"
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
          <div className="border-border bg-surface space-y-4 rounded-none border p-6">
            <div className="border-border flex items-center justify-between border-b pb-3">
              <h2 className="text-foreground flex items-center gap-2 font-sans text-sm font-bold tracking-wider uppercase">
                <PackageCheck className="text-warning h-4 w-4" />
                Órdenes de Empaque y Despacho Asociadas
              </h2>
              <span className="text-foreground-muted font-mono text-xs">
                {orderFulfillments.length} despachos
              </span>
            </div>

            {orderFulfillments.length === 0 ? (
              <p className="text-foreground-muted py-4 text-center text-xs">
                No se han emitido órdenes de despacho para este pedido.
              </p>
            ) : (
              <div className="space-y-3">
                {orderFulfillments.map((ful: FulfillmentOrder) => (
                  <div
                    key={ful.id}
                    className="bg-surface-muted/60 border-border space-y-2 rounded-none border p-4 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-foreground font-mono font-bold">
                        Despacho #{ful.id.substring(0, 8)}
                      </span>
                      <Badge
                        variant="outline"
                        pill={true}
                        className="border-border text-brand text-caption font-mono"
                      >
                        {NOMBRES_DE_ESTADO_DE_DESPACHO[ful.status]}
                      </Badge>
                    </div>
                    <div className="text-foreground-muted flex justify-between font-mono text-[11px]">
                      <span>Vendedor: #{ful.vendorId.substring(0, 8)}</span>
                      <span>Paquetes: {ful.shipments.length}</span>
                    </div>
                    {ful.cancellationReason && (
                      <div className="text-destructive font-mono text-[11px]">
                        Motivo Cancelación: {ful.cancellationReason}
                      </div>
                    )}
                    {ful.shipments.length > 0 && (
                      <div className="border-border/60 space-y-1 border-t pt-2">
                        {ful.shipments.map((ship) => (
                          <div
                            key={ship.id}
                            className="text-foreground-muted flex justify-between font-mono text-[11px]"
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
        <section className="space-y-6 lg:col-span-4">
          <div className="border-border bg-surface space-y-5 rounded-none border p-6">
            <div className="border-border border-b pb-4">
              <span className="text-foreground-muted block font-mono text-[11px] uppercase">
                Conciliación Financiera
              </span>
              <h3 className="text-foreground mt-1 flex items-center gap-2 text-base font-bold">
                <FileText className="text-brand h-4 w-4" />
                Split Tributario (3 Comprobantes)
              </h3>
            </div>

            <div className="space-y-2 font-mono text-xs">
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
              <div className="bg-surface-muted border-border text-foreground-muted rounded-none border p-4 text-center text-xs">
                Aún no se han emitido comprobantes tributarios para este pedido.
              </div>
            ) : (
              <div className="space-y-3">
                {orderInvoices.map((inv: Invoice) => (
                  <div
                    key={inv.id}
                    className="bg-surface-muted border-border space-y-1.5 rounded-none border p-3.5 font-mono text-xs"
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
                    <div className="text-foreground-muted flex justify-between text-[11px]">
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

                <div className="bg-brand/10 border-brand/30 space-y-1 rounded-none border p-3 font-mono text-[11px]">
                  <div className="text-brand flex items-center justify-between font-bold">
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

          <div className="border-border bg-surface space-y-2 rounded-none border p-5">
            <div className="text-brand flex items-center gap-2 text-xs font-semibold">
              <ShieldCheck className="h-4 w-4" />
              <span>Expediente 360° en Modo Sólo Lectura</span>
            </div>
            <p className="text-foreground-muted text-[11px] leading-relaxed">
              Esta vista consolida la trazabilidad de extremo a extremo del pedido sin
              habilitar botones de facturación, anulación ni alteración logística.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
