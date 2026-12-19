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
  Check,
  CheckCircle2,
  ChevronRight,
  Filter,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  type ListReturnsPagedParams,
  NOMBRES_DE_ESTADO_DE_DEVOLUCION,
  type Product,
  type ProductVariant,
  type ReturnRequest,
  ReturnStatus,
  TONOS_DE_ESTADO_DE_DEVOLUCION,
  useApproveReturnMutation,
  useProductsPagedQuery,
  useRejectReturnMutation,
  useReturnsPagedQuery,
  useWarehousesQuery,
  type Warehouse,
} from '../../core';

/**
 * Resolución Comercial de Devoluciones del Vendedor (SellerReturnsPage - Frontend-Role-Modules sección 2.3).
 * Split-Frame Asimétrico (65% Bandeja de Devoluciones / 35% Estación de Decisión Comercial).
 *
 * Cumplimiento de AD * Exhibe el veredicto de inspección física (isGoodCondition) emitido por el operador logístico
 * y permite al vendedor aprobar comercialmente (reingresando a usedQuantity) o rechazar la solicitud.
 * Paginación server-side: el backend filtra, pagina y ordena; el frontend solo renderiza.
 */
export function SellerReturnsPage() {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | ReturnStatus>('All');
  const [selectedReturnId, setSelectedReturnId] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [inspectionFilter, setInspectionFilter] = useState<'All' | 'good' | 'damaged'>(
    'All',
  );
  const [warehouseFilter, setWarehouseFilter] = useState<'All' | string>('All');
  const [sortOrder, setSortOrder] = useState<'recent' | 'oldest' | 'highest-qty'>(
    'recent',
  );

  const parsedStatus =
    statusFilter === 'All' ? undefined : (statusFilter as ReturnStatus);

  // Pagination params for server-side pagination
  const params: ListReturnsPagedParams = {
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
  } = useReturnsPagedQuery(params);
  const returns = pagedResult?.items ?? [];
  const totalItems = pagedResult?.totalItems ?? 0;
  const totalPages = pagedResult?.totalPages ?? 0;

  const { data: warehouses } = useWarehousesQuery();
  const { data: productsResult } = useProductsPagedQuery();
  const products = productsResult?.items ?? [];
  const approveMutation = useApproveReturnMutation();
  const rejectMutation = useRejectReturnMutation();

  const allReturns = returns ?? [];
  const allWarehouses = warehouses ?? [];
  const allProducts = products;

  const warehouseMap = new Map<string, Warehouse>(
    allWarehouses.map((w: Warehouse) => [w.id, w]),
  );
  const variantMap = new Map<string, { sku: string; name: string }>();

  allProducts.forEach((p: Product) => {
    (p.variants ?? []).forEach((v: ProductVariant) => {
      variantMap.set(v.id, { sku: v.sku, name: p.name });
    });
  });

  const filteredReturns = useMemo(() => {
    const list = allReturns.filter((r: ReturnRequest) => {
      const matchesSearch =
        !searchTerm.trim() ||
        r.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
        r.customerOrderId.toLowerCase().includes(searchTerm.toLowerCase()) ||
        r.variantId.toLowerCase().includes(searchTerm.toLowerCase());

      const matchesStatus = statusFilter === 'All' || r.status === statusFilter;

      const matchesInspection =
        inspectionFilter === 'All' ||
        (inspectionFilter === 'good' && r.isGoodCondition === true) ||
        (inspectionFilter === 'damaged' && r.isGoodCondition === false);

      const matchesWarehouse =
        warehouseFilter === 'All' || r.warehouseId === warehouseFilter;

      return matchesSearch && matchesStatus && matchesInspection && matchesWarehouse;
    });

    return list.sort((a, b) => {
      if (sortOrder === 'oldest') {
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      }
      if (sortOrder === 'highest-qty') {
        return (b.quantity ?? 0) - (a.quantity ?? 0);
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [
    allReturns,
    searchTerm,
    statusFilter,
    inspectionFilter,
    warehouseFilter,
    sortOrder,
  ]);

  const activeFiltersCount =
    (searchTerm.trim() ? 1 : 0) +
    (statusFilter !== 'All' ? 1 : 0) +
    (inspectionFilter !== 'All' ? 1 : 0) +
    (warehouseFilter !== 'All' ? 1 : 0) +
    (sortOrder !== 'recent' ? 1 : 0);

  const handleResetFilters = () => {
    setSearchTerm('');
    setStatusFilter('All');
    setInspectionFilter('All');
    setWarehouseFilter('All');
    setSortOrder('recent');
    setPage(1);
  };

  const selectedReturn =
    allReturns.find((r: ReturnRequest) => r.id === selectedReturnId) ??
    filteredReturns[0] ??
    null;

  const currentId = selectedReturn?.id;

  const handleApprove = async (id: string) => {
    setActionSuccess(null);
    try {
      await approveMutation.mutateAsync(id);
      setActionSuccess(
        'Devolución aprobada exitosamente. Las unidades reingresan a stock usado (ADR-0006).',
      );
    } catch {
      // Error manejado en query client
    }
  };

  const handleReject = async (id: string) => {
    setActionSuccess(null);
    try {
      await rejectMutation.mutateAsync(id);
      setActionSuccess('Solicitud de devolución rechazada comercialmente.');
    } catch {
      // Error manejado en query client
    }
  };

  if (isLoading) {
    return (
      <div
        className="w-full max-w-full space-y-8"
        role="status"
        aria-busy="true"
        aria-label="Cargando devoluciones..."
      >
        <Skeleton className="bg-surface h-8 w-48 rounded-none" />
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
          <AlertTitle>Error al cargar devoluciones</AlertTitle>
          <AlertDescription>
            {error instanceof Error
              ? error.message
              : 'Ocurrió un error al consultar las solicitudes de devolución.'}
          </AlertDescription>
        </Alert>
        <Button
          pill
          onClick={() => refetch()}
          variant="outline"
          className="border-border text-foreground hover:bg-border rounded-full"
        >
          <RefreshCw className="mr-2 h-4 w-4" /> Reintentar
        </Button>
      </div>
    );
  }

  return (
    <div className="w-full max-w-full space-y-8">
      {/* ── Encabezado de Devoluciones ───────────────────────────────── */}
      <div className="border-border flex flex-col justify-between gap-4 border-b pb-6 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h1 className="text-foreground font-sans text-2xl font-bold tracking-tight sm:text-3xl">
              Resolución de Devoluciones
            </h1>
            <Badge
              variant="outline"
              className="border-border text-brand font-mono text-xs"
            >
              {allReturns.length} Solicitudes
            </Badge>
          </div>
          <p className="text-foreground-muted text-sm">
            Aprobación o rechazo comercial de solicitudes tras la inspección física en
            bodega (ADR-0006).
          </p>
        </div>

        <Button
          pill
          variant="outline"
          size="sm"
          onClick={() => refetch()}
          disabled={isFetching}
          className="border-border text-foreground-muted hover:text-foreground rounded-full"
        >
          <RefreshCw
            className={`mr-2 h-4 w-4 ${isFetching ? 'motion-safe:animate-spin' : ''}`}
          />
          Refrescar
        </Button>
      </div>

      {actionSuccess && (
        <Alert className="border-brand/40 bg-brand/10 text-brand rounded-none">
          <CheckCircle2 className="text-brand h-4 w-4" />
          <AlertDescription className="text-xs">{actionSuccess}</AlertDescription>
        </Alert>
      )}

      {/* ── Composición Asimétrica Split-Frame (65% / 35%) ────────────── */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* Lado Izquierdo (65%): Bandeja de Devoluciones ───────────────── */}
        <section className="space-y-6 lg:col-span-8">
          {/* Filtros */}
          <div className="flex flex-col gap-4 sm:flex-row">
            <div className="relative flex-1">
              <Search className="text-foreground-muted absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2" />
              <Input
                type="text"
                placeholder="Buscar por ID, pedido o variante..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="bg-surface border-border text-foreground placeholder:text-foreground-muted focus:border-brand rounded-full pl-10"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'All' | ReturnStatus)}
              aria-label="Filtrar por estado de devolución"
              className="bg-surface border-border text-foreground focus-visible:border-brand focus-visible:ring-brand/25 rounded-full border px-4 py-2 text-sm focus-visible:ring-2 focus-visible:outline-none"
            >
              <option value="All">Todos los estados</option>
              {Object.values(ReturnStatus).map((status) => (
                <option key={status} value={status}>
                  {NOMBRES_DE_ESTADO_DE_DEVOLUCION[status]}
                </option>
              ))}
            </select>
          </div>

          {/* Filtros Secundarios: Inspección Física, Bodega y Ordenamiento */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="text-foreground-muted flex items-center gap-2 text-xs font-medium">
              <Filter className="text-brand h-3.5 w-3.5" />
              <span>Filtros avanzados:</span>
            </div>

            {/* Filtro por Dictamen de Inspección Física (ADR-0020) */}
            <select
              value={inspectionFilter}
              onChange={(e) =>
                setInspectionFilter(e.target.value as 'All' | 'good' | 'damaged')
              }
              aria-label="Filtrar por dictamen de inspección"
              className="bg-surface border-border text-foreground focus-visible:border-brand focus-visible:ring-brand/25 rounded-full border px-3 py-1.5 text-xs focus-visible:ring-2 focus-visible:outline-none"
            >
              <option value="All">Todas las inspecciones</option>
              <option value="good">Buen estado (Apto)</option>
              <option value="damaged">Averiado / No apto</option>
            </select>

            {/* Filtro por Bodega de Recepción */}
            <select
              value={warehouseFilter}
              onChange={(e) => setWarehouseFilter(e.target.value)}
              aria-label="Filtrar por bodega de recepción"
              className="bg-surface border-border text-foreground focus-visible:border-brand focus-visible:ring-brand/25 rounded-full border px-3 py-1.5 text-xs focus-visible:ring-2 focus-visible:outline-none"
            >
              <option value="All">Todas las bodegas de recepción</option>
              {allWarehouses.map((w: Warehouse) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({w.type})
                </option>
              ))}
            </select>

            {/* Ordenamiento */}
            <select
              value={sortOrder}
              onChange={(e) =>
                setSortOrder(e.target.value as 'recent' | 'oldest' | 'highest-qty')
              }
              aria-label="Ordenar devoluciones"
              className="bg-surface border-border text-foreground focus-visible:border-brand focus-visible:ring-brand/25 rounded-full border px-3 py-1.5 text-xs focus-visible:ring-2 focus-visible:outline-none"
            >
              <option value="recent">Más recientes primero</option>
              <option value="oldest">Más antiguos primero</option>
              <option value="highest-qty">Mayor cantidad devuelta</option>
            </select>

            {/* Botón de Limpiar Filtros */}
            {activeFiltersCount > 0 && (
              <Button
                pill
                variant="ghost"
                size="sm"
                onClick={handleResetFilters}
                className="text-brand hover:text-brand-hover hover:bg-brand/10 h-8 gap-1.5 rounded-full px-3 text-xs"
              >
                <RotateCcw className="h-3 w-3" />
                Limpiar filtros ({activeFiltersCount})
              </Button>
            )}
          </div>

          {filteredReturns.length === 0 ? (
            <StateView
              state="empty"
              title={
                activeFiltersCount > 0
                  ? 'No hay devoluciones registradas'
                  : 'No tienes devoluciones pendientes todavía'
              }
              description={
                activeFiltersCount > 0
                  ? 'No hay solicitudes de devolución que coincidan con los filtros aplicados.'
                  : 'Ningún comprador ha solicitado devolución para tus productos.'
              }
            />
          ) : (
            <div className="space-y-3">
              {filteredReturns.map((r: ReturnRequest) => {
                const isSelected = r.id === currentId;
                const variantInfo = variantMap.get(r.variantId);
                const warehouse = warehouseMap.get(r.warehouseId);

                return (
                  <button
                    key={r.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedReturnId(r.id)}
                    className={`focus-visible:ring-brand block w-full cursor-pointer rounded-none border p-5 text-left transition-all focus-visible:ring-2 focus-visible:outline-none ${
                      isSelected
                        ? 'border-brand bg-surface-muted shadow-brand/5 shadow-sm'
                        : 'border-border bg-surface hover:border-border/80 hover:bg-surface-muted/40'
                    }`}
                  >
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2">
                          <span className="text-foreground font-mono text-sm font-bold">
                            Devolución #{r.id.substring(0, 8)}
                          </span>
                          <StatusBadge tone={TONOS_DE_ESTADO_DE_DEVOLUCION[r.status]}>
                            {NOMBRES_DE_ESTADO_DE_DEVOLUCION[r.status]}
                          </StatusBadge>
                        </div>
                        <div className="text-foreground-muted text-xs">
                          {variantInfo?.name ?? 'Producto devuelto'} • {r.quantity}{' '}
                          unidades
                        </div>
                        <div className="text-foreground-muted font-mono text-xs">
                          Pedido: #{r.customerOrderId.substring(0, 8)} • Bodega:{' '}
                          {warehouse?.location ?? r.warehouseId}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-3 sm:justify-end">
                        <div className="text-right">
                          <span
                            className={`rounded-full px-2 py-1 text-xs font-medium ${
                              r.isGoodCondition
                                ? 'bg-brand/10 text-brand border-brand/30 border'
                                : 'bg-destructive/10 text-destructive border-destructive/30 border'
                            }`}
                          >
                            {r.isGoodCondition ? 'Buen Estado' : 'Dañado / No Apto'}
                          </span>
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

        {/* Lado Derecho (35%): Ficha de Dictamen y Decisión Comercial ──── */}
        <aside className="space-y-6 lg:col-span-4">
          {selectedReturn ? (
            <div className="border-border bg-surface space-y-6 rounded-none border p-6">
              <div className="border-border space-y-1 border-b pb-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-foreground font-sans text-base font-bold">
                    Expediente de Devolución
                  </h2>
                  <StatusBadge
                    tone={TONOS_DE_ESTADO_DE_DEVOLUCION[selectedReturn.status]}
                  >
                    {NOMBRES_DE_ESTADO_DE_DEVOLUCION[selectedReturn.status]}
                  </StatusBadge>
                </div>
                <p className="text-brand truncate font-mono text-xs">
                  ID: {selectedReturn.id}
                </p>
                <p className="text-foreground-muted text-xs">
                  Pedido: {selectedReturn.customerOrderId}
                </p>
              </div>

              {/* Dictamen de Inspección Física (AD) */}
              <div className="space-y-3">
                <h3 className="text-foreground-muted text-xs font-semibold tracking-wider uppercase">
                  Inspección Física en Bodega
                </h3>

                <div
                  className={`space-y-2 rounded-none border p-4 ${
                    selectedReturn.isGoodCondition
                      ? 'border-brand/40 bg-brand/5'
                      : 'border-destructive/30 bg-destructive/10'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {selectedReturn.isGoodCondition ? (
                      <ShieldCheck className="text-brand h-5 w-5" />
                    ) : (
                      <ShieldAlert className="text-destructive h-5 w-5" />
                    )}
                    <span className="text-foreground text-xs font-bold">
                      {selectedReturn.isGoodCondition
                        ? 'Dictamen Favorable'
                        : 'Dictamen Desfavorable'}
                    </span>
                  </div>
                  <p className="text-foreground-muted text-xs leading-relaxed">
                    {selectedReturn.isGoodCondition
                      ? 'El operador logístico verificó que el producto devuelto se encuentra íntegro y sin daños.'
                      : 'El operador logístico constató que el producto presenta anomalías, rotura o empaque violentado.'}
                  </p>
                </div>
              </div>

              {/* Detalles de la Variante y Cantidad */}
              <div className="border-border bg-surface-muted/60 space-y-2 rounded-none border p-4 text-xs">
                <div className="flex justify-between">
                  <span className="text-foreground-muted">Variante:</span>
                  <span className="text-foreground max-w-[160px] truncate font-mono">
                    {selectedReturn.variantId}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-foreground-muted">Cantidad Solicitada:</span>
                  <span className="text-foreground font-mono font-semibold">
                    {selectedReturn.quantity} unidades
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-foreground-muted">Bodega Receptora:</span>
                  <span className="text-foreground">
                    {warehouseMap.get(selectedReturn.warehouseId)?.location ??
                      selectedReturn.warehouseId}
                  </span>
                </div>
              </div>

              {/* Botones de Decisión Comercial (Exclusivos del Vendedor) */}
              {selectedReturn.status === ReturnStatus.Requested && (
                <div className="space-y-3 pt-2">
                  <h3 className="text-foreground-muted text-xs font-semibold tracking-wider uppercase">
                    Resolución Comercial
                  </h3>

                  <Button
                    pill
                    onClick={() => handleApprove(selectedReturn.id)}
                    disabled={approveMutation.isPending}
                    className="bg-brand text-primary-foreground hover:bg-brand/90 w-full rounded-full font-semibold"
                  >
                    {approveMutation.isPending ? (
                      <RefreshCw className="mr-2 h-4 w-4 motion-safe:animate-spin" />
                    ) : (
                      <Check className="mr-2 h-4 w-4" />
                    )}
                    Aprobar Devolución
                  </Button>

                  <Button
                    pill
                    variant="outline"
                    onClick={() => handleReject(selectedReturn.id)}
                    disabled={rejectMutation.isPending}
                    className="border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive w-full rounded-full"
                  >
                    {rejectMutation.isPending ? (
                      <RefreshCw className="mr-2 h-4 w-4 motion-safe:animate-spin" />
                    ) : (
                      <X className="mr-2 h-4 w-4" />
                    )}
                    Rechazar Devolución
                  </Button>
                </div>
              )}

              {selectedReturn.status === ReturnStatus.Approved && (
                <div className="border-brand/30 bg-brand/10 space-y-1 rounded-none border p-4 text-center">
                  <CheckCircle2 className="text-brand mx-auto h-6 w-6" />
                  <p className="text-brand text-xs font-semibold">Devolución Aprobada</p>
                  <p className="text-foreground-muted text-xs">
                    Pendiente de liquidación y desembolso de reembolso por el
                    Administrador.
                  </p>
                </div>
              )}

              {selectedReturn.status === ReturnStatus.Rejected && (
                <div className="border-destructive/30 bg-destructive/10 space-y-1 rounded-none border p-4 text-center">
                  <XCircle className="text-destructive mx-auto h-6 w-6" />
                  <p className="text-destructive text-xs font-semibold">
                    Devolución Rechazada
                  </p>
                  <p className="text-foreground-muted text-xs">
                    La solicitud fue denegada comercialmente por el vendedor.
                  </p>
                </div>
              )}

              {selectedReturn.status === ReturnStatus.Refunded && (
                <div className="border-brand/30 bg-brand/10 space-y-1 rounded-none border p-4 text-center">
                  <CheckCircle2 className="text-brand mx-auto h-6 w-6" />
                  <p className="text-brand text-xs font-semibold">
                    Reembolsada al Comprador
                  </p>
                  <p className="text-foreground-muted text-xs">
                    El Administrador ya acreditó el reembolso financiero al comprador.
                  </p>
                </div>
              )}

              {/* Nota AD*/}
              <div className="border-border bg-surface-muted/30 rounded-none border p-3.5">
                <p className="text-foreground-muted text-xs leading-relaxed">
                  <strong>ADR-0006:</strong> Al aprobar una devolución sobre producto
                  físico en buen estado, el backend reingresa automáticamente las
                  existencias a la categoría de <em>Stock Usado</em> (usedQuantity).
                </p>
              </div>
            </div>
          ) : (
            <div className="border-border bg-surface text-foreground-muted rounded-none border p-8 text-center text-sm">
              Selecciona una solicitud para dictaminar su aprobación o rechazo.
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
