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
      <div className="w-full max-w-full space-y-8">
        <Skeleton className="bg-surface h-10 w-72 rounded-none" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton
              key={i}
              className="border-border bg-surface h-28 rounded-none border"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <Skeleton className="border-border bg-surface h-80 rounded-none border lg:col-span-8" />
          <Skeleton className="border-border bg-surface h-80 rounded-none border lg:col-span-4" />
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
    <div className="w-full max-w-full space-y-8">
      {/* ── Encabezado Principal ────────────────────────────────────────── */}
      <div className="border-border flex flex-col justify-between gap-4 border-b pb-6 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-foreground font-sans text-2xl font-bold tracking-tight sm:text-3xl">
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
          <p className="text-foreground-muted text-sm">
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
          <RefreshCw className="mr-2 h-4 w-4" /> Actualizar Telemetría
        </Button>
      </div>

      {/* ── Alerta de Fallo Parcial en Telemetría ───────────────────────── */}
      {hasAnyError && (
        <Alert
          variant="destructive"
          className="border-destructive bg-destructive/10 text-destructive rounded-none"
        >
          <AlertCircle className="text-destructive h-4 w-4" />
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
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* KPI 1: Volumen Bruto Auditado */}
        <div className="border-border bg-surface flex flex-col justify-between rounded-none border p-5">
          <div className="text-foreground-muted mb-2 flex items-center justify-between">
            <span className="font-sans text-xs font-semibold tracking-wider uppercase">
              Volumen Bruto Auditado
            </span>
            <FileText className="text-brand h-4 w-4" />
          </div>
          <div>
            <div className="text-foreground font-mono text-2xl font-bold tracking-tight tabular-nums sm:text-3xl">
              ${totalFacturado.toLocaleString('es-CO')}
            </div>
            <div className="text-brand mt-1 font-mono text-xs tabular-nums">
              Comisión 5%: ${totalComisiones.toLocaleString('es-CO')}
            </div>
          </div>
        </div>

        {/* KPI 2: Trazabilidad de Pedidos */}
        <div className="border-border bg-surface flex flex-col justify-between rounded-none border p-5">
          <div className="text-foreground-muted mb-2 flex items-center justify-between">
            <span className="font-sans text-xs font-semibold tracking-wider uppercase">
              Pedidos Globales
            </span>
            <ShoppingBag className="text-foreground-muted h-4 w-4" />
          </div>
          <div>
            <div className="text-foreground font-mono text-2xl font-bold tabular-nums sm:text-3xl">
              {orders.length}
            </div>
            <div className="text-foreground-muted mt-1 font-mono text-xs tabular-nums">
              {paidOrDeliveredOrders} confirmados en flujo
            </div>
          </div>
        </div>

        {/* KPI 3: Red de Despachos y Quiebres */}
        <div className="border-border bg-surface flex flex-col justify-between rounded-none border p-5">
          <div className="text-foreground-muted mb-2 flex items-center justify-between">
            <span className="font-sans text-xs font-semibold tracking-wider uppercase">
              Órdenes de Despacho
            </span>
            <PackageCheck className="text-warning h-4 w-4" />
          </div>
          <div>
            <div className="text-foreground font-mono text-2xl font-bold tabular-nums sm:text-3xl">
              {fulfillments.length}
            </div>
            <div className="text-warning mt-1 font-mono text-xs tabular-nums">
              {cancelledFulfillmentsCount} cancelados por quiebre
            </div>
          </div>
        </div>

        {/* KPI 4: Expedientes de Devolución */}
        <div className="border-border bg-surface flex flex-col justify-between rounded-none border p-5">
          <div className="text-foreground-muted mb-2 flex items-center justify-between">
            <span className="font-sans text-xs font-semibold tracking-wider uppercase">
              Devoluciones en Red
            </span>
            <RotateCcw className="text-foreground-muted h-4 w-4" />
          </div>
          <div>
            <div className="text-foreground font-mono text-2xl font-bold tabular-nums sm:text-3xl">
              {returns.length}
            </div>
            <div className="text-foreground-muted mt-1 font-mono text-xs tabular-nums">
              {activeReturnsCount} pendientes de cierre
            </div>
          </div>
        </div>
      </div>

      {/* ── Composición Asimétrica Split-Frame (65% / 35%) ────────────── */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* Lado Izquierdo (65%): Actividad Reciente de Pedidos Auditados */}
        <section className="space-y-6 lg:col-span-8">
          <div className="border-border bg-surface space-y-4 rounded-none border p-6">
            <div className="border-border flex items-center justify-between border-b pb-4">
              <h2 className="text-foreground flex items-center gap-2 font-sans text-base font-semibold">
                <Activity className="text-brand h-4 w-4" />
                Matriz de Pedidos Auditados en Tiempo Real
              </h2>
              <Link
                to="/supervisor/orders"
                className="text-brand flex items-center gap-1 font-mono text-xs hover:underline"
              >
                Ver todos ({orders.length})
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {orders.length === 0 ? (
              <div className="space-y-2 py-10 text-center">
                <ShoppingBag className="text-foreground-muted mx-auto h-8 w-8" />
                <p className="text-foreground-muted text-xs">
                  Sin pedidos registrados para fiscalización.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table density="compact">
                  <TableHeader>
                    <TableRow className="border-border bg-surface-muted/40 border-b">
                      <TableHead className="px-3 py-2.5">ID Pedido</TableHead>
                      <TableHead className="px-3 py-2.5">Estado</TableHead>
                      <TableHead numeric className="px-3 py-2.5 text-right">
                        Líneas
                      </TableHead>
                      <TableHead numeric className="px-3 py-2.5 text-right">
                        Importe
                      </TableHead>
                      <TableHead className="px-3 py-2.5 text-right">Expediente</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="divide-border/40 divide-y">
                    {orders.slice(0, 6).map((ord: OrderListItem) => (
                      <TableRow
                        key={ord.id}
                        className="hover:bg-surface-muted/40 transition-colors"
                      >
                        <TableCell className="text-foreground px-3 py-3 font-mono">
                          #{ord.id.substring(0, 8)}
                        </TableCell>
                        <TableCell className="px-3 py-3">
                          <StatusBadge tone={TONOS_DE_ESTADO_DE_PEDIDO[ord.status]}>
                            {NOMBRES_DE_ESTADO_DE_PEDIDO[ord.status]}
                          </StatusBadge>
                        </TableCell>
                        <TableCell
                          numeric
                          className="text-foreground-muted px-3 py-3 text-right font-mono tabular-nums"
                        >
                          {ord.itemCount}
                        </TableCell>
                        <TableCell
                          numeric
                          className="text-brand px-3 py-3 text-right font-mono font-semibold tabular-nums"
                        >
                          ${ord.totalAmount.toLocaleString('es-CO')}
                        </TableCell>
                        <TableCell className="px-3 py-3 text-right">
                          <Link
                            to="/supervisor/orders/$orderId"
                            params={{ orderId: ord.id }}
                            className="text-foreground-muted hover:text-brand inline-flex items-center gap-1 font-mono text-xs"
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
          <div className="border-border bg-surface space-y-4 rounded-none border p-6">
            <div className="border-border flex flex-wrap items-center justify-between gap-2 border-b pb-3">
              <h2 className="text-foreground flex items-center gap-2 font-sans text-sm font-semibold tracking-wider uppercase">
                <FileText className="text-brand h-4 w-4" />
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

            <div className="grid grid-cols-1 gap-4 font-mono text-xs sm:grid-cols-3">
              <div className="border-border bg-surface-muted/40 space-y-1 rounded-none border p-3.5">
                <span className="text-foreground-muted block text-[10px] uppercase">
                  Factura Maestra (100%)
                </span>
                <span className="text-foreground block text-base font-bold tabular-nums">
                  ${totalFacturado.toLocaleString('es-CO')}
                </span>
                <span className="text-foreground-muted text-[10px]">
                  {masterInvoices.length} comprobantes
                </span>
              </div>
              <div className="border-border bg-surface-muted/40 space-y-1 rounded-none border p-3.5">
                <span className="text-foreground-muted block text-[10px] uppercase">
                  Retención Zentric (5%)
                </span>
                <span className="text-brand block text-base font-bold tabular-nums">
                  ${totalComisiones.toLocaleString('es-CO')}
                </span>
                <span className="text-foreground-muted text-[10px]">
                  {zentricInvoices.length} notas de comisión
                </span>
              </div>
              <div className="border-border bg-surface-muted/40 space-y-1 rounded-none border p-3.5">
                <span className="text-foreground-muted block text-[10px] uppercase">
                  Liquidación Vendedores (95%)
                </span>
                <span className="text-foreground block text-base font-bold tabular-nums">
                  ${totalLiquidadoVendedor.toLocaleString('es-CO')}
                </span>
                <span className="text-foreground-muted text-[10px]">
                  {vendorInvoices.length} liquidaciones
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 pt-1 font-mono text-xs sm:grid-cols-3">
              <div className="border-border bg-surface flex items-center justify-between rounded-none border p-3">
                <span className="text-foreground-muted">Pagados sin Factura:</span>
                <span
                  className={`font-bold tabular-nums ${pedidosSinFacturaMaestra > 0 ? 'text-warning' : 'text-brand'}`}
                >
                  {pedidosSinFacturaMaestra}
                </span>
              </div>
              <div className="border-border bg-surface flex items-center justify-between rounded-none border p-3">
                <span className="text-foreground-muted">Quiebres Stock Fantasma:</span>
                <span
                  className={`font-bold tabular-nums ${cancelledFulfillmentsCount > 0 ? 'text-warning' : 'text-brand'}`}
                >
                  {cancelledFulfillmentsCount}
                </span>
              </div>
              <div className="border-border bg-surface flex items-center justify-between rounded-none border p-3">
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
        <section className="space-y-6 lg:col-span-4">
          {/* Telemetría de Salud */}
          <div className="border-border bg-surface space-y-3 rounded-none border p-5">
            <div className="flex items-center justify-between">
              <span className="text-foreground-muted text-xs font-semibold tracking-wider uppercase">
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
                <span className="text-foreground font-mono text-xs">
                  {isHealthy && !isErrorHealth ? 'Operativo' : 'Degradado'}
                </span>
              </div>
            </div>

            <div className="text-foreground-muted space-y-1 font-mono text-[11px]">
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
          <div className="border-border bg-surface space-y-2 rounded-none border p-5">
            <div className="text-brand flex items-center gap-2 text-xs font-semibold">
              <ShieldAlert className="h-4 w-4" />
              <span>Aislamiento de Privacidad (Sin PII)</span>
            </div>
            <p className="text-foreground-muted text-[11px] leading-relaxed">
              Por cumplimiento de la política{' '}
              <code className="text-foreground font-mono">UserAdministration</code>, el
              Supervisor audita identificadores transaccionales sin consultar el
              directorio de datos personales (
              <code className="text-foreground font-mono">/api/users</code>).
            </p>
          </div>

          {/* Accesos Rápidos de Fiscalización */}
          <div className="border-border bg-surface space-y-3 rounded-none border p-5">
            <h3 className="text-foreground-muted text-xs font-semibold tracking-wider uppercase">
              Módulos de Fiscalización
            </h3>

            <div className="space-y-2">
              <Link
                to="/supervisor/orders"
                className="bg-surface-muted/60 hover:bg-surface-muted border-border group flex items-center justify-between rounded-none border p-3 transition-colors"
              >
                <div className="text-foreground flex items-center gap-2.5 text-xs">
                  <ShoppingBag className="text-brand h-4 w-4" />
                  <span>Pedidos Globales (Sólo Lectura)</span>
                </div>
                <ArrowUpRight className="text-foreground-muted group-hover:text-foreground h-3.5 w-3.5 transition-colors" />
              </Link>

              <Link
                to="/supervisor/fulfillments"
                className="bg-surface-muted/60 hover:bg-surface-muted border-border group flex items-center justify-between rounded-none border p-3 transition-colors"
              >
                <div className="text-foreground flex items-center gap-2.5 text-xs">
                  <PackageCheck className="text-brand h-4 w-4" />
                  <span>Monitoreo de Despachos y Quiebres</span>
                </div>
                <ArrowUpRight className="text-foreground-muted group-hover:text-foreground h-3.5 w-3.5 transition-colors" />
              </Link>

              <Link
                to="/supervisor/returns"
                className="bg-surface-muted/60 hover:bg-surface-muted border-border group flex items-center justify-between rounded-none border p-3 transition-colors"
              >
                <div className="text-foreground flex items-center gap-2.5 text-xs">
                  <RotateCcw className="text-brand h-4 w-4" />
                  <span>Fiscalización de Devoluciones</span>
                </div>
                <ArrowUpRight className="text-foreground-muted group-hover:text-foreground h-3.5 w-3.5 transition-colors" />
              </Link>

              <Link
                to="/supervisor/invoices"
                className="bg-surface-muted/60 hover:bg-surface-muted border-border group flex items-center justify-between rounded-none border p-3 transition-colors"
              >
                <div className="text-foreground flex items-center gap-2.5 text-xs">
                  <FileText className="text-brand h-4 w-4" />
                  <span>Libro Mayor Tributario Split</span>
                </div>
                <ArrowUpRight className="text-foreground-muted group-hover:text-foreground h-3.5 w-3.5 transition-colors" />
              </Link>

              <Link
                to="/supervisor/inventory-audit"
                className="bg-surface-muted/60 hover:bg-surface-muted border-border group flex items-center justify-between rounded-none border p-3 transition-colors"
              >
                <div className="text-foreground flex items-center gap-2.5 text-xs">
                  <Sliders className="text-warning h-4 w-4" />
                  <span>Auditoría de Stock por Conteo Físico</span>
                </div>
                <ArrowUpRight className="text-foreground-muted group-hover:text-foreground h-3.5 w-3.5 transition-colors" />
              </Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
