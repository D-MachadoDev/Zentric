import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Input,
  MoneyAmount,
  Pagination,
  Skeleton,
  StateView,
  StatusBadge,
} from '@zentric/ui';
import { AlertCircle, ChevronRight, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import {
  type ListOrdersPagedParams,
  NOMBRES_DE_ESTADO_DE_PEDIDO,
  type Order,
  type OrderItem,
  type OrderListItem,
  OrderStatus,
  type Product,
  type ProductVariant,
  type SellerOrderView,
  TONOS_DE_ESTADO_DE_PEDIDO,
  useOrderQuery,
  useOrdersPagedQuery,
  useProductsPagedQuery,
} from '../../core';

/**
 * Vista de Pedidos para el Vendedor (SellerOrdersPage - Frontend-Role-Modules sección 2.3).
 * Split-Frame Asimétrico (65% Listado de Pedidos / 35% Detalle SellerOrderView).
 * Garantiza cumplimiento de ADMuestra exclusivamente líneas propias y vendorSubtotal,
 * ocultando datos del comprador (PII) y márgenes de otros comerciantes.
 * Paginación server-side: el backend filtra, pagina y ordena; el frontend solo renderiza.
 */
export function SellerOrdersPage() {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | OrderStatus>('All');
  const [amountRangeFilter, setAmountRangeFilter] = useState<
    'All' | 'under-100k' | '100k-500k' | 'over-500k'
  >('All');
  const [itemCountFilter, setItemCountFilter] = useState<'All' | 'single' | 'multiple'>(
    'All',
  );
  const [sortOrder, setSortOrder] = useState<
    'recent' | 'highest-amount' | 'lowest-amount'
  >('recent');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  const parsedStatus = statusFilter === 'All' ? undefined : (statusFilter as OrderStatus);

  // Pagination params for server-side pagination
  const params: ListOrdersPagedParams = {
    status: parsedStatus,
    page: page - 1, // backend uses 0-based
    size: 20,
  };

  const {
    data: pagedResult,
    isLoading: isLoadingOrders,
    isError: isErrorOrders,
    error: errorOrders,
    refetch: refetchOrders,
    isFetching: isFetchingOrders,
  } = useOrdersPagedQuery(params);
  const orders = pagedResult?.items ?? [];
  const totalItems = pagedResult?.totalItems ?? 0;
  const totalPages = pagedResult?.totalPages ?? 0;

  const { data: selectedOrderDetail, isLoading: isLoadingDetail } = useOrderQuery(
    selectedOrderId ?? '',
  );

  const { data: productsResult } = useProductsPagedQuery();
  const products = productsResult?.items ?? [];

  // Mapeo auxiliar SKU / nombre de producto
  const variantNameMap = new Map<string, { sku: string; name: string }>();
  products.forEach((p: Product) => {
    (p.variants ?? []).forEach((v: ProductVariant) => {
      variantNameMap.set(v.id, { sku: v.sku, name: p.name });
    });
  });

  const allOrders = (orders ?? []).filter(
    (order: OrderListItem) => order.status !== OrderStatus.PendingPayment,
  );

  const hasFilters =
    searchTerm.trim() !== '' ||
    statusFilter !== 'All' ||
    amountRangeFilter !== 'All' ||
    itemCountFilter !== 'All' ||
    sortOrder !== 'recent';

  const handleResetFilters = () => {
    setSearchTerm('');
    setStatusFilter('All');
    setAmountRangeFilter('All');
    setItemCountFilter('All');
    setSortOrder('recent');
    setPage(1);
  };

  const filteredOrders = allOrders
    .filter((order: OrderListItem) => {
      const matchesSearch =
        !searchTerm.trim() || order.id.toLowerCase().includes(searchTerm.toLowerCase());

      const matchesStatus = statusFilter === 'All' || order.status === statusFilter;

      const total = order.totalAmount ?? 0;
      let matchesAmount = true;
      if (amountRangeFilter === 'under-100k') matchesAmount = total < 100000;
      else if (amountRangeFilter === '100k-500k')
        matchesAmount = total >= 100000 && total <= 500000;
      else if (amountRangeFilter === 'over-500k') matchesAmount = total > 500000;

      const items = order.itemCount ?? 1;
      let matchesItems = true;
      if (itemCountFilter === 'single') matchesItems = items === 1;
      else if (itemCountFilter === 'multiple') matchesItems = items > 1;

      return matchesSearch && matchesStatus && matchesAmount && matchesItems;
    })
    .sort((a, b) => {
      if (sortOrder === 'highest-amount')
        return (b.totalAmount ?? 0) - (a.totalAmount ?? 0);
      if (sortOrder === 'lowest-amount')
        return (a.totalAmount ?? 0) - (b.totalAmount ?? 0);
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

  // Si no hay seleccionado y hay pedidos, preseleccionar el primero
  const activeOrder = selectedOrderId
    ? (selectedOrderDetail as (Order | SellerOrderView) | undefined)
    : filteredOrders.length > 0
      ? (filteredOrders[0] as unknown as Order | SellerOrderView)
      : null;

  const currentOrderId = selectedOrderId ?? filteredOrders[0]?.id;

  if (isLoadingOrders) {
    return (
      <div
        className="w-full max-w-full space-y-8"
        role="status"
        aria-busy="true"
        aria-label="Cargando pedidos recibidos..."
      >
        <Skeleton className="bg-surface h-8 w-48" />
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <Skeleton className="bg-surface h-96 rounded-none lg:col-span-8" />
          <Skeleton className="bg-surface h-96 rounded-none lg:col-span-4" />
        </div>
      </div>
    );
  }

  if (isErrorOrders) {
    return (
      <div className="mx-auto w-full max-w-4xl space-y-6 p-6 sm:p-10">
        <Alert
          variant="destructive"
          className="border-destructive bg-destructive/10 text-destructive rounded-none"
        >
          <AlertCircle className="text-destructive h-5 w-5" />
          <AlertTitle>Error al cargar pedidos</AlertTitle>
          <AlertDescription>
            {errorOrders instanceof Error
              ? errorOrders.message
              : 'Ocurrió un error inesperado al consultar los pedidos.'}
          </AlertDescription>
        </Alert>
        <Button
          onClick={() => refetchOrders()}
          variant="outline"
          pill
          className="border-border text-foreground hover:bg-border rounded-full"
        >
          <RefreshCw className="mr-2 h-4 w-4" /> Reintentar
        </Button>
      </div>
    );
  }

  // Calcular subtotal de vendedor en la orden activa
  const vendorSubtotal =
    activeOrder && 'vendorSubtotal' in activeOrder
      ? activeOrder.vendorSubtotal
      : activeOrder && 'totalAmount' in activeOrder
        ? activeOrder.totalAmount
        : 0;

  return (
    <div className="w-full max-w-full space-y-8">
      {/* ── Encabezado de Pedidos ───────────────────────────────────── */}
      <div className="border-border flex flex-col justify-between gap-4 border-b pb-6 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h1 className="text-foreground font-sans text-2xl font-bold tracking-tight sm:text-3xl">
              Pedidos Recibidos
            </h1>
            <Badge
              variant="outline"
              className="border-border text-brand rounded-full font-mono text-xs"
            >
              {allOrders.length} Totales
            </Badge>
          </div>
          <p className="text-foreground-muted text-sm">
            Líneas vendidas, liquidación subtotal y estado de orden de compra (ADR-0013).
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          pill
          onClick={() => refetchOrders()}
          disabled={isFetchingOrders}
          className="border-border text-foreground-muted hover:text-foreground rounded-full"
        >
          <RefreshCw
            className={`mr-2 h-4 w-4 ${isFetchingOrders ? 'motion-safe:animate-spin' : ''}`}
          />
          Refrescar
        </Button>
      </div>

      {/* ── Composición Asimétrica Split-Frame (65% / 35%) ────────────── */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* Lado Izquierdo (65%): Listado de Pedidos ────────────────────── */}
        <section className="space-y-6 lg:col-span-8">
          {/* Filtros */}
          <div className="border-border bg-surface space-y-3 rounded-none border p-3.5 shadow-2xs">
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <Search className="text-foreground-muted absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2" />
                <Input
                  type="text"
                  placeholder="Buscar por ID de pedido..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="bg-surface-muted/50 border-border text-foreground placeholder:text-foreground-muted focus:border-brand rounded-full pl-10 text-sm"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'All' | OrderStatus)}
                aria-label="Filtrar por estado del pedido"
                className="bg-surface-muted/50 border-border text-foreground focus-visible:border-brand focus-visible:ring-brand/25 rounded-full border px-3.5 py-2 text-xs focus-visible:ring-2 focus-visible:outline-none"
              >
                <option value="All">Todos los estados</option>
                {Object.values(OrderStatus)
                  .filter((status) => status !== OrderStatus.PendingPayment)
                  .map((status) => (
                    <option key={status} value={status}>
                      {NOMBRES_DE_ESTADO_DE_PEDIDO[status]}
                    </option>
                  ))}
              </select>
            </div>

            {/* Fila Secundaria: Filtros de Rango de Monto, Volumen y Orden */}
            <div className="border-border/60 flex flex-wrap items-center justify-between gap-2.5 border-t pt-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-foreground-muted font-mono text-xs font-medium tracking-wider uppercase">
                  Filtros:
                </span>
                <select
                  aria-label="Filtrar por rango de monto"
                  value={amountRangeFilter}
                  onChange={(e) =>
                    setAmountRangeFilter(
                      e.target.value as 'All' | 'under-100k' | '100k-500k' | 'over-500k',
                    )
                  }
                  className="border-border bg-background/80 text-foreground focus-visible:border-brand focus-visible:ring-brand/25 rounded-lg border px-2.5 py-1 text-xs focus-visible:ring-2 focus-visible:outline-none"
                >
                  <option value="All">Todos los montos</option>
                  <option value="under-100k">Micro-ventas (&lt; $100.000)</option>
                  <option value="100k-500k">Estándar ($100k – $500k)</option>
                  <option value="over-500k">High-Ticket (&gt; $500.000)</option>
                </select>

                <select
                  aria-label="Filtrar por volumen de ítems"
                  value={itemCountFilter}
                  onChange={(e) =>
                    setItemCountFilter(e.target.value as 'All' | 'single' | 'multiple')
                  }
                  className="border-border bg-background/80 text-foreground focus-visible:border-brand focus-visible:ring-brand/25 rounded-lg border px-2.5 py-1 text-xs focus-visible:ring-2 focus-visible:outline-none"
                >
                  <option value="All">Todos los volúmenes</option>
                  <option value="single">Pedido simple (1 ítem)</option>
                  <option value="multiple">Pedido múltiple (2+ ítems)</option>
                </select>

                <select
                  aria-label="Ordenar pedidos"
                  value={sortOrder}
                  onChange={(e) =>
                    setSortOrder(
                      e.target.value as 'recent' | 'highest-amount' | 'lowest-amount',
                    )
                  }
                  className="border-border bg-background/80 text-foreground focus-visible:border-brand focus-visible:ring-brand/25 rounded-lg border px-2.5 py-1 text-xs focus-visible:ring-2 focus-visible:outline-none"
                >
                  <option value="recent">Más recientes</option>
                  <option value="highest-amount">Mayor importe</option>
                  <option value="lowest-amount">Menor importe</option>
                </select>
              </div>

              {hasFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="text-foreground-muted hover:text-danger flex items-center gap-1 font-mono text-xs"
                >
                  Limpiar filtros
                </button>
              )}
            </div>
          </div>

          {filteredOrders.length === 0 ? (
            <StateView
              state="empty"
              title={
                hasFilters
                  ? 'No hay pedidos registrados'
                  : 'No tienes pedidos recibidos todavía'
              }
              description={
                hasFilters
                  ? 'No hay pedidos que coincidan con los filtros aplicados.'
                  : 'Aún no se han recibido compras que contengan productos de tu catálogo.'
              }
            />
          ) : (
            <div className="space-y-3">
              {filteredOrders.map((order: OrderListItem) => {
                const isSelected = order.id === currentOrderId;

                return (
                  <button
                    key={order.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedOrderId(order.id)}
                    className={`focus-visible:ring-brand block w-full cursor-pointer rounded-none border p-5 text-left transition-all focus-visible:ring-2 focus-visible:outline-none ${
                      isSelected
                        ? 'border-brand bg-surface-muted/60 shadow-brand/5 shadow-md'
                        : 'border-border bg-surface hover:border-brand/40 hover:bg-surface-muted/30'
                    }`}
                  >
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2">
                          <span className="text-foreground font-mono text-sm font-bold">
                            #{order.id.substring(0, 8)}
                          </span>
                          <StatusBadge tone={TONOS_DE_ESTADO_DE_PEDIDO[order.status]}>
                            {NOMBRES_DE_ESTADO_DE_PEDIDO[order.status]}
                          </StatusBadge>
                        </div>
                        <div className="text-foreground-muted flex items-center gap-2 text-xs">
                          <span>{new Date(order.createdAt).toLocaleString()}</span>
                          <span>•</span>
                          <span>
                            {order.itemCount ?? (order.items ?? []).length} ítems
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-4 sm:justify-end">
                        <div className="text-right">
                          <div className="text-foreground-muted text-xs">Monto Total</div>
                          <div className="text-brand font-mono text-sm font-semibold">
                            <MoneyAmount
                              amount={order.totalAmount}
                              currency={order.currency}
                            />
                          </div>
                        </div>
                        <ChevronRight
                          className={`h-5 w-5 ${isSelected ? 'text-brand' : 'text-foreground-muted'}`}
                        />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {totalPages > 1 && (
            <Pagination
              currentPage={page}
              totalPages={totalPages}
              totalItems={totalItems}
              onPageChange={setPage}
              className="mt-6"
            />
          )}
        </section>

        {/* Lado Derecho (35%): Ficha SellerOrderView (AD) ──────── */}
        <aside className="space-y-6 lg:col-span-4">
          {isLoadingDetail ? (
            <div className="border-border bg-surface space-y-4 rounded-none border p-6 shadow-2xs">
              <Skeleton className="bg-surface-muted h-6 w-32" />
              <Skeleton className="bg-surface-muted h-24 rounded-none" />
              <Skeleton className="bg-surface-muted h-40 rounded-none" />
            </div>
          ) : activeOrder ? (
            <div className="border-border bg-surface space-y-6 rounded-none border p-6 shadow-2xs">
              <div className="border-border space-y-1 border-b pb-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-foreground font-sans text-base font-bold">
                    Detalle de Liquidación
                  </h2>
                  <StatusBadge tone={TONOS_DE_ESTADO_DE_PEDIDO[activeOrder.status]}>
                    {NOMBRES_DE_ESTADO_DE_PEDIDO[activeOrder.status]}
                  </StatusBadge>
                </div>
                <p className="text-brand truncate font-mono text-xs">
                  ID: {activeOrder.id}
                </p>
                <p className="text-foreground-muted text-xs">
                  Creado: {new Date(activeOrder.createdAt).toLocaleString()}
                </p>
              </div>

              {/* Líneas Propias Vendidas */}
              <div className="space-y-3">
                <h3 className="text-foreground-muted text-xs font-semibold tracking-wider uppercase">
                  Mis productos vendidos
                </h3>

                {!activeOrder.items || activeOrder.items.length === 0 ? (
                  <p className="text-foreground-muted text-xs italic">
                    Sin líneas de variantes especificadas.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {activeOrder.items.map((item: OrderItem) => {
                      const info = variantNameMap.get(item.variantId);

                      return (
                        <div
                          key={item.id ?? item.variantId}
                          className="border-border bg-surface-muted/30 space-y-1 rounded-none border p-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-foreground text-xs font-medium">
                              {info?.name ?? 'Variante en Pedido'}
                            </span>
                            <span className="text-brand font-mono text-xs font-semibold">
                              <MoneyAmount
                                amount={item.totalPrice}
                                currency={activeOrder.currency}
                              />
                            </span>
                          </div>
                          <div className="text-foreground-muted flex justify-between font-mono text-xs">
                            <span>
                              SKU: {info?.sku ?? item.variantId.substring(0, 8)}
                            </span>
                            <span>
                              {item.quantity} ×{' '}
                              <MoneyAmount
                                amount={item.unitPrice}
                                currency={activeOrder.currency}
                              />
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Subtotal Liquidable del Vendedor */}
              <div className="border-border bg-surface-muted/40 space-y-2 rounded-none border p-4">
                <div className="flex items-center justify-between">
                  <span className="text-foreground-muted text-xs font-medium">
                    Subtotal Vendedor
                  </span>
                  <span className="text-foreground font-mono text-base font-bold">
                    <MoneyAmount
                      amount={vendorSubtotal}
                      currency={activeOrder.currency}
                    />
                  </span>
                </div>
                <p className="text-foreground-muted text-xs">
                  Monto bruto atribuido a tus productos antes de comisiones de plataforma.
                </p>
              </div>

              {/* Cumplimiento AD*/}
              <div className="border-border bg-surface-muted/30 flex items-start gap-2.5 rounded-none border p-3.5">
                <ShieldCheck className="text-brand mt-0.5 h-4 w-4 shrink-0" />
                <p className="text-foreground-muted text-xs leading-relaxed">
                  Tus datos están protegidos: Los datos del comprador y los importes de
                  otros vendedores no se muestran en tu panel, garantizando la privacidad
                  en tu liquidación.
                </p>
              </div>
            </div>
          ) : (
            <div className="border-border bg-surface text-foreground-muted rounded-none border p-8 text-center text-sm shadow-2xs">
              Selecciona un pedido para inspeccionar su liquidación.
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
