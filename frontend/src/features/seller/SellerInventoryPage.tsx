import { useSearch } from '@tanstack/react-router';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Input,
  Label,
  Pagination,
  Skeleton,
  StateView,
  StatusBadge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  useDebounce,
} from '@zentric/ui';
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  PlusCircle,
  RefreshCw,
  Search,
  Trash2,
  Warehouse as WarehouseIcon,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { alertAdapter } from '../../app/providers/alertAdapter';
import type {
  Inventory,
  ListInventoriesPagedParams,
  Product,
  ProductVariant,
  Warehouse,
} from '../../core';
import {
  getDefaultSession,
  mensajeDeError,
  useAddStockMutation,
  useDeleteInventoryMutation,
  useInventoriesPagedQuery,
  useProductsPagedQuery,
  useWarehousesQuery,
} from '../../core';

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 300;

/**
 * Gestión de Inventario del Vendedor (SellerInventoryPage - Frontend-Role-Modules sección 2.3).
 * Split-Frame Asimétrico (65% Tabla de Posiciones / 35% Carga de Stock).
 * Muestra existencias divididas en available, reserved, used y damaged en Geist Mono tabular-nums.
 * Paginación server-side: el backend filtra, pagina y ordena; el frontend solo renderiza.
 */
type StockLevelFilter =
  | 'All'
  | 'available'
  | 'low-stock'
  | 'out-of-stock'
  | 'reserved'
  | 'damaged';

export function SellerInventoryPage() {
  const search = useSearch({ strict: false }) as { variantId?: string };

  const [searchInput, setSearchInput] = useState('');
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>('All');
  const [stockLevelFilter, setStockLevelFilter] = useState<StockLevelFilter>('All');
  const [page, setPage] = useState(1);

  // Formulario AddStock: desacoplado del URL fallback para permitir limpiar sin atrapar
  const [targetVariantId, setTargetVariantId] = useState(search.variantId ?? '');
  const [targetWarehouseId, setTargetWarehouseId] = useState('');
  const [stockQuantity, setStockQuantity] = useState<string>('1');
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // Notificaciones contextuales para la tabla y acciones destructivas
  const [tableError, setTableError] = useState<string | null>(null);
  const [tableSuccess, setTableSuccess] = useState<string | null>(null);

  // Sincronizar cuando search.variantId cambie externamente sin efecto en cascada (React adjust state during render)
  const [prevSearchVariantId, setPrevSearchVariantId] = useState(search.variantId);
  if (search.variantId !== prevSearchVariantId) {
    setPrevSearchVariantId(search.variantId);
    if (search.variantId) {
      setTargetVariantId(search.variantId);
    }
  }

  const debouncedSearch = useDebounce(searchInput.trim(), SEARCH_DEBOUNCE_MS);

  // El servidor filtra, pagina y ordena: nada de re-filtrar la página recibida.
  const params: ListInventoriesPagedParams = {
    page,
    size: PAGE_SIZE,
    warehouseId: selectedWarehouseId === 'All' ? undefined : selectedWarehouseId,
    search: debouncedSearch || undefined,
  };

  const {
    data: pagedResult,
    isLoading: isLoadingInventories,
    isError: isErrorInventories,
    error: errorInventories,
    refetch: refetchInventories,
    isFetching: isFetchingInventories,
  } = useInventoriesPagedQuery(params);
  const inventories = pagedResult?.items ?? [];
  const totalItems = pagedResult?.totalItems ?? 0;
  const totalPages = pagedResult?.totalPages ?? 0;

  const { data: warehouses, isLoading: isLoadingWarehouses } = useWarehousesQuery();
  const vendorId = getDefaultSession()?.getUserId() ?? undefined;
  const { data: productsResult } = useProductsPagedQuery({
    vendorId: vendorId || undefined,
    size: 100,
  });
  const products = useMemo(() => productsResult?.items ?? [], [productsResult?.items]);

  const addStockMutation = useAddStockMutation();
  const deleteInventoryMutation = useDeleteInventoryMutation();

  const allWarehouses = useMemo(() => warehouses ?? [], [warehouses]);
  const hasFilters =
    debouncedSearch !== '' || selectedWarehouseId !== 'All' || stockLevelFilter !== 'All';

  const handleResetFilters = () => {
    setSearchInput('');
    setSelectedWarehouseId('All');
    setStockLevelFilter('All');
    setPage(1);
  };

  const warehouseMap = useMemo(
    () => new Map<string, Warehouse>(allWarehouses.map((w: Warehouse) => [w.id, w])),
    [allWarehouses],
  );

  const variantDetailsMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const prod of products) {
      const prodText = `${prod.name} ${prod.description ?? ''} ${prod.category ?? ''}`;
      for (const v of prod.variants ?? []) {
        const attrs = Array.isArray(v.attributes) ? v.attributes : [];
        const attrText = attrs.map((a) => `${a.name} ${a.value}`).join(' ');
        map.set(v.id, `${prodText} ${v.sku} ${attrText}`.toLowerCase());
      }
    }
    return map;
  }, [products]);

  const displayedInventories = useMemo(() => {
    const term = searchInput.trim().toLowerCase();

    return inventories.filter((inv: Inventory) => {
      // Búsqueda inteligente multicampo en memoria (inmediata, fluida y multidimensional)
      if (term) {
        const extraDetails = variantDetailsMap.get(inv.variantId) ?? '';
        const wh = warehouseMap.get(inv.warehouseId);
        const whName = (wh?.name ?? '').toLowerCase();
        const whLoc = (wh?.location ?? '').toLowerCase();
        const prodName = (inv.productName ?? '').toLowerCase();
        const sku = (inv.sku ?? '').toLowerCase();
        const varId = (inv.variantId ?? '').toLowerCase();
        const matchesTerm =
          prodName.includes(term) ||
          sku.includes(term) ||
          varId.includes(term) ||
          whName.includes(term) ||
          whLoc.includes(term) ||
          extraDetails.includes(term) ||
          String(inv.availableQuantity) === term ||
          String(inv.reservedQuantity) === term;

        if (!matchesTerm) return false;
      }

      if (stockLevelFilter === 'available' && inv.availableQuantity <= 0) return false;
      if (
        stockLevelFilter === 'low-stock' &&
        (inv.availableQuantity <= 0 || inv.availableQuantity > 5)
      )
        return false;
      if (stockLevelFilter === 'out-of-stock' && inv.availableQuantity > 0) return false;
      if (stockLevelFilter === 'reserved' && inv.reservedQuantity <= 0) return false;
      if (stockLevelFilter === 'damaged' && inv.damagedQuantity <= 0) return false;

      return true;
    });
  }, [inventories, searchInput, stockLevelFilter, warehouseMap, variantDetailsMap]);

  const activeWarehouses = useMemo(
    () => allWarehouses.filter((w: Warehouse) => w.isActive),
    [allWarehouses],
  );

  const allProductVariants = useMemo(
    () =>
      products.flatMap((p: Product) =>
        (p.variants ?? []).map((v: ProductVariant) => ({
          id: v.id,
          label: `${p.name} — SKU: ${v.sku}`,
          productName: p.name,
          sku: v.sku,
        })),
      ),
    [products],
  );

  const effectiveVariantId = targetVariantId;
  const effectiveWarehouseId =
    targetWarehouseId ||
    (activeWarehouses.length === 1
      ? (activeWarehouses[0]?.id ?? '')
      : allWarehouses.length === 1
        ? (allWarehouses[0]?.id ?? '')
        : '');

  // Limpia todos los campos del formulario de abastecer sin re-atrapar el variantId de la URL
  const clearForm = () => {
    setTargetVariantId('');
    setTargetWarehouseId('');
    setStockQuantity('1');
    setFormError(null);
    setFormSuccess(null);
  };

  // Orden de presencia: la variante seleccionada en el formulario se destaca en la tabla
  const presenceVariantId = targetVariantId.trim();

  const handleAddStock = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (!effectiveVariantId.trim()) {
      setFormError('Debe especificar el identificador de la variante.');
      return;
    }

    if (!effectiveWarehouseId.trim()) {
      setFormError('Debe seleccionar una bodega de destino.');
      return;
    }

    const trimmedQuantity = stockQuantity.trim();
    if (!trimmedQuantity) {
      setFormError('Debe ingresar la cantidad de unidades.');
      return;
    }

    if (!/^\d+$/.test(trimmedQuantity)) {
      setFormError('La cantidad debe ser un número entero sin decimales.');
      return;
    }

    const quantity = Number(trimmedQuantity);
    if (quantity <= 0) {
      setFormError('La cantidad a ingresar debe ser mayor que cero (INV-01).');
      return;
    }

    if (quantity > 1000000) {
      setFormError('La cantidad no puede superar 1.000.000 de unidades por operación.');
      return;
    }

    try {
      await addStockMutation.mutateAsync({
        variantId: effectiveVariantId.trim(),
        warehouseId: effectiveWarehouseId.trim(),
        quantity,
      });

      setFormSuccess(`Ingreso de ${quantity} unidades registrado exitosamente.`);
      setStockQuantity('1');
    } catch (err) {
      setFormError(mensajeDeError(err));
    }
  };

  const handleSelectInventory = (inv: Inventory) => {
    setTargetVariantId(inv.variantId);
    setTargetWarehouseId(inv.warehouseId);
    setStockQuantity('1');
    setFormError(null);
    setFormSuccess(null);
  };

  const handleDeleteInventory = async (inv: Inventory) => {
    setTableError(null);
    setTableSuccess(null);

    const physicalStock =
      inv.availableQuantity +
      inv.reservedQuantity +
      inv.damagedQuantity +
      (inv.usedQuantity ?? 0);

    if (physicalStock > 0) {
      await alertAdapter.confirm({
        title: 'No se puede eliminar el inventario',
        description: `Este registro todavía tiene ${physicalStock} unidades físicas activas (disponibles, reservadas, usadas o dañadas). Debe ajustar todas las existencias a cero antes de eliminar el registro.`,
        confirmLabel: 'Entendido',
        variant: 'default',
      });
      return;
    }

    const accepted = await alertAdapter.confirm({
      title: 'Eliminar registro de inventario',
      description:
        'El registro dejará de aparecer en el inventario. Esta acción no se puede deshacer desde la interfaz.',
      confirmLabel: 'Eliminar',
      variant: 'destructive',
    });
    if (!accepted) return;

    try {
      await deleteInventoryMutation.mutateAsync(inv.id);
      setTableSuccess(
        `Registro de inventario de "${inv.productName || 'producto'}" eliminado.`,
      );
      if (inventories.length === 1 && page > 1) {
        setPage(page - 1);
      }
    } catch (err) {
      setTableError(mensajeDeError(err));
    }
  };

  if ((isLoadingInventories && !pagedResult) || (isLoadingWarehouses && !warehouses)) {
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

  if (isErrorInventories) {
    return (
      <div className="mx-auto w-full max-w-4xl space-y-6 p-6 sm:p-10">
        <Alert
          variant="destructive"
          className="border-destructive bg-destructive/10 text-destructive rounded-none"
        >
          <AlertCircle className="text-destructive h-5 w-5" />
          <AlertTitle>Error al cargar el inventario</AlertTitle>
          <AlertDescription>
            {errorInventories instanceof Error
              ? errorInventories.message
              : 'Ocurrió un error inesperado al consultar las posiciones de stock.'}
          </AlertDescription>
        </Alert>
        <Button
          onClick={() => refetchInventories()}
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
      {/* ── Encabezado de Inventario ─────────────────────────────────── */}
      <div className="border-border flex flex-col justify-between gap-4 border-b pb-6 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h1 className="text-foreground font-sans text-2xl font-bold tracking-tight sm:text-3xl">
              Existencias y Abastecimiento
            </h1>
            <Badge
              variant="outline"
              className="border-border text-brand rounded-full font-mono text-xs"
            >
              {totalItems} Posiciones
            </Badge>
          </div>
          <p className="text-foreground-muted text-sm">
            Auditoría de existencias por bodega y carga atómica de stock nuevo para
            variantes propias.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          pill
          onClick={() => refetchInventories()}
          disabled={isFetchingInventories}
          className="border-border text-foreground-muted hover:text-foreground rounded-full"
        >
          <RefreshCw
            className={`mr-2 h-4 w-4 ${isFetchingInventories ? 'motion-safe:animate-spin' : ''}`}
          />
          Refrescar
        </Button>
      </div>

      {/* ── Composición Asimétrica Split-Frame (65% / 35%) ────────────── */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* Lado Izquierdo (65%): Posiciones de Stock ───────────────────── */}
        <section className="space-y-6 lg:col-span-8">
          {/* Notificaciones contextuales para la tabla y acciones destructivas */}
          {tableError && (
            <Alert
              variant="destructive"
              className="border-destructive bg-destructive/10 text-destructive rounded-none"
            >
              <AlertCircle className="text-destructive h-4 w-4 shrink-0" />
              <AlertDescription className="text-xs">{tableError}</AlertDescription>
            </Alert>
          )}

          {tableSuccess && (
            <Alert className="border-success/40 bg-success/10 text-success rounded-none">
              <CheckCircle2 className="text-success h-4 w-4 shrink-0" />
              <AlertDescription className="text-xs">{tableSuccess}</AlertDescription>
            </Alert>
          )}

          {/* Controles de Búsqueda y Filtrado Minimalistas */}
          <div className="border-border bg-surface space-y-3.5 rounded-none border p-4 shadow-2xs sm:p-5">
            <div className="grid grid-cols-1 items-center gap-3 md:grid-cols-12">
              <div className="relative md:col-span-6">
                <Search className="text-foreground-muted absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2" />
                <Input
                  id="inventory-search-input"
                  type="text"
                  placeholder="Buscar producto, SKU, variante o bodega..."
                  aria-label="Buscar por producto o SKU"
                  value={searchInput}
                  onChange={(e) => {
                    setSearchInput(e.target.value);
                    setPage(1);
                  }}
                  className="bg-surface-muted/50 border-border text-foreground placeholder:text-foreground-muted focus:border-brand h-10 rounded-full pr-8 pl-10 text-sm"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setPage(1);
                    }}
                    className="text-foreground-muted hover:text-foreground absolute top-1/2 right-3 -translate-y-1/2 font-mono text-xs"
                    aria-label="Borrar búsqueda"
                  >
                    ✕
                  </button>
                )}
              </div>

              <div className="md:col-span-3">
                <select
                  id="inventory-warehouse-filter"
                  value={selectedWarehouseId}
                  onChange={(e) => {
                    setSelectedWarehouseId(e.target.value);
                    setPage(1);
                  }}
                  aria-label="Filtrar por bodega"
                  className="bg-surface-muted/50 border-border text-foreground focus-visible:border-brand focus-visible:ring-brand/25 w-full truncate rounded-full border px-3.5 py-2 text-xs transition-colors focus-visible:ring-2 focus-visible:outline-none sm:text-sm"
                >
                  <option value="All">Todas las bodegas</option>
                  {allWarehouses.map((w: Warehouse) => (
                    <option key={w.id} value={w.id}>
                      {w.name && w.location && w.name !== w.location
                        ? `${w.name} (${w.location})`
                        : w.name || w.location}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2 md:col-span-3">
                <select
                  aria-label="Filtrar por nivel de stock"
                  value={stockLevelFilter}
                  onChange={(e) => {
                    setStockLevelFilter(e.target.value as StockLevelFilter);
                    setPage(1);
                  }}
                  className="bg-surface-muted/50 border-border text-foreground focus-visible:border-brand focus-visible:ring-brand/25 w-full truncate rounded-full border px-3.5 py-2 text-xs transition-colors focus-visible:ring-2 focus-visible:outline-none sm:text-sm"
                >
                  <option value="All">Stock: Todos</option>
                  <option value="available">Con stock (&gt; 0)</option>
                  <option value="low-stock">Bajo stock (≤ 5)</option>
                  <option value="out-of-stock">Agotado (0)</option>
                  <option value="reserved">Con reservas (&gt; 0)</option>
                  <option value="damaged">Con mermas (&gt; 0)</option>
                </select>

                {hasFilters && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    pill
                    onClick={handleResetFilters}
                    className="text-foreground-muted hover:text-destructive h-9 shrink-0 rounded-full px-3 text-xs"
                  >
                    Limpiar
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* Tabla de Existencias Optimizada (100% de Ancho sin Scroll Horizontal) */}
          {displayedInventories.length === 0 ? (
            <StateView
              tone="empty"
              title="No hay existencias registradas"
              description={
                hasFilters
                  ? 'No hay inventarios que coincidan con los filtros aplicados.'
                  : 'Aún no has registrado existencias de tus variantes en ninguna bodega física.'
              }
              action={
                hasFilters
                  ? {
                      label: 'Limpiar filtros',
                      onClick: handleResetFilters,
                    }
                  : undefined
              }
            />
          ) : (
            <div className="border-border bg-surface overflow-hidden rounded-none border shadow-2xs">
              <div className="max-h-[calc(100vh-270px)] min-h-[340px] overflow-y-auto">
                {/* Tabla responsive: columnas secundarias (Bodega, Reservado, Usado, Dañado) se
                  ocultan progresivamente en pantallas pequeñas y el contenedor permite scroll
                  horizontal. Siempre permanecen visibles: Variante/SKU, Disponible y Acciones. */}
                <Table
                  aria-label="Inventario de productos por almacén"
                  className="text-foreground w-full text-left font-sans text-sm"
                >
                  <TableHeader className="bg-surface-muted/80 text-foreground-muted border-border sticky top-0 z-10 border-b text-xs font-bold tracking-wider uppercase shadow-2xs backdrop-blur-xs">
                    <TableRow>
                      <TableHead scope="col" className="min-w-[200px] px-3.5 py-3">
                        Variante / SKU
                      </TableHead>
                      <TableHead scope="col" className="hidden px-3 py-3 md:table-cell">
                        Bodega
                      </TableHead>
                      <TableHead scope="col" className="px-2 py-3 text-right">
                        Disponible
                      </TableHead>
                      <TableHead
                        scope="col"
                        className="hidden px-2 py-3 text-right sm:table-cell"
                      >
                        Reservado
                      </TableHead>
                      <TableHead
                        scope="col"
                        className="hidden px-2 py-3 text-right lg:table-cell"
                      >
                        Usado
                      </TableHead>
                      <TableHead
                        scope="col"
                        className="hidden px-2 py-3 text-right lg:table-cell"
                      >
                        Dañado
                      </TableHead>
                      <TableHead scope="col" className="px-3 py-3 text-right">
                        Acciones
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="divide-border/60 divide-y">
                    {displayedInventories.map((inv: Inventory) => {
                      const warehouse = warehouseMap.get(inv.warehouseId);
                      const isPresence =
                        Boolean(presenceVariantId) && inv.variantId === presenceVariantId;
                      const physicalStock =
                        inv.availableQuantity +
                        inv.reservedQuantity +
                        inv.damagedQuantity +
                        (inv.usedQuantity ?? 0);
                      const hasPhysicalStock = physicalStock > 0;
                      const warehouseName = warehouse
                        ? warehouse.name &&
                          warehouse.location &&
                          warehouse.name !== warehouse.location
                          ? `${warehouse.name} (${warehouse.location})`
                          : warehouse.name || warehouse.location
                        : 'Bodega Física';

                      return (
                        <TableRow
                          key={inv.id}
                          tabIndex={0}
                          role="row"
                          onClick={() => handleSelectInventory(inv)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleSelectInventory(inv);
                            }
                          }}
                          aria-selected={isPresence}
                          className={
                            isPresence
                              ? 'bg-brand/10 border-brand hover:bg-brand/15 cursor-pointer border-l-4 transition-colors'
                              : 'hover:bg-surface-muted/40 cursor-pointer transition-colors'
                          }
                        >
                          <TableCell className="min-w-[200px] px-3.5 py-3">
                            <div
                              className="text-foreground truncate text-sm font-bold"
                              title={inv.productName || inv.variantId}
                            >
                              {inv.productName || 'Variante Registrada'}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-2">
                              <span className="text-brand shrink-0 font-mono text-xs font-semibold">
                                SKU: {inv.sku || '—'}
                              </span>
                              {isPresence && (
                                <StatusBadge tone="info" className="origin-left scale-90">
                                  ↑ Presencia
                                </StatusBadge>
                              )}
                              {inv.availableQuantity === 0 ? (
                                <StatusBadge
                                  tone="danger"
                                  className="origin-left scale-90"
                                >
                                  Agotado
                                </StatusBadge>
                              ) : inv.availableQuantity <= 5 ? (
                                <StatusBadge
                                  tone="warning"
                                  className="origin-left scale-90"
                                >
                                  Bajo Stock
                                </StatusBadge>
                              ) : (
                                <StatusBadge
                                  tone="success"
                                  className="origin-left scale-90"
                                >
                                  En Stock
                                </StatusBadge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="hidden min-w-0 px-3 py-3 md:table-cell">
                            <div
                              className="text-foreground flex items-center gap-1.5 truncate text-xs font-medium sm:text-sm"
                              title={warehouseName}
                            >
                              <WarehouseIcon className="text-foreground-muted h-3.5 w-3.5 shrink-0" />
                              <span className="truncate">{warehouseName}</span>
                            </div>
                            <div className="text-foreground-muted mt-0.5 truncate font-mono text-xs">
                              Tipo: {warehouse?.type ?? 'Marketplace'}
                            </div>
                          </TableCell>
                          <TableCell className="text-foreground px-2 py-3 text-right font-mono text-sm font-bold tabular-nums sm:text-base">
                            {inv.availableQuantity}
                          </TableCell>
                          <TableCell className="text-warning hidden px-2 py-3 text-right font-mono text-sm font-semibold tabular-nums sm:table-cell sm:text-base">
                            {inv.reservedQuantity}
                          </TableCell>
                          <TableCell className="text-foreground-muted hidden px-2 py-3 text-right font-mono text-sm tabular-nums sm:text-base lg:table-cell">
                            {inv.usedQuantity ?? 0}
                          </TableCell>
                          <TableCell className="text-destructive hidden px-2 py-3 text-right font-mono text-sm tabular-nums sm:text-base lg:table-cell">
                            {inv.damagedQuantity}
                          </TableCell>
                          <TableCell className="px-3 py-3 text-right">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleDeleteInventory(inv);
                              }}
                              disabled={
                                deleteInventoryMutation.isPending || hasPhysicalStock
                              }
                              className={
                                hasPhysicalStock
                                  ? 'border-border/40 text-foreground-muted/40 inline-flex h-8 w-8 cursor-not-allowed items-center justify-center rounded-lg p-0'
                                  : 'border-destructive/40 text-destructive hover:bg-destructive/10 inline-flex h-8 w-8 items-center justify-center rounded-lg p-0'
                              }
                              title={
                                hasPhysicalStock
                                  ? 'No se puede eliminar: el registro tiene existencias físicas activas (deben ajustarse a 0 primero)'
                                  : `Eliminar inventario de ${inv.productName || 'producto'} en almacén ${warehouseName}`
                              }
                              aria-label={`Eliminar inventario de ${inv.productName || 'producto'} en almacén ${warehouseName}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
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

        {/* Lado Derecho (35%): Panel de Carga de Stock ────────────────── */}
        <aside className="space-y-6 lg:col-span-4">
          <div className="border-border bg-surface space-y-6 rounded-none border p-5 shadow-2xs sm:p-6">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <PlusCircle className="text-brand h-5 w-5" />
                <h2 className="text-foreground font-sans text-lg font-bold sm:text-xl">
                  Ingreso de Stock
                </h2>
              </div>
              <p className="text-foreground-muted text-xs sm:text-sm">
                Abastece unidades de una variante en una bodega física de la red.
              </p>
            </div>

            {formError && (
              <Alert
                variant="destructive"
                className="border-destructive bg-destructive/10 text-destructive rounded-none"
              >
                <AlertCircle className="text-destructive h-4 w-4" />
                <AlertDescription className="text-xs sm:text-sm">
                  {formError}
                </AlertDescription>
              </Alert>
            )}

            {formSuccess && (
              <Alert className="border-success/40 bg-success/10 text-success rounded-none">
                <CheckCircle2 className="text-success h-4 w-4" />
                <AlertDescription className="text-xs sm:text-sm">
                  {formSuccess}
                </AlertDescription>
              </Alert>
            )}

            <form onSubmit={handleAddStock} noValidate className="space-y-4">
              <div className="space-y-2">
                <Label
                  htmlFor="target-variant-select"
                  className="text-foreground text-xs font-semibold sm:text-sm"
                >
                  Variante a Abastecer
                </Label>
                <select
                  id="target-variant-select"
                  value={effectiveVariantId}
                  onChange={(e) => setTargetVariantId(e.target.value)}
                  aria-label="Seleccionar variante de producto"
                  className="bg-surface-muted/50 border-border text-foreground focus-visible:border-brand focus-visible:ring-brand/25 h-11 w-full rounded-lg border px-3 py-2.5 text-xs focus-visible:ring-2 focus-visible:outline-none sm:text-sm"
                >
                  <option value="">-- Seleccionar Variante --</option>
                  {allProductVariants.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                  {effectiveVariantId &&
                    !allProductVariants.some((v) => v.id === effectiveVariantId) && (
                      <option value={effectiveVariantId}>{effectiveVariantId}</option>
                    )}
                </select>
                <Label
                  htmlFor="target-variant-id"
                  className="text-foreground-muted block text-xs font-normal"
                >
                  O ingresa el ID si no aparece en el listado:
                </Label>
                <Input
                  id="target-variant-id"
                  type="text"
                  placeholder="ID de Variante (UUID)"
                  value={effectiveVariantId}
                  onChange={(e) => setTargetVariantId(e.target.value)}
                  className="bg-surface-muted/50 border-border text-foreground placeholder:text-foreground-muted focus:border-brand h-11 rounded-none font-mono text-xs sm:text-sm"
                />
              </div>

              <div className="space-y-2">
                <Label
                  htmlFor="target-warehouse-select"
                  className="text-foreground text-xs font-semibold sm:text-sm"
                >
                  Bodega de Recepción
                </Label>
                <select
                  id="target-warehouse-select"
                  value={effectiveWarehouseId}
                  onChange={(e) => setTargetWarehouseId(e.target.value)}
                  aria-label="Seleccionar bodega de recepción"
                  className="bg-surface-muted/50 border-border text-foreground focus-visible:border-brand focus-visible:ring-brand/25 h-11 w-full rounded-lg border px-3 py-2.5 text-xs focus-visible:ring-2 focus-visible:outline-none sm:text-sm"
                >
                  <option value="">-- Seleccionar Bodega --</option>
                  {activeWarehouses.map((w: Warehouse) => (
                    <option key={w.id} value={w.id}>
                      {w.name ? `${w.name} (${w.location})` : w.location} —{' '}
                      {w.type === 'Marketplace'
                        ? '⚡ Centro Fulfillment Zentric'
                        : '📦 Bodega Propia'}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <Label
                  htmlFor="stock-quantity"
                  className="text-foreground text-xs font-semibold sm:text-sm"
                >
                  Cantidad de Unidades
                </Label>
                <Input
                  id="stock-quantity"
                  type="number"
                  min={1}
                  step="1"
                  value={stockQuantity}
                  onChange={(e) => setStockQuantity(e.target.value)}
                  className="bg-surface-muted/50 border-border text-foreground focus:border-brand h-11 rounded-none font-mono text-sm"
                  aria-label="Cantidad de unidades a ingresar"
                />
                <p className="text-foreground-muted text-xs">
                  Debe ser un entero mayor a cero (INV-01).
                </p>
              </div>

              <div className="flex items-center gap-3 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  pill
                  onClick={clearForm}
                  disabled={addStockMutation.isPending}
                  className="border-border text-foreground hover:bg-surface-muted h-11 w-1/3 rounded-full text-sm font-semibold"
                  title="Limpiar campos del formulario"
                >
                  Limpiar
                </Button>
                <Button
                  type="submit"
                  pill
                  disabled={addStockMutation.isPending}
                  className="bg-brand text-primary-foreground hover:bg-brand/90 h-11 w-2/3 rounded-full text-sm font-bold shadow-xs"
                  title="Ingresar existencias en la bodega seleccionada"
                >
                  {addStockMutation.isPending ? (
                    <>
                      <RefreshCw className="mr-2 h-4 w-4 motion-safe:animate-spin" />{' '}
                      Registrando...
                    </>
                  ) : (
                    <>
                      <ArrowUpRight className="mr-2 h-4 w-4" /> Ingresar Existencias
                    </>
                  )}
                </Button>
              </div>
            </form>
          </div>

          <div className="border-border bg-surface space-y-2.5 rounded-none border p-5 shadow-2xs">
            <h3 className="text-foreground-muted font-sans text-xs font-bold tracking-wider uppercase">
              Regla de Stock Cero-Negativos
            </h3>
            <p className="text-foreground-muted text-xs leading-relaxed">
              Zentric garantiza existencias consistentes bajo concurrencia extrema. Las
              existencias disponibles ingresadas son reservadas atómicamente por
              compradores durante el checkout de 15 minutos (ADR-0020).
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
