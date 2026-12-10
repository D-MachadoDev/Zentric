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
  StatusBadge,
} from '@zentric/ui';
import {
  AlertCircle,
  ArrowRight,
  Boxes,
  Package,
  PlusCircle,
  RotateCcw,
  TrendingUp,
  Truck,
} from 'lucide-react';
import {
  type FulfillmentOrder,
  FulfillmentStatus,
  getDefaultSession,
  type Inventory,
  type Invoice,
  InvoiceType,
  type OrderListItem,
  OrderStatus,
  type Product,
  ProductStatus,
  type ReturnRequest,
  ReturnStatus,
  useFulfillmentsQuery,
  useInventoriesQuery,
  useInvoicesQuery,
  useOrdersQuery,
  useProductsPagedQuery,
  useReturnsQuery,
} from '../../core';

/**
 * Panel Principal del Vendedor (SellerDashboardPage - Frontend-Role-Modules sección 2.3).
 * Hero KPI Strip + Split-Frame (65% Pedidos Recientes / 35% Operaciones Logísticas).
 * Métrica dominante con subtotal neto liquidado en facturas VendorDetail.
 */
export function SellerDashboardPage() {
  const vendorId = getDefaultSession()?.getUserId() ?? undefined;
  const {
    data: productsResult,
    isLoading: isLoadingProducts,
    isError: isErrorProducts,
  } = useProductsPagedQuery({ vendorId });
  const products = productsResult?.items ?? [];
  const { data: orders, isLoading: isLoadingOrders } = useOrdersQuery();
  const { data: pendingPaymentOrders } = useOrdersQuery(OrderStatus.PendingPayment);
  const { data: fulfillments } = useFulfillmentsQuery();
  const { data: invoices } = useInvoicesQuery();
  const { data: inventories } = useInventoriesQuery();
  const { data: returns } = useReturnsQuery();

  const allProducts = products;
  const publishedCount = allProducts.filter(
    (p: Product) => p.status === ProductStatus.Published,
  ).length;
  const suspendedCount = allProducts.filter(
    (p: Product) => p.status === ProductStatus.Suspended,
  ).length;

  const allFulfillments = fulfillments ?? [];
  const pendingPackCount = allFulfillments.filter(
    (f: FulfillmentOrder) => f.status === FulfillmentStatus.PendingPack,
  ).length;

  // Facturas de vendedor (VendorDetail) para el consolidado financiero (95% neto)
  const vendorInvoices = (invoices ?? []).filter(
    (inv: Invoice) => inv.type === InvoiceType.VendorDetail,
  );
  const netSettledTotal = vendorInvoices.reduce(
    (sum: number, inv: Invoice) => sum + inv.totalAmount,
    0,
  );
  const grossSoldEstimated = Math.round(netSettledTotal / 0.95);
  const platformCommissionEstimated = Math.max(0, grossSoldEstimated - netSettledTotal);

  // Salud de stock y postventa del vendedor
  const allInventories = inventories ?? [];
  const lowStockCount = allInventories.filter(
    (inv: Inventory) => inv.availableQuantity <= 5,
  ).length;
  const pendingReturnsCount = (returns ?? []).filter(
    (r: ReturnRequest) => r.status === ReturnStatus.Requested,
  ).length;

  const recentOrders = (orders ?? []).slice(0, 5);
  const potentialCustomersCount = (pendingPaymentOrders ?? []).length;

  if (isLoadingProducts || isLoadingOrders) {
    return (
      <div className="w-full max-w-full space-y-8">
        <Skeleton className="bg-surface h-8 w-48" />
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-4">
          <Skeleton className="bg-surface h-28 rounded-none" />
          <Skeleton className="bg-surface h-28 rounded-none" />
          <Skeleton className="bg-surface h-28 rounded-none" />
          <Skeleton className="bg-surface h-28 rounded-none" />
        </div>
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <Skeleton className="bg-surface h-80 rounded-none lg:col-span-8" />
          <Skeleton className="bg-surface h-80 rounded-none lg:col-span-4" />
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-full space-y-8">
      {/* ── Encabezado de la Consola del Vendedor ─────────────────────── */}
      <div className="border-border flex flex-col justify-between gap-4 border-b pb-6 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h1 className="text-foreground font-sans text-2xl font-bold tracking-tight sm:text-3xl">
              Consola del Vendedor
            </h1>
            <Badge
              variant="outline"
              className="border-border text-brand rounded-full text-xs font-medium"
            >
              Portal Comercial
            </Badge>
          </div>
          <p className="text-foreground-muted text-sm">
            Supervisión de catálogo propio, abastecimiento en bodegas físicas y empaque de
            despachos.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link to="/seller/products/new">
            <Button
              pill
              className="bg-brand hover:bg-brand/90 text-primary-foreground rounded-full text-xs font-bold shadow-xs"
            >
              <PlusCircle className="mr-1.5 h-4 w-4" />
              Nuevo Producto
            </Button>
          </Link>
          <Link to="/seller/inventory">
            <Button
              variant="outline"
              size="sm"
              pill
              className="border-border text-foreground-muted hover:text-foreground rounded-full"
            >
              <Boxes className="mr-1.5 h-4 w-4" /> Cargar Stock
            </Button>
          </Link>
        </div>
      </div>

      {isErrorProducts && (
        <Alert
          variant="destructive"
          className="border-destructive bg-destructive/10 text-destructive rounded-none"
        >
          <AlertCircle className="text-destructive h-5 w-5" />
          <AlertTitle>Aviso del Catálogo</AlertTitle>
          <AlertDescription className="text-xs">
            No fue posible conectar con el inventario del vendedor. Reintente más tarde.
          </AlertDescription>
        </Alert>
      )}

      {/* ── Hero KPI Strip Asimétrico ───────────────────────────────────── */}
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          className="border-border rounded-none"
          title="Liquidación Neta Acumulada"
          value={<MoneyAmount amount={netSettledTotal} currency="COP" />}
          badge={{ label: 'Liquidado', tone: 'success' }}
          icon={TrendingUp}
          subtitle="Total acreditado en facturas VendorDetail"
        />
        <StatCard
          className="border-border rounded-none"
          title="Productos Publicados"
          value={publishedCount.toString()}
          badge={{ label: 'En Venta', tone: 'info' }}
          icon={Package}
          subtitle="Visibles en el catálogo del comprador"
        />
        <StatCard
          className="border-border rounded-none"
          title="Productos Suspendidos"
          value={suspendedCount.toString()}
          badge={{ label: 'En Pausa', tone: 'neutral' }}
          icon={Boxes}
          subtitle="Pausados temporalmente de la venta"
        />
        <StatCard
          className="border-border rounded-none"
          title="Despachos por Empacar"
          value={pendingPackCount.toString()}
          badge={{
            label: pendingPackCount > 0 ? 'Pendiente' : 'Al Día',
            tone: pendingPackCount > 0 ? 'warning' : 'neutral',
          }}
          icon={Truck}
          subtitle="Órdenes pagadas en espera de empaque"
        />
        <StatCard
          className="border-border rounded-none"
          title="Clientes Potenciales"
          value={potentialCustomersCount.toString()}
          badge={{
            label: potentialCustomersCount > 0 ? 'Leads' : 'Sin Leads',
            tone: potentialCustomersCount > 0 ? 'info' : 'neutral',
          }}
          icon={TrendingUp}
          subtitle="Pedidos en pago pendiente (checkout iniciado)"
        />
      </div>

      {/* ── Split-Frame Asimétrico (65% Pedidos / 35% Accesos Operativos) ── */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* Lado Izquierdo: Pedidos Recientes (65% -> col-span-8) */}
        <div className="space-y-4 lg:col-span-8">
          <div className="border-border bg-surface overflow-hidden rounded-none border shadow-2xs">
            <div className="border-border bg-surface-muted/30 flex items-center justify-between border-b p-5 sm:p-6">
              <div>
                <h2 className="text-foreground font-sans text-base font-bold tracking-tight sm:text-lg">
                  Pedidos Recientes de mis Productos
                </h2>
                <p className="text-foreground-muted mt-0.5 text-xs sm:text-sm">
                  Órdenes directas que contienen artículos de tu catálogo
                </p>
              </div>
              <Link to="/seller/orders">
                <Button
                  variant="ghost"
                  size="sm"
                  pill
                  className="text-brand hover:text-brand/80 rounded-full text-xs font-semibold sm:text-sm"
                >
                  Ver Todos ({orders?.length ?? 0}){' '}
                  <ArrowRight className="ml-1 h-4 w-4" />
                </Button>
              </Link>
            </div>

            {recentOrders.length === 0 ? (
              <div className="text-foreground-muted p-10 text-center text-sm font-medium">
                Sin ventas registradas recientemente en su cuenta de vendedor.
              </div>
            ) : (
              <div className="divide-border divide-y">
                {recentOrders.map((order: OrderListItem) => (
                  <div
                    key={order.id}
                    className="hover:bg-surface-muted/30 flex flex-col justify-between gap-4 p-5 transition-colors sm:flex-row sm:items-center sm:p-6"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="text-foreground text-sm font-bold tracking-tight sm:text-base">
                          Pedido #{order.id.slice(0, 8)}
                        </span>
                        <StatusBadge tone="neutral">{order.status}</StatusBadge>
                      </div>
                      <p className="text-foreground-muted font-sans text-xs sm:text-sm">
                        Fecha: {new Date(order.createdAt).toLocaleDateString('es-CO')} •{' '}
                        {order.itemCount} línea(s)
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-left sm:flex-col sm:items-end sm:justify-center sm:text-right">
                      <div className="text-foreground font-sans text-base font-bold tabular-nums sm:text-lg">
                        <MoneyAmount
                          amount={order.totalAmount}
                          currency={order.currency}
                        />
                      </div>
                      <Link to="/seller/orders">
                        <span className="text-brand cursor-pointer text-xs font-medium hover:underline sm:text-sm">
                          Ver Desglose
                        </span>
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Lado Derecho: Cola Operativa (35% -> col-span-4) */}
        <div className="space-y-6 lg:col-span-4">
          {/* Desglose Financiero Split (100% / 5% / 95%) */}
          <div className="border-border bg-surface space-y-4 rounded-none border p-5 shadow-2xs sm:p-6">
            <div className="border-border flex items-center justify-between border-b pb-3">
              <h2 className="text-foreground font-sans text-sm font-bold tracking-wide">
                Liquidación Split (5% / 95%)
              </h2>
              <Badge
                variant="outline"
                className="border-brand/40 text-brand rounded-full text-xs font-medium"
              >
                ADR-0023
              </Badge>
            </div>
            <div className="space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-foreground-muted">Ventas Brutas (100%):</span>
                <span className="text-foreground text-base font-semibold tabular-nums">
                  <MoneyAmount amount={grossSoldEstimated} currency="COP" />
                </span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-foreground-muted">Comisión Zentric (-5%):</span>
                <span className="text-warning text-base font-semibold tabular-nums">
                  - <MoneyAmount amount={platformCommissionEstimated} currency="COP" />
                </span>
              </div>
              <div className="border-border flex items-center justify-between border-t pt-3">
                <span className="text-foreground text-sm font-bold sm:text-base">
                  Neto Vendedor (95%):
                </span>
                <span className="text-brand text-xl font-black tracking-tight tabular-nums sm:text-2xl">
                  <MoneyAmount amount={netSettledTotal} currency="COP" />
                </span>
              </div>
            </div>
          </div>

          {/* Radar de Stock y Postventa */}
          <div className="border-border bg-surface space-y-4 rounded-none border p-5 shadow-2xs sm:p-6">
            <h2 className="text-foreground font-sans text-sm font-bold tracking-wide">
              Radar de Stock y Postventa
            </h2>
            <div className="grid grid-cols-2 gap-3.5">
              <Link
                to="/seller/inventory"
                className="border-border bg-surface-muted/30 hover:border-brand/50 hover:bg-surface-muted/60 rounded-none border p-4 transition-all"
              >
                <span className="text-foreground-muted block text-xs font-semibold tracking-wider uppercase">
                  Stock Crítico
                </span>
                <span
                  className={`my-1 block text-2xl font-extrabold tabular-nums sm:text-3xl ${lowStockCount > 0 ? 'text-warning' : 'text-brand'}`}
                >
                  {lowStockCount}
                </span>
                <span className="text-foreground-muted block text-xs">
                  variantes ≤ 5 uds
                </span>
              </Link>
              <Link
                to="/seller/returns"
                className="border-border bg-surface-muted/30 hover:border-brand/50 hover:bg-surface-muted/60 rounded-none border p-4 transition-all"
              >
                <span className="text-foreground-muted block text-xs font-semibold tracking-wider uppercase">
                  Devoluciones
                </span>
                <span
                  className={`my-1 block text-2xl font-extrabold tabular-nums sm:text-3xl ${pendingReturnsCount > 0 ? 'text-warning' : 'text-brand'}`}
                >
                  {pendingReturnsCount}
                </span>
                <span className="text-foreground-muted block text-xs">por decidir</span>
              </Link>
            </div>
          </div>

          <div className="border-border bg-surface space-y-4 rounded-none border p-5 shadow-2xs sm:p-6">
            <h2 className="text-foreground font-sans text-sm font-bold tracking-wide">
              Acciones Rápidas
            </h2>

            <div className="space-y-2.5">
              <Link to="/seller/products" className="block">
                <Button
                  variant="outline"
                  pill
                  className="border-border text-foreground hover:bg-surface-muted h-11 w-full justify-start rounded-full px-4 text-sm font-medium transition-colors"
                >
                  <Package className="text-brand mr-3 h-4.5 w-4.5 shrink-0" />
                  Gestionar Catálogo de Productos
                </Button>
              </Link>
              <Link to="/seller/inventory" className="block">
                <Button
                  variant="outline"
                  pill
                  className="border-border text-foreground hover:bg-surface-muted h-11 w-full justify-start rounded-full px-4 text-sm font-medium transition-colors"
                >
                  <Boxes className="text-brand mr-3 h-4.5 w-4.5 shrink-0" />
                  Abastecimiento de Bodegas
                </Button>
              </Link>
              <Link to="/seller/fulfillments" className="block">
                <Button
                  variant="outline"
                  pill
                  className="border-border text-foreground hover:bg-surface-muted h-11 w-full justify-start rounded-full px-4 text-sm font-medium transition-colors"
                >
                  <Truck className="text-warning mr-3 h-4.5 w-4.5 shrink-0" />
                  Cola de Empaque y Despachos
                </Button>
              </Link>
              <Link to="/seller/returns" className="block">
                <Button
                  variant="outline"
                  pill
                  className="border-border text-foreground hover:bg-surface-muted h-11 w-full justify-start rounded-full px-4 text-sm font-medium transition-colors"
                >
                  <RotateCcw className="text-brand mr-3 h-4.5 w-4.5 shrink-0" />
                  Aprobación de Devoluciones
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
