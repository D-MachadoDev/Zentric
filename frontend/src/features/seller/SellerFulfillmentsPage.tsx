import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Input,
  Pagination,
  Skeleton,
  StateView,
  StatusBadge,
} from '@zentric/ui';
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  CheckCircle2,
  ChevronRight,
  Filter,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Truck,
  Warehouse as WarehouseIcon,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  type FulfillmentOrder,
  FulfillmentStatus,
  type ListFulfillmentsPagedParams,
  NOMBRES_DE_ESTADO_DE_DESPACHO,
  type Product,
  type Shipment,
  TONOS_DE_ESTADO_DE_DESPACHO,
  useCancelGhostStockMutation,
  useDispatchFulfillmentMutation,
  useFulfillmentsPagedQuery,
  usePackFulfillmentMutation,
  useProductsPagedQuery,
  useWarehousesQuery,
  type Warehouse,
} from '../../core';

/**
 * Cola Operativa de Despachos del Vendedor (SellerFulfillmentsPage - Frontend-Role-Modules sección 2.3).
 * Split-Frame Asimétrico (65% Cola de Despachos / 35% Estación de Empaque y Reporte de Quiebre).
 *
 * Invariante de Seguridad Estricta:
 * El vendedor puede empacar (pack), despachar (dispatch) o reportar quiebre (cancel-ghost-stock).
 * La certificación de entrega (deliver) está estrictamente oculta y reservada al Operador Logístico.
 * Paginación server-side: el backend filtra, pagina y ordena; el frontend solo renderiza.
 */
export function SellerFulfillmentsPage() {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | FulfillmentStatus>('All');
  const [selectedFulfillmentId, setSelectedFulfillmentId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [warehouseFilter, setWarehouseFilter] = useState<'All' | string>('All');
  const [trackingFilter, setTrackingFilter] = useState<
    'All' | 'with-tracking' | 'pending-tracking'
  >('All');
  const [sortOrder, setSortOrder] = useState<'recent' | 'oldest' | 'most-packages'>(
    'recent',
  );

  // Modal / Formulario Cancel Ghost Stock
  const [showGhostModal, setShowGhostModal] = useState(false);
  const [ghostVariantId, setGhostVariantId] = useState('');
  const [ghostWarehouseId, setGhostWarehouseId] = useState('');
  const [ghostQuantity, setGhostQuantity] = useState<number>(1);
  const [ghostError, setGhostError] = useState<string | null>(null);
  const [ghostSuccess, setGhostSuccess] = useState<string | null>(null);

  const parsedStatus =
    statusFilter === 'All' ? undefined : (statusFilter as FulfillmentStatus);

  // Pagination params for server-side pagination
  const params: ListFulfillmentsPagedParams = {
    status: parsedStatus,
    page: page - 1, // backend uses 0-based
    size: 20,
  };

  const {
    data: pagedResult,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useFulfillmentsPagedQuery(params);
  const fulfillments = pagedResult?.items ?? [];
  const totalItems = pagedResult?.totalItems ?? 0;
  const totalPages = pagedResult?.totalPages ?? 0;

  const { data: warehouses } = useWarehousesQuery();
  const { data: productsResult } = useProductsPagedQuery();
  const products = productsResult?.items ?? [];
  const packMutation = usePackFulfillmentMutation();
  const dispatchMutation = useDispatchFulfillmentMutation();
  const cancelGhostStockMutation = useCancelGhostStockMutation();

  const allFulfillments = fulfillments ?? [];
  const allWarehouses = warehouses ?? [];
  const sellerVariants = products.flatMap((p: Product) =>
    (p.variants ?? []).map((v) => ({
      id: v.id,
      sku: v.sku,
      productName: p.name,
    })),
  );

  const warehouseMap = new Map<string, Warehouse>(
    allWarehouses.map((w: Warehouse) => [w.id, w]),
  );

  const filteredFulfillments = useMemo(() => {
    const list = allFulfillments.filter((f: FulfillmentOrder) => {
      const matchesSearch =
        !searchTerm.trim() ||
        f.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
        f.customerOrderId.toLowerCase().includes(searchTerm.toLowerCase());

      const matchesStatus = statusFilter === 'All' || f.status === statusFilter;

      const matchesWarehouse =
        warehouseFilter === 'All' ||
        f.shipments?.some((s) => s.warehouseId === warehouseFilter);

      const hasTracking = f.shipments?.some(
        (s) => !!s.trackingNumber && s.trackingNumber.trim() !== '',
      );

      const matchesTracking =
        trackingFilter === 'All' ||
        (trackingFilter === 'with-tracking' && hasTracking) ||
        (trackingFilter === 'pending-tracking' && !hasTracking);

      return matchesSearch && matchesStatus && matchesWarehouse && matchesTracking;
    });

    return list.sort((a, b) => {
      if (sortOrder === 'oldest') {
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      }
      if (sortOrder === 'most-packages') {
        return (b.shipments?.length ?? 0) - (a.shipments?.length ?? 0);
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [
    allFulfillments,
    searchTerm,
    statusFilter,
    warehouseFilter,
    trackingFilter,
    sortOrder,
  ]);

  const activeFiltersCount =
    (searchTerm.trim() ? 1 : 0) +
    (statusFilter !== 'All' ? 1 : 0) +
    (warehouseFilter !== 'All' ? 1 : 0) +
    (trackingFilter !== 'All' ? 1 : 0) +
    (sortOrder !== 'recent' ? 1 : 0);

  const handleResetFilters = () => {
    setSearchTerm('');
    setStatusFilter('All');
    setWarehouseFilter('All');
    setTrackingFilter('All');
    setSortOrder('recent');
  };

  const selectedFulfillment =
    allFulfillments.find((f: FulfillmentOrder) => f.id === selectedFulfillmentId) ??
    filteredFulfillments[0] ??
    null;

  const currentId = selectedFulfillment?.id;

  const handlePack = async (id: string) => {
    try {
      await packMutation.mutateAsync(id);
    } catch {
      // Error manejado en query client / ui
    }
  };

  const handleDispatch = async (id: string) => {
    try {
      await dispatchMutation.mutateAsync(id);
    } catch {
      // Error manejado en query client / ui
    }
  };

  const handleCancelGhostStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFulfillment) return;

    setGhostError(null);
    setGhostSuccess(null);

    if (!ghostVariantId.trim()) {
      setGhostError('Debe especificar la variante que presenta quiebre de stock.');
      return;
    }

    if (!ghostWarehouseId.trim()) {
      setGhostError('Debe especificar la bodega física del quiebre.');
      return;
    }

    if (ghostQuantity <= 0) {
      setGhostError('La cantidad a cancelar debe ser mayor que cero.');
      return;
    }

    try {
      await cancelGhostStockMutation.mutateAsync({
        fulfillmentOrderId: selectedFulfillment.id,
        variantId: ghostVariantId.trim(),
        warehouseId: ghostWarehouseId.trim(),
        quantityToCancel: ghostQuantity,
      });

      setGhostSuccess('Quiebre de stock fantasma reportado y orden cancelada.');
      setShowGhostModal(false);
      setGhostQuantity(1);
      setGhostVariantId('');
    } catch (err) {
      setGhostError(
        err instanceof Error
          ? err.message
          : 'Ocurrió un error al reportar el quiebre por stock fantasma.',
      );
    }
  };

  if (isLoading) {
    return (
      <div className="w-full max-w-full space-y-8">
        <Skeleton className="bg-surface h-8 w-48" />
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <Skeleton className="bg-surface h-96 rounded-none lg:col-span-8" />
          <Skeleton className="bg-surface h-96 rounded-none lg:col-span-4" />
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
          <AlertTitle>Error al cargar despachos</AlertTitle>
          <AlertDescription>
            {error instanceof Error
              ? error.message
              : 'Ocurrió un error al consultar las órdenes de despacho logístico.'}
          </AlertDescription>
        </Alert>
        <Button
          onClick={() => refetch()}
          variant="outline"
          pill
          className="border-border text-foreground hover:bg-border rounded-full"
        >
          <RefreshCw className="mr-2 h-4 w-4" /> Reintentar
        </Button>
      </div>
    );
  }

  return (
    <div className="w-full max-w-full space-y-8">
      {/* ── Encabezado de Despachos ─────────────────────────────────── */}
      <div className="border-border flex flex-col justify-between gap-4 border-b pb-6 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h1 className="text-foreground font-sans text-2xl font-bold tracking-tight sm:text-3xl">
              Cola de Despachos Propios
            </h1>
            <Badge
              variant="outline"
              className="border-border text-brand font-mono text-xs"
            >
              {allFulfillments.length} Envíos
            </Badge>
          </div>
          <p className="text-foreground-muted text-sm">
            Gestión de empaque y entrega a transporte logístico. Entrega final reservada
            al operador.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => refetch()}
          disabled={isFetching}
          className="border-border text-foreground-muted hover:text-foreground"
        >
          <RefreshCw
            className={`mr-2 h-4 w-4 ${isFetching ? 'motion-safe:animate-spin' : ''}`}
          />
          Refrescar
        </Button>
      </div>

      {ghostSuccess && (
        <Alert className="border-brand/40 bg-brand/10 text-brand">
          <CheckCircle2 className="text-brand h-4 w-4" />
          <AlertDescription className="text-xs">{ghostSuccess}</AlertDescription>
        </Alert>
      )}

      {/* ── Composición Asimétrica Split-Frame (65% / 35%) ────────────── */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* Lado Izquierdo (65%): Lista de Despachos ───────────────────── */}
        <section className="space-y-6 lg:col-span-8">
          {/* Filtros */}
          <div className="flex flex-col gap-4 sm:flex-row">
            <div className="relative flex-1">
              <Search className="text-foreground-muted absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2" />
              <Input
                type="text"
                placeholder="Buscar por ID de despacho o pedido..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="bg-surface border-border text-foreground placeholder:text-foreground-muted focus:border-brand pl-10"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'All' | FulfillmentStatus)
              }
              aria-label="Filtrar por estado de despacho"
              className="bg-surface border-border text-foreground focus-visible:border-brand focus-visible:ring-brand/25 rounded-lg border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:outline-none"
            >
              <option value="All">Todos los estados</option>
              {Object.values(FulfillmentStatus).map((status) => (
                <option key={status} value={status}>
                  {NOMBRES_DE_ESTADO_DE_DESPACHO[status]}
                </option>
              ))}
            </select>
          </div>

          {/* Filtros Secundarios: Bodega, Tracking y Ordenamiento */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="text-foreground-muted flex items-center gap-2 text-xs font-medium">
              <Filter className="text-brand h-3.5 w-3.5" />
              <span>Filtros avanzados:</span>
            </div>

            {/* Filtro por Bodega de Origen */}
            <select
              value={warehouseFilter}
              onChange={(e) => setWarehouseFilter(e.target.value)}
              aria-label="Filtrar por bodega de origen"
              className="bg-surface border-border text-foreground focus-visible:border-brand focus-visible:ring-brand/25 rounded-lg border px-2.5 py-1.5 text-xs focus-visible:ring-2 focus-visible:outline-none"
            >
              <option value="All">Todas las bodegas</option>
              {allWarehouses.map((w: Warehouse) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({w.type})
                </option>
              ))}
            </select>

            {/* Filtro por Estado de Guía / Tracking */}
            <select
              value={trackingFilter}
              onChange={(e) =>
                setTrackingFilter(
                  e.target.value as 'All' | 'with-tracking' | 'pending-tracking',
                )
              }
              aria-label="Filtrar por estado de guía"
              className="bg-surface border-border text-foreground focus-visible:border-brand focus-visible:ring-brand/25 rounded-lg border px-2.5 py-1.5 text-xs focus-visible:ring-2 focus-visible:outline-none"
            >
              <option value="All">Todas las guías</option>
              <option value="with-tracking">Con guía generada</option>
              <option value="pending-tracking">Pendiente de guía</option>
            </select>

            {/* Ordenamiento */}
            <select
              value={sortOrder}
              onChange={(e) =>
                setSortOrder(e.target.value as 'recent' | 'oldest' | 'most-packages')
              }
              aria-label="Ordenar despachos"
              className="bg-surface border-border text-foreground focus-visible:border-brand focus-visible:ring-brand/25 rounded-lg border px-2.5 py-1.5 text-xs focus-visible:ring-2 focus-visible:outline-none"
            >
              <option value="recent">Más recientes primero</option>
              <option value="oldest">Más antiguos primero</option>
              <option value="most-packages">Mayor cant. de paquetes</option>
            </select>

            {/* Botón de Limpiar Filtros */}
            {activeFiltersCount > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={handleResetFilters}
                className="text-brand hover:text-brand-hover hover:bg-brand/10 h-8 gap-1.5 px-2 text-xs"
              >
                <RotateCcw className="h-3 w-3" />
                Limpiar filtros ({activeFiltersCount})
              </Button>
            )}
          </div>

          {filteredFulfillments.length === 0 ? (
            <StateView
              state="empty"
              title="No hay despachos en cola"
              description={
                searchTerm || statusFilter !== 'All'
                  ? 'No hay despachos que coincidan con los filtros aplicados.'
                  : 'No tienes órdenes de despacho activas en este momento.'
              }
            />
          ) : (
            <div className="space-y-3">
              {filteredFulfillments.map((f: FulfillmentOrder) => {
                const isSelected = f.id === currentId;

                return (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedFulfillmentId(f.id)}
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
                            Despacho #{f.id.substring(0, 8)}
                          </span>
                          <StatusBadge tone={TONOS_DE_ESTADO_DE_DESPACHO[f.status]}>
                            {NOMBRES_DE_ESTADO_DE_DESPACHO[f.status]}
                          </StatusBadge>
                        </div>
                        <div className="text-foreground-muted font-mono text-xs">
                          Pedido: #{f.customerOrderId.substring(0, 8)} • Creado:{' '}
                          {new Date(f.createdAt).toLocaleDateString()}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-3 sm:justify-end">
                        <div className="text-foreground-muted text-right text-xs">
                          {f.shipments?.length ?? 0} paquetes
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

        {/* Lado Derecho (35%): Estación de Operación Logística ───────── */}
        <aside className="space-y-6 lg:col-span-4">
          {selectedFulfillment ? (
            <div className="border-border bg-surface space-y-6 rounded-none border p-6 shadow-2xs">
              <div className="border-border space-y-1 border-b pb-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-foreground font-sans text-base font-bold">
                    Operación de Despacho
                  </h2>
                  <StatusBadge
                    tone={TONOS_DE_ESTADO_DE_DESPACHO[selectedFulfillment.status]}
                  >
                    {NOMBRES_DE_ESTADO_DE_DESPACHO[selectedFulfillment.status]}
                  </StatusBadge>
                </div>
                <p className="text-brand truncate font-mono text-xs">
                  ID: {selectedFulfillment.id}
                </p>
                <p className="text-foreground-muted text-xs">
                  Pedido Asociado: {selectedFulfillment.customerOrderId}
                </p>
              </div>

              {/* Guías y Paquetes de Envío */}
              <div className="space-y-3">
                <h3 className="text-foreground-muted text-xs font-semibold tracking-wider uppercase">
                  Guías de Transporte
                </h3>
                {!selectedFulfillment.shipments ||
                selectedFulfillment.shipments.length === 0 ? (
                  <p className="text-foreground-muted text-xs italic">
                    Sin guías de transporte asociadas aún.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedFulfillment.shipments.map((s: Shipment) => {
                      const warehouse = warehouseMap.get(s.warehouseId);

                      return (
                        <div
                          key={s.id}
                          className="border-border bg-surface-muted/30 space-y-1 rounded-none border p-3 text-xs"
                        >
                          <div className="text-foreground font-mono font-semibold">
                            Guía: {s.trackingNumber}
                          </div>
                          <div className="text-foreground-muted flex items-center gap-1 text-xs">
                            <WarehouseIcon className="h-3 w-3" />
                            {warehouse?.location ?? s.warehouseId}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Acciones Operativas según Estado */}
              <div className="space-y-3 pt-2">
                <h3 className="text-foreground-muted text-xs font-semibold tracking-wider uppercase">
                  Transición de Estado
                </h3>

                {selectedFulfillment.status === FulfillmentStatus.PendingPack && (
                  <Button
                    onClick={() => handlePack(selectedFulfillment.id)}
                    disabled={packMutation.isPending}
                    pill
                    className="bg-brand text-primary-foreground hover:bg-brand/90 w-full rounded-full font-semibold shadow-xs"
                  >
                    {packMutation.isPending ? (
                      <RefreshCw className="mr-2 h-4 w-4 motion-safe:animate-spin" />
                    ) : (
                      <PackageCheck className="mr-2 h-4 w-4" />
                    )}
                    Registrar Empaque (Packed)
                  </Button>
                )}

                {selectedFulfillment.status === FulfillmentStatus.Packed && (
                  <Button
                    onClick={() => handleDispatch(selectedFulfillment.id)}
                    disabled={dispatchMutation.isPending}
                    pill
                    className="bg-brand text-primary-foreground hover:bg-brand/90 w-full rounded-full font-semibold shadow-xs"
                  >
                    {dispatchMutation.isPending ? (
                      <RefreshCw className="mr-2 h-4 w-4 motion-safe:animate-spin" />
                    ) : (
                      <Send className="mr-2 h-4 w-4" />
                    )}
                    Despachar Paquete (Dispatched)
                  </Button>
                )}

                {selectedFulfillment.status === FulfillmentStatus.Dispatched && (
                  <div className="border-border bg-surface-muted/30 space-y-2 rounded-none border p-4 text-center">
                    <Truck className="text-brand mx-auto h-6 w-6 animate-pulse" />
                    <p className="text-foreground text-xs font-medium">
                      En Tránsito hacia el Comprador
                    </p>
                    <p className="text-foreground-muted text-xs">
                      La certificación de entrega final (Delivered) corresponde
                      exclusivamente al Operador Logístico (AuthorizationPolicies).
                    </p>
                  </div>
                )}

                {selectedFulfillment.status === FulfillmentStatus.Delivered && (
                  <div className="border-brand/30 bg-brand/10 space-y-1 rounded-none border p-4 text-center">
                    <CheckCircle2 className="text-brand mx-auto h-6 w-6" />
                    <p className="text-brand text-xs font-semibold">
                      Entrega Certificada
                    </p>
                    <p className="text-foreground-muted text-xs">
                      El comprador ha recibido satisfactoriamente este envío.
                    </p>
                  </div>
                )}

                {selectedFulfillment.status === FulfillmentStatus.Cancelled && (
                  <div className="border-destructive/30 bg-destructive/10 space-y-1 rounded-none border p-4">
                    <div className="text-destructive flex items-center gap-1.5 text-xs font-semibold">
                      <Ban className="h-4 w-4" /> Despacho Cancelado
                    </div>
                    {selectedFulfillment.cancellationReason && (
                      <p className="text-foreground-muted text-xs">
                        Motivo: {selectedFulfillment.cancellationReason}
                      </p>
                    )}
                  </div>
                )}

                {/* Reportar Quiebre de Stock Fantasma (AD) */}
                {selectedFulfillment.status !== FulfillmentStatus.Delivered &&
                  selectedFulfillment.status !== FulfillmentStatus.Cancelled && (
                    <Button
                      variant="outline"
                      pill
                      onClick={() => setShowGhostModal(true)}
                      className="border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive w-full rounded-full text-xs"
                    >
                      <AlertTriangle className="mr-1.5 h-3.5 w-3.5" />
                      Reportar Quiebre de Stock Fantasma
                    </Button>
                  )}
              </div>

              {/* Formulario / Modal para CancelGhostStock */}
              {showGhostModal && (
                <div className="border-destructive/30 bg-destructive/10 space-y-3 rounded-none border p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-destructive text-xs font-bold tracking-wider uppercase">
                      Reporte de Stock Fantasma
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowGhostModal(false)}
                      className="text-foreground-muted hover:text-foreground cursor-pointer text-xs"
                    >
                      ✕
                    </button>
                  </div>
                  <p className="text-foreground-muted text-xs leading-relaxed">
                    Advierte que no existen unidades físicas disponibles en la bodega.
                    Esto cancelará el despacho y devolverá el saldo al comprador
                    (ADR-0014/ADR-0022).
                  </p>

                  {ghostError && (
                    <p className="text-destructive text-xs font-medium">{ghostError}</p>
                  )}

                  <form
                    onSubmit={handleCancelGhostStock}
                    noValidate
                    className="space-y-3"
                  >
                    <div className="space-y-1.5">
                      <label
                        htmlFor="ghost-variant-id"
                        className="text-foreground-muted block text-xs"
                      >
                        ID de Variante
                      </label>
                      {sellerVariants.length > 0 && (
                        <select
                          value={ghostVariantId}
                          onChange={(e) => setGhostVariantId(e.target.value)}
                          aria-label="Seleccionar variante de producto"
                          className="bg-surface border-destructive/30 text-foreground focus-visible:border-destructive focus-visible:ring-destructive/25 w-full rounded-lg border px-2.5 py-1.5 text-xs focus-visible:ring-2 focus-visible:outline-none"
                        >
                          <option value="">
                            -- Seleccionar del catálogo o ingresar UUID --
                          </option>
                          {sellerVariants.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.sku} — {v.productName}
                            </option>
                          ))}
                        </select>
                      )}
                      <Input
                        id="ghost-variant-id"
                        type="text"
                        placeholder="UUID de la variante"
                        value={ghostVariantId}
                        onChange={(e) => setGhostVariantId(e.target.value)}
                        className="bg-surface border-destructive/30 text-foreground focus:border-destructive rounded-none font-mono text-xs"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="ghost-warehouse-id"
                        className="text-foreground-muted mb-1 block text-xs"
                      >
                        Bodega del Quiebre
                      </label>
                      <select
                        id="ghost-warehouse-id"
                        value={ghostWarehouseId}
                        onChange={(e) => setGhostWarehouseId(e.target.value)}
                        aria-label="Seleccionar bodega física del quiebre"
                        className="bg-surface border-destructive/30 text-foreground focus-visible:border-destructive focus-visible:ring-destructive/25 w-full rounded-lg border px-2.5 py-2 text-xs focus-visible:ring-2 focus-visible:outline-none"
                      >
                        <option value="">-- Seleccionar Bodega --</option>
                        {allWarehouses.map((w: Warehouse) => (
                          <option key={w.id} value={w.id}>
                            {w.location}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="ghost-quantity"
                        className="text-foreground-muted mb-1 block text-xs"
                      >
                        Cantidad Faltante
                      </label>
                      <Input
                        id="ghost-quantity"
                        type="number"
                        min={1}
                        value={ghostQuantity}
                        onChange={(e) =>
                          setGhostQuantity(Number.parseInt(e.target.value, 10) || 0)
                        }
                        className="bg-surface border-destructive/30 text-foreground focus:border-destructive rounded-none font-mono text-xs"
                      />
                    </div>

                    <div className="flex gap-2 pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        pill
                        onClick={() => setShowGhostModal(false)}
                        className="border-border text-foreground-muted flex-1 rounded-full text-xs"
                      >
                        Cancelar
                      </Button>
                      <Button
                        type="submit"
                        disabled={cancelGhostStockMutation.isPending}
                        size="sm"
                        pill
                        className="bg-destructive hover:bg-destructive text-foreground flex-1 rounded-full text-xs font-semibold"
                      >
                        {cancelGhostStockMutation.isPending
                          ? 'Confirmando...'
                          : 'Confirmar Quiebre'}
                      </Button>
                    </div>
                  </form>
                </div>
              )}
            </div>
          ) : (
            <div className="border-border bg-surface text-foreground-muted rounded-none border p-8 text-center text-sm shadow-2xs">
              Selecciona un despacho para operar o verificar su estado.
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
