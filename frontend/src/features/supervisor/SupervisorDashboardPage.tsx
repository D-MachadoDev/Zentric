import { Link } from '@tanstack/react-router';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Skeleton,
  StatusBadge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@zentric/ui';
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  Eye,
  FileText,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShoppingBag,
  Sliders,
} from 'lucide-react';
import { useState } from 'react';
import type {
  FulfillmentOrder,
  Invoice,
  ListFulfillmentsPagedParams,
  ListInvoicesPagedParams,
  ListOrdersPagedParams,
  ListReturnsPagedParams,
  OrderListItem,
  ReturnRequest,
} from '../../core';
import {
  FulfillmentStatus,
  InvoiceType,
  NOMBRES_DE_ESTADO_DE_PEDIDO,
  OrderStatus,
  ReturnStatus,
  TONOS_DE_ESTADO_DE_PEDIDO,
  useFulfillmentsPagedQuery,
  useHealthQuery,
  useInvoicesPagedQuery,
  useOrdersPagedQuery,
  useReturnsPagedQuery,
} from '../../core';

/**
 * Consola de Fiscalización Transversal del Supervisor (/supervisor).
 *
 * ZENTRIC.md Dominio 1 y Frontend-Role-Modules.md sección 2.6:
 * Opera en modo de sólo lectura sobre pedidos, despachos, devoluciones y facturas.
 * Regla estricta de privacidad: NUNCA invoca `/api/users` dado que la política
 * `UserAdministration` reserva los datos personales (PII) al Administrador.
 * Paginación server-side: el backend filtra, pagina y ordena; el frontend solo renderiza.
 */
export function SupervisorDashboardPage() {
  const [ordersPage] = useState(1);
  const [fulfillmentsPage] = useState(1);
  const [returnsPage] = useState(1);
  const [invoicesPage] = useState(1);

  const {
    data: health,
    isLoading: isLoadingHealth,
    isError: isErrorHealth,
    refetch: refetchHealth,
  } = useHealthQuery();

  const ordersParams: ListOrdersPagedParams = {
    page: ordersPage - 1,
    size: 10,
  };
  const {
    data: ordersResult,
    isLoading: isLoadingOrders,
    isError: isErrorOrders,
    refetch: refetchOrders,
  } = useOrdersPagedQuery(ordersParams);
  const orders = ordersResult?.items ?? [];

  const fulfillmentsParams: ListFulfillmentsPagedParams = {
    page: fulfillmentsPage - 1,
    size: 10,
  };
  const {
    data: fulfillmentsResult,
    isLoading: isLoadingFulfillments,
    isError: isErrorFulfillments,
    refetch: refetchFulfillments,
  } = useFulfillmentsPagedQuery(fulfillmentsParams);
  const fulfillments = fulfillmentsResult?.items ?? [];

  const returnsParams: ListReturnsPagedParams = {
    page: returnsPage - 1,
    size: 10,
  };
  const {
    data: returnsResult,
    isLoading: isLoadingReturns,
    isError: isErrorReturns,
    refetch: refetchReturns,
  } = useReturnsPagedQuery(returnsParams);
  const returns = returnsResult?.items ?? [];

  const invoicesParams: ListInvoicesPagedParams = {
    page: invoicesPage - 1,
    size: 10,
  };
  const {
    data: invoicesResult,
    isLoading: isLoadingInvoices,
    isError: isErrorInvoices,
    refetch: refetchInvoices,
  } = useInvoicesPagedQuery(invoicesParams);
  const invoices = invoicesResult?.items ?? [];

  const isLoading =
    isLoadingHealth ||
    isLoadingOrders ||
    isLoadingFulfillments ||
    isLoadingReturns ||
    isLoadingInvoices;

  const hasAnyError =
    isErrorHealth ||
    isErrorOrders ||
    isErrorFulfillments ||
    isErrorReturns ||
    isErrorInvoices;

  const handleRefreshAll = () => {
    void refetchHealth();
    void refetchOrders();
    void refetchFulfillments();
    void refetchReturns();
    void refetchInvoices();
  };

  if (isLoading) {
    return (
      <div className="space-y-8 w-full max-w-full">
        <Skeleton className="h-10 w-72 bg-surface rounded-none" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton
              key={i}
              className="h-28 rounded-none border border-border bg-surface"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <Skeleton className="lg:col-span-8 h-80 rounded-none border border-border bg-surface" />
          <Skeleton className="lg:col-span-4 h-80 rounded-none border border-border bg-surface" />
        </div>
      </div>
    );
  }

  // Cálculos de auditoría transversal
  const masterInvoices = invoices.filter(
    (inv: Invoice) => inv.type === InvoiceType.Master,
  );
  const zentricInvoices = invoices.filter(
    (inv: Invoice) => inv.type === InvoiceType.ZentricDetail,
  );
  const vendorInvoices = invoices.filter(
    (inv: Invoice) => inv.type === InvoiceType.VendorDetail,
  );
  const totalFacturado = masterInvoices.reduce((acc, inv) => acc + inv.totalAmount, 0);
  const totalComisiones = zentricInvoices.reduce((acc, inv) => acc + inv.totalAmount, 0);
  const totalLiquidadoVendedor = vendorInvoices.reduce(
    (acc, inv) => acc + inv.totalAmount,
    0,
  );
  const sumaSplit = totalComisiones + totalLiquidadoVendedor;
  const cuadreSplitExacto = totalFacturado === sumaSplit;

  const invoicedOrderIds = new Set(
    masterInvoices.map((inv: Invoice) => inv.customerOrderId),
  );
  const pedidosSinFacturaMaestra = orders.filter(
    (o: OrderListItem) =>
      (o.status === OrderStatus.Paid ||
        o.status === OrderStatus.Dispatched ||
        o.status === OrderStatus.Delivered) &&
      !invoicedOrderIds.has(o.id),
  ).length;
  const approvedPendingRefunds = returns.filter(
    (r: ReturnRequest) => r.status === ReturnStatus.Approved,
  ).length;

  const paidOrDeliveredOrders = orders.filter(
    (o: OrderListItem) =>
      o.status === OrderStatus.Paid ||
      o.status === OrderStatus.Dispatched ||
      o.status === OrderStatus.Delivered,
  ).length;

  const cancelledFulfillmentsCount = fulfillments.filter(
    (f: FulfillmentOrder) => f.status === FulfillmentStatus.Cancelled,
  ).length;

  const activeReturnsCount = returns.filter(
    (r: ReturnRequest) =>
      r.status === ReturnStatus.Requested || r.status === ReturnStatus.Approved,
  ).length;

  const isHealthy = health?.status === 'healthy';

  return (
    <div className="space-y-8 w-full max-w-full">
      {/* ── Encabezado Principal ────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-border">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground font-sans">
              Consola de Fiscalización y Auditoría
            </h1>
            <Badge
              variant="outline"
              pill={true}
              className="border-border text-brand font-mono text-xs"
            >
              Supervisor 360°
            </Badge>
            <Badge
              variant="outline"
              pill={true}
              className="border-border text-warning font-mono text-xs"
            >
              Sólo Lectura
            </Badge>
          </div>
          <p className="text-sm text-foreground-muted">
            Monitoreo transversal de pedidos, logística particionada, devoluciones y libro
            mayor tributario sin acceso a PII.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          pill={true}
          onClick={handleRefreshAll}
          className="border-border text-foreground-muted hover:text-foreground transition-all active:scale-[0.98]"
        >
          <RefreshCw className="h-4 w-4 mr-2" /> Actualizar Telemetría
        </Button>
      </div>

      {/* ── Alerta de Fallo Parcial en Telemetría ───────────────────────── */}
      {hasAnyError && (
        <Alert
          variant="destructive"
          className="rounded-none border-destructive bg-destructive/10 text-destructive"
        >
          <AlertCircle className="h-4 w-4 text-destructive" />
          <AlertTitle>Fallo parcial en telemetría de fiscalización</AlertTitle>
          <AlertDescription className="flex items-center justify-between gap-4">
            <span>
              Uno o más flujos auditados reportaron error de comunicación. Puede
              reintentar la sincronización.
            </span>
            <Button
              variant="outline"
              size="sm"
              pill={true}
              onClick={handleRefreshAll}
              className="border-destructive text-destructive hover:bg-destructive/10 shrink-0"
            >
              Reintentar
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* ── Hero KPI Strip ──────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Volumen Bruto Auditado */}
        <div className="rounded-none border border-border bg-surface p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-foreground-muted mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider font-sans">
              Volumen Bruto Auditado
            </span>
            <FileText className="h-4 w-4 text-brand" />
          </div>
          <div>
            <div className="text-2xl sm:text-3xl font-bold text-foreground font-mono tabular-nums tracking-tight">
              ${totalFacturado.toLocaleString('es-CO')}
            </div>
            <div className="text-xs text-brand mt-1 font-mono tabular-nums">
              Comisión 5%: ${totalComisiones.toLocaleString('es-CO')}
            </div>
          </div>
        </div>

        {/* KPI 2: Trazabilidad de Pedidos */}
        <div className="rounded-none border border-border bg-surface p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-foreground-muted mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider font-sans">
              Pedidos Globales
            </span>
            <ShoppingBag className="h-4 w-4 text-foreground-muted" />
          </div>
          <div>
            <div className="text-2xl sm:text-3xl font-bold text-foreground font-mono tabular-nums">
              {orders.length}
            </div>
            <div className="text-xs text-foreground-muted mt-1 font-mono tabular-nums">
              {paidOrDeliveredOrders} confirmados en flujo
            </div>
          </div>
        </div>

        {/* KPI 3: Red de Despachos y Quiebres */}
        <div className="rounded-none border border-border bg-surface p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-foreground-muted mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider font-sans">
              Órdenes de Despacho
            </span>
            <PackageCheck className="h-4 w-4 text-warning" />
          </div>
          <div>
            <div className="text-2xl sm:text-3xl font-bold text-foreground font-mono tabular-nums">
              {fulfillments.length}
            </div>
            <div className="text-xs text-warning mt-1 font-mono tabular-nums">
              {cancelledFulfillmentsCount} cancelados por quiebre
            </div>
          </div>
        </div>

        {/* KPI 4: Expedientes de Devolución */}
        <div className="rounded-none border border-border bg-surface p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-foreground-muted mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider font-sans">
              Devoluciones en Red
            </span>
            <RotateCcw className="h-4 w-4 text-foreground-muted" />
          </div>
          <div>
            <div className="text-2xl sm:text-3xl font-bold text-foreground font-mono tabular-nums">
              {returns.length}
            </div>
            <div className="text-xs text-foreground-muted mt-1 font-mono tabular-nums">
              {activeReturnsCount} pendientes de cierre
            </div>
          </div>
        </div>
      </div>

      {/* ── Composición Asimétrica Split-Frame (65% / 35%) ────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Lado Izquierdo (65%): Actividad Reciente de Pedidos Auditados */}
        <section className="lg:col-span-8 space-y-6">
          <div className="rounded-none border border-border bg-surface p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-4">
              <h2 className="text-base font-semibold text-foreground font-sans flex items-center gap-2">
                <Activity className="h-4 w-4 text-brand" />
                Matriz de Pedidos Auditados en Tiempo Real
              </h2>
              <Link
                to="/supervisor/orders"
                className="text-xs font-mono text-brand hover:underline flex items-center gap-1"
              >
                Ver todos ({orders.length})
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {orders.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <ShoppingBag className="h-8 w-8 text-foreground-muted mx-auto" />
                <p className="text-xs text-foreground-muted">
                  Sin pedidos registrados para fiscalización.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table density="compact">
                  <TableHeader>
                    <TableRow className="border-b border-border bg-surface-muted/40">
                      <TableHead className="py-2.5 px-3">ID Pedido</TableHead>
                      <TableHead className="py-2.5 px-3">Estado</TableHead>
                      <TableHead numeric className="py-2.5 px-3 text-right">
                        Líneas
                      </TableHead>
                      <TableHead numeric className="py-2.5 px-3 text-right">
                        Importe
                      </TableHead>
                      <TableHead className="py-2.5 px-3 text-right">Expediente</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="divide-y divide-border/40">
                    {orders.slice(0, 6).map((ord: OrderListItem) => (
                      <TableRow
                        key={ord.id}
                        className="hover:bg-surface-muted/40 transition-colors"
                      >
                        <TableCell className="py-3 px-3 font-mono text-foreground">
                          #{ord.id.substring(0, 8)}
                        </TableCell>
                        <TableCell className="py-3 px-3">
                          <StatusBadge tone={TONOS_DE_ESTADO_DE_PEDIDO[ord.status]}>
                            {NOMBRES_DE_ESTADO_DE_PEDIDO[ord.status]}
                          </StatusBadge>
                        </TableCell>
                        <TableCell
                          numeric
                          className="py-3 px-3 text-right font-mono text-foreground-muted tabular-nums"
                        >
                          {ord.itemCount}
                        </TableCell>
                        <TableCell
                          numeric
                          className="py-3 px-3 text-right font-mono font-semibold text-brand tabular-nums"
                        >
                          ${ord.totalAmount.toLocaleString('es-CO')}
                        </TableCell>
                        <TableCell className="py-3 px-3 text-right">
                          <Link
                            to="/supervisor/orders/$orderId"
                            params={{ orderId: ord.id }}
                            className="inline-flex items-center gap-1 text-xs font-mono text-foreground-muted hover:text-brand"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Auditar 360°
                          </Link>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>

          {/* Matriz de Conciliación Forense 5/95 y Alertas Operativas */}
          <div className="rounded-none border border-border bg-surface p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
              <h2 className="text-sm font-semibold text-foreground font-sans flex items-center gap-2 uppercase tracking-wider">
                <FileText className="h-4 w-4 text-brand" />
                Conciliación Forense Split (100% = 5% + 95%)
              </h2>
              <Badge
                variant="outline"
                pill={true}
                className={`font-mono text-xs ${
                  cuadreSplitExacto
                    ? 'border-brand/40 text-brand'
                    : 'border-warning/50 text-warning'
                }`}
              >
                {cuadreSplitExacto ? 'Cuadre Exacto 5/95' : 'Revisión de Split'}
              </Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 font-mono text-xs">
              <div className="rounded-none border border-border bg-surface-muted/40 p-3.5 space-y-1">
                <span className="text-[10px] uppercase text-foreground-muted block">
                  Factura Maestra (100%)
                </span>
                <span className="text-base font-bold text-foreground tabular-nums block">
                  ${totalFacturado.toLocaleString('es-CO')}
                </span>
                <span className="text-[10px] text-foreground-muted">
                  {masterInvoices.length} comprobantes
                </span>
              </div>
              <div className="rounded-none border border-border bg-surface-muted/40 p-3.5 space-y-1">
                <span className="text-[10px] uppercase text-foreground-muted block">
                  Retención Zentric (5%)
                </span>
                <span className="text-base font-bold text-brand tabular-nums block">
                  ${totalComisiones.toLocaleString('es-CO')}
                </span>
                <span className="text-[10px] text-foreground-muted">
                  {zentricInvoices.length} notas de comisión
                </span>
              </div>
              <div className="rounded-none border border-border bg-surface-muted/40 p-3.5 space-y-1">
                <span className="text-[10px] uppercase text-foreground-muted block">
                  Liquidación Vendedores (95%)
                </span>
                <span className="text-base font-bold text-foreground tabular-nums block">
                  ${totalLiquidadoVendedor.toLocaleString('es-CO')}
                </span>
                <span className="text-[10px] text-foreground-muted">
                  {vendorInvoices.length} liquidaciones
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 font-mono text-xs">
              <div className="rounded-none border border-border bg-surface p-3 flex items-center justify-between">
                <span className="text-foreground-muted">Pagados sin Factura:</span>
                <span
                  className={`font-bold tabular-nums ${pedidosSinFacturaMaestra > 0 ? 'text-warning' : 'text-brand'}`}
                >
                  {pedidosSinFacturaMaestra}
                </span>
              </div>
              <div className="rounded-none border border-border bg-surface p-3 flex items-center justify-between">
                <span className="text-foreground-muted">Quiebres Stock Fantasma:</span>
                <span
                  className={`font-bold tabular-nums ${cancelledFulfillmentsCount > 0 ? 'text-warning' : 'text-brand'}`}
                >
                  {cancelledFulfillmentsCount}
                </span>
              </div>
              <div className="rounded-none border border-border bg-surface p-3 flex items-center justify-between">
                <span className="text-foreground-muted">Por Reembolsar (Admin):</span>
                <span
                  className={`font-bold tabular-nums ${approvedPendingRefunds > 0 ? 'text-warning' : 'text-brand'}`}
                >
                  {approvedPendingRefunds}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Lado Derecho (35%): Salud Operativa, Privacidad y Estaciones ─── */}
        <section className="lg:col-span-4 space-y-6">
          {/* Telemetría de Salud */}
          <div className="rounded-none border border-border bg-surface p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground-muted uppercase tracking-wider">
                Estado del Servidor
              </span>
              <div className="flex items-center gap-1.5">
                <span
                  className={`h-2 w-2 rounded-full ${
                    isHealthy && !isErrorHealth
                      ? 'bg-brand'
                      : 'bg-destructive animate-pulse'
                  }`}
                />
                <span className="text-xs font-mono text-foreground">
                  {isHealthy && !isErrorHealth ? 'Operativo' : 'Degradado'}
                </span>
              </div>
            </div>

            <div className="text-[11px] text-foreground-muted space-y-1 font-mono">
              <div className="flex justify-between">
                <span>Base de Datos:</span>
                <span className="text-foreground">{health?.database ?? 'up'}</span>
              </div>
              <div className="flex justify-between">
                <span>Modo de Acceso:</span>
                <span className="text-brand">Auditoría Sin Mutación Comercial</span>
              </div>
              <div className="flex justify-between">
                <span>Excepción Autorizada:</span>
                <span className="text-warning">InventoryAdjust (ADR-0021)</span>
              </div>
            </div>
          </div>

          {/* Garantía de Privacidad PII */}
          <div className="rounded-none border border-border bg-surface p-5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-brand">
              <ShieldAlert className="h-4 w-4" />
              <span>Aislamiento de Privacidad (Sin PII)</span>
            </div>
            <p className="text-[11px] text-foreground-muted leading-relaxed">
              Por cumplimiento de la política{' '}
              <code className="font-mono text-foreground">UserAdministration</code>, el
              Supervisor audita identificadores transaccionales sin consultar el
              directorio de datos personales (
              <code className="font-mono text-foreground">/api/users</code>).
            </p>
          </div>

          {/* Accesos Rápidos de Fiscalización */}
          <div className="rounded-none border border-border bg-surface p-5 space-y-3">
            <h3 className="text-xs font-semibold text-foreground-muted uppercase tracking-wider">
              Módulos de Fiscalización
            </h3>

            <div className="space-y-2">
              <Link
                to="/supervisor/orders"
                className="flex items-center justify-between p-3 rounded-none bg-surface-muted/60 hover:bg-surface-muted border border-border transition-colors group"
              >
                <div className="flex items-center gap-2.5 text-xs text-foreground">
                  <ShoppingBag className="h-4 w-4 text-brand" />
                  <span>Pedidos Globales (Sólo Lectura)</span>
                </div>
                <ArrowUpRight className="h-3.5 w-3.5 text-foreground-muted group-hover:text-foreground transition-colors" />
              </Link>

              <Link
                to="/supervisor/fulfillments"
                className="flex items-center justify-between p-3 rounded-none bg-surface-muted/60 hover:bg-surface-muted border border-border transition-colors group"
              >
                <div className="flex items-center gap-2.5 text-xs text-foreground">
                  <PackageCheck className="h-4 w-4 text-brand" />
                  <span>Monitoreo de Despachos y Quiebres</span>
                </div>
                <ArrowUpRight className="h-3.5 w-3.5 text-foreground-muted group-hover:text-foreground transition-colors" />
              </Link>

              <Link
                to="/supervisor/returns"
                className="flex items-center justify-between p-3 rounded-none bg-surface-muted/60 hover:bg-surface-muted border border-border transition-colors group"
              >
                <div className="flex items-center gap-2.5 text-xs text-foreground">
                  <RotateCcw className="h-4 w-4 text-brand" />
                  <span>Fiscalización de Devoluciones</span>
                </div>
                <ArrowUpRight className="h-3.5 w-3.5 text-foreground-muted group-hover:text-foreground transition-colors" />
              </Link>

              <Link
                to="/supervisor/invoices"
                className="flex items-center justify-between p-3 rounded-none bg-surface-muted/60 hover:bg-surface-muted border border-border transition-colors group"
              >
                <div className="flex items-center gap-2.5 text-xs text-foreground">
                  <FileText className="h-4 w-4 text-brand" />
                  <span>Libro Mayor Tributario Split</span>
                </div>
                <ArrowUpRight className="h-3.5 w-3.5 text-foreground-muted group-hover:text-foreground transition-colors" />
              </Link>

              <Link
                to="/supervisor/inventory-audit"
                className="flex items-center justify-between p-3 rounded-none bg-surface-muted/60 hover:bg-surface-muted border border-border transition-colors group"
              >
                <div className="flex items-center gap-2.5 text-xs text-foreground">
                  <Sliders className="h-4 w-4 text-warning" />
                  <span>Auditoría de Stock por Conteo Físico</span>
                </div>
                <ArrowUpRight className="h-3.5 w-3.5 text-foreground-muted group-hover:text-foreground transition-colors" />
              </Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
