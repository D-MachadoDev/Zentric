import { Link } from '@tanstack/react-router';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Input,
  MoneyAmount,
  Skeleton,
  StateView,
  StatusBadge,
} from '@zentric/ui';
import {
  CheckCircle,
  Copy,
  Eye,
  FileCode,
  Package,
  PauseCircle,
  PlusCircle,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  getDefaultSession,
  NOMBRES_DE_ESTADO_DE_PRODUCTO,
  type Product,
  ProductStatus,
  ProductType,
  TONOS_DE_ESTADO_DE_PRODUCTO,
  useProductsPagedQuery,
  usePublishProductMutation,
  useSuspendProductMutation,
} from '../../core';

/**
 * Catálogo Propio del Vendedor (SellerProductsPage - Frontend-Role-Modules sección 2.3).
 * Consulta el catálogo con `vendorId` del vendedor activo para listar tanto
 * productos Published como Suspended, con alternancia inmediata de estado comercial
 * y filtros multidimensionales de interés operativo (tipo, categoría, variantes y orden).
 */
export function SellerProductsPage() {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | ProductStatus>('All');
  const [typeFilter, setTypeFilter] = useState<'All' | 'Physical' | 'Digital'>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [variantsFilter, setVariantsFilter] = useState<'All' | 'has-variants' | 'single'>(
    'All',
  );
  const [sortFilter, setSortFilter] = useState<
    'recent' | 'name-asc' | 'price-asc' | 'price-desc'
  >('recent');

  const vendorId = getDefaultSession()?.getUserId() ?? undefined;
  const {
    data: productsResult,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useProductsPagedQuery({ vendorId: vendorId || undefined, size: 100 });
  const publishMutation = usePublishProductMutation();
  const suspendMutation = useSuspendProductMutation();

  const allProducts = useMemo(() => productsResult?.items ?? [], [productsResult?.items]);

  const availableCategories = useMemo(() => {
    const categoriesSet = new Set<string>();
    allProducts.forEach((p: Product) => {
      if (p.category?.trim()) {
        categoriesSet.add(p.category.trim());
      }
    });
    return Array.from(categoriesSet).sort((a, b) => a.localeCompare(b, 'es'));
  }, [allProducts]);

  const hasActiveFilters =
    searchTerm.trim() !== '' ||
    statusFilter !== 'All' ||
    typeFilter !== 'All' ||
    categoryFilter !== 'All' ||
    variantsFilter !== 'All' ||
    sortFilter !== 'recent';

  const handleResetFilters = () => {
    setSearchTerm('');
    setStatusFilter('All');
    setTypeFilter('All');
    setCategoryFilter('All');
    setVariantsFilter('All');
    setSortFilter('recent');
  };

  const filteredProducts = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const cleanPrice = term.replace(/[$. ]/g, '');

    return allProducts
      .filter((product: Product) => {
        // Búsqueda inteligente multidimensional (nombre, descripción, SKU, atributos, precio, categoría, tipo)
        const matchesSearch =
          !term ||
          product.name.toLowerCase().includes(term) ||
          product.description?.toLowerCase().includes(term) ||
          product.category?.toLowerCase().includes(term) ||
          product.type?.toLowerCase().includes(term) ||
          product.status?.toLowerCase().includes(term) ||
          product.id?.toLowerCase().includes(term) ||
          (cleanPrice.length > 0 && String(product.price).includes(cleanPrice)) ||
          (product.variants ?? []).some(
            (v) =>
              v.sku?.toLowerCase().includes(term) ||
              v.id?.toLowerCase().includes(term) ||
              (v.price !== undefined &&
                cleanPrice.length > 0 &&
                String(v.price).includes(cleanPrice)) ||
              (v.attributes ?? []).some(
                (a) =>
                  a.name.toLowerCase().includes(term) ||
                  a.value.toLowerCase().includes(term) ||
                  `${a.name} ${a.value}`.toLowerCase().includes(term),
              ),
          );

        const matchesStatus = statusFilter === 'All' || product.status === statusFilter;
        const matchesType = typeFilter === 'All' || product.type === typeFilter;
        const matchesCategory =
          categoryFilter === 'All' || product.category === categoryFilter;
        const matchesVariants =
          variantsFilter === 'All' ||
          (variantsFilter === 'has-variants'
            ? (product.variants?.length ?? 0) > 0
            : (product.variants?.length ?? 0) === 0);

        return (
          matchesSearch &&
          matchesStatus &&
          matchesType &&
          matchesCategory &&
          matchesVariants
        );
      })
      .sort((a, b) => {
        if (sortFilter === 'name-asc') return a.name.localeCompare(b.name);
        if (sortFilter === 'price-asc') return a.price - b.price;
        if (sortFilter === 'price-desc') return b.price - a.price;
        // 'recent' por defecto: más recientes primero para dar visibilidad inmediata a productos recién creados
        const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return timeB - timeA;
      });
  }, [
    allProducts,
    searchTerm,
    statusFilter,
    typeFilter,
    categoryFilter,
    variantsFilter,
    sortFilter,
  ]);

  const handleToggleStatus = async (product: Product) => {
    if (product.status === ProductStatus.Published) {
      await suspendMutation.mutateAsync(product.id);
    } else {
      await publishMutation.mutateAsync(product.id);
    }
  };

  if (isLoading) {
    return (
      <div className="w-full max-w-full space-y-8">
        <Skeleton className="bg-surface h-8 w-48" />
        <Skeleton className="bg-surface h-96 rounded-none" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="mx-auto w-full max-w-4xl space-y-4 p-6 sm:p-10">
        <Alert
          variant="destructive"
          className="border-destructive bg-destructive/10 text-destructive rounded-none"
        >
          <AlertTitle>Error al cargar catálogo propio</AlertTitle>
          <AlertDescription>
            {error instanceof Error
              ? error.message
              : 'No fue posible consultar sus productos.'}
          </AlertDescription>
        </Alert>
        <Button
          variant="outline"
          size="sm"
          pill
          onClick={() => refetch()}
          className="border-border text-foreground-muted rounded-full"
        >
          <RefreshCw className="mr-1.5 h-4 w-4" /> Reintentar
        </Button>
      </div>
    );
  }

  return (
    <div className="w-full max-w-full space-y-6 sm:space-y-8">
      {/* ── Encabezado ─────────────────────────────────────────────────── */}
      <div className="border-border flex flex-col justify-between gap-4 border-b pb-6 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h1 className="text-foreground font-sans text-2xl font-bold tracking-tight sm:text-3xl">
              Mis Productos
            </h1>
            <Badge
              variant="outline"
              className="border-border text-brand rounded-full font-mono text-xs"
            >
              {filteredProducts.length} de {allProducts.length} Productos
            </Badge>
          </div>
          <p className="text-foreground-muted text-sm">
            Gestión comercial de fichas de producto, control de publicación y precios por
            SKU.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            pill
            onClick={() => refetch()}
            disabled={isFetching}
            className="border-border text-foreground-muted hover:text-foreground rounded-full"
          >
            <RefreshCw
              className={`mr-1.5 h-3.5 w-3.5 ${isFetching ? 'motion-safe:animate-spin' : ''}`}
            />
            Refrescar
          </Button>

          <Link to="/seller/products/new">
            <Button
              pill
              className="bg-brand hover:bg-brand/90 text-primary-foreground rounded-full text-xs font-bold shadow-xs"
            >
              <PlusCircle className="mr-1.5 h-4 w-4" />
              Nuevo Producto
            </Button>
          </Link>
        </div>
      </div>

      {/* ── Controles de Búsqueda y Filtros de Interés ───────────────────── */}
      <div className="border-border bg-surface space-y-4 rounded-none border p-5 shadow-2xs sm:p-6">
        {/* Fila Principal: Búsqueda y Pestañas de Estado con respiración amplia */}
        <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:gap-4">
          <div className="relative flex-1">
            <Search className="text-foreground-muted absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2" />
            <Input
              type="search"
              placeholder="Buscar por nombre o descripción, SKU, atributo, categoría o precio..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="bg-surface-muted/50 border-border focus:border-brand text-foreground placeholder:text-foreground-muted h-10 rounded-full pl-10 text-sm"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="text-foreground-muted hover:text-foreground absolute top-1/2 right-3 -translate-y-1/2 font-mono text-xs"
              >
                ✕
              </button>
            )}
          </div>

          <div className="border-border bg-surface-muted/50 inline-flex shrink-0 rounded-full border p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => setStatusFilter('All')}
              className={`rounded-full px-3.5 py-1.5 transition-all ${
                statusFilter === 'All'
                  ? 'bg-brand text-primary-foreground font-semibold shadow-xs'
                  : 'text-foreground-muted hover:text-foreground'
              }`}
            >
              Todos
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter(ProductStatus.Published)}
              className={`rounded-full px-3.5 py-1.5 transition-all ${
                statusFilter === ProductStatus.Published
                  ? 'bg-brand text-primary-foreground font-semibold shadow-xs'
                  : 'text-foreground-muted hover:text-foreground'
              }`}
            >
              Publicados
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter(ProductStatus.Suspended)}
              className={`rounded-full px-3.5 py-1.5 transition-all ${
                statusFilter === ProductStatus.Suspended
                  ? 'bg-brand text-primary-foreground font-semibold shadow-xs'
                  : 'text-foreground-muted hover:text-foreground'
              }`}
            >
              Suspendidos
            </button>
          </div>
        </div>

        {/* Fila Secundaria: Filtros limpios sin clutter técnico */}
        <div className="border-border/50 flex flex-wrap items-center justify-between gap-3 border-t pt-3.5 text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Filtro Tipo */}
            <select
              aria-label="Filtrar por tipo de producto"
              value={typeFilter}
              onChange={(e) =>
                setTypeFilter(e.target.value as 'All' | 'Physical' | 'Digital')
              }
              className="border-border bg-surface-muted/40 hover:bg-surface-muted/70 text-foreground focus-visible:border-brand focus-visible:ring-brand/25 rounded-full border px-3.5 py-1.5 text-xs transition-colors focus-visible:ring-2 focus-visible:outline-none"
            >
              <option value="All">Tipo: Todos</option>
              <option value="Physical">Físicos (con bodega)</option>
              <option value="Digital">Digitales (licencias)</option>
            </select>

            {/* Filtro Categoría */}
            {availableCategories.length > 0 && (
              <select
                aria-label="Filtrar por categoría"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="border-border bg-surface-muted/40 hover:bg-surface-muted/70 text-foreground focus-visible:border-brand focus-visible:ring-brand/25 rounded-full border px-3.5 py-1.5 text-xs transition-colors focus-visible:ring-2 focus-visible:outline-none"
              >
                <option value="All">Categoría: Todas</option>
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            )}

            {/* Filtro Variantes */}
            <select
              aria-label="Filtrar por estructura de variantes"
              value={variantsFilter}
              onChange={(e) =>
                setVariantsFilter(e.target.value as 'All' | 'has-variants' | 'single')
              }
              className="border-border bg-surface-muted/40 hover:bg-surface-muted/70 text-foreground focus-visible:border-brand focus-visible:ring-brand/25 rounded-full border px-3.5 py-1.5 text-xs transition-colors focus-visible:ring-2 focus-visible:outline-none"
            >
              <option value="All">Estructura: Todas</option>
              <option value="has-variants">Con variantes (SKUs)</option>
              <option value="single">Opción única (simple)</option>
            </select>

            {/* Ordenamiento */}
            <select
              aria-label="Ordenar productos"
              value={sortFilter}
              onChange={(e) =>
                setSortFilter(
                  e.target.value as 'recent' | 'name-asc' | 'price-asc' | 'price-desc',
                )
              }
              className="border-border bg-surface-muted/40 hover:bg-surface-muted/70 text-foreground focus-visible:border-brand focus-visible:ring-brand/25 rounded-full border px-3.5 py-1.5 text-xs transition-colors focus-visible:ring-2 focus-visible:outline-none"
            >
              <option value="recent">Orden: Más recientes</option>
              <option value="name-asc">Orden: Nombre (A–Z)</option>
              <option value="price-asc">Orden: Menor precio</option>
              <option value="price-desc">Orden: Mayor precio</option>
            </select>
          </div>

          {hasActiveFilters && filteredProducts.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              pill
              onClick={handleResetFilters}
              className="text-foreground-muted hover:text-danger h-8 gap-1 rounded-full px-3 text-xs"
            >
              <X className="h-3.5 w-3.5" />
              Limpiar filtros
            </Button>
          )}
        </div>
      </div>

      {/* ── Tabla / Listado de Productos ───────────────────────────────── */}
      {filteredProducts.length === 0 ? (
        <StateView
          state="empty"
          title="No se encontraron productos"
          description={
            hasActiveFilters
              ? 'No hay productos que coincidan con los criterios de búsqueda y filtros seleccionados.'
              : 'Aún no tiene productos registrados en su catálogo de vendedor.'
          }
          action={
            hasActiveFilters
              ? {
                  label: 'Limpiar filtros',
                  onClick: handleResetFilters,
                }
              : {
                  label: 'Crear Producto',
                  onClick: () => window.location.assign('/seller/products/new'),
                }
          }
        />
      ) : (
        <div className="border-border bg-surface overflow-hidden rounded-none border shadow-2xs">
          <div className="divide-border divide-y">
            {filteredProducts.map((product: Product) => {
              const isPublished = product.status === ProductStatus.Published;
              const skuPrices = product.variants
                .map((v) => v.price ?? product.price)
                .filter((p) => p > 0);
              const minSkuPrice =
                skuPrices.length > 0 ? Math.min(...skuPrices) : product.price;
              const maxSkuPrice =
                skuPrices.length > 0 ? Math.max(...skuPrices) : product.price;
              const hasVariableSkuPricing = maxSkuPrice > minSkuPrice;

              return (
                <div
                  key={product.id}
                  className="hover:bg-surface-muted/30 flex flex-col justify-between gap-6 p-5 transition-colors sm:p-6 md:flex-row md:items-center"
                >
                  <div className="flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-foreground font-sans text-base font-bold">
                        {product.name}
                      </span>
                      <StatusBadge tone={TONOS_DE_ESTADO_DE_PRODUCTO[product.status]}>
                        {NOMBRES_DE_ESTADO_DE_PRODUCTO[product.status]}
                      </StatusBadge>
                      <Badge
                        variant="outline"
                        className="border-border text-foreground-muted rounded-full text-xs font-medium"
                      >
                        {product.type === ProductType.Physical ? (
                          <span className="flex items-center gap-1">
                            <Package className="text-brand h-3 w-3" /> Físico
                          </span>
                        ) : (
                          <span className="flex items-center gap-1">
                            <FileCode className="text-info h-3 w-3" /> Digital
                          </span>
                        )}
                      </Badge>
                      {product.category && (
                        <Badge
                          variant="outline"
                          className="border-border text-foreground-subtle rounded-full text-xs font-medium"
                        >
                          {product.category}
                        </Badge>
                      )}
                    </div>

                    <p className="text-foreground-muted line-clamp-2 text-xs">
                      {product.description || 'Sin descripción provista.'}
                    </p>

                    <div className="text-foreground-muted flex flex-wrap items-center gap-4 text-xs">
                      <span>{product.variants.length} variante(s)</span>
                      {hasVariableSkuPricing && (
                        <>
                          <span>•</span>
                          <span className="text-brand"> Precios por SKU activos</span>
                        </>
                      )}
                      <span>•</span>
                      <span>
                        Creado: {new Date(product.createdAt).toLocaleDateString('es-CO')}
                      </span>
                      <span>•</span>
                      <span className="flex items-center gap-1">
                        ID: {product.id}
                        <button
                          type="button"
                          onClick={() => navigator.clipboard?.writeText(product.id)}
                          className="text-foreground-muted hover:text-foreground"
                          title="Copiar ID"
                          aria-label="Copiar ID del producto"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                      </span>
                    </div>
                  </div>

                  <div className="border-border flex items-center justify-between gap-6 border-t pt-4 md:justify-end md:border-t-0 md:pt-0">
                    <div className="text-left md:text-right">
                      <span className="text-foreground-muted block text-xs font-medium uppercase">
                        {hasVariableSkuPricing ? 'Desde (Precio Base)' : 'Precio Base'}
                      </span>
                      <div className="text-foreground text-lg font-bold tabular-nums">
                        <MoneyAmount amount={product.price} currency={product.currency} />
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        pill
                        variant={isPublished ? 'outline' : 'secondary'}
                        onClick={() => handleToggleStatus(product)}
                        disabled={publishMutation.isPending || suspendMutation.isPending}
                        className={`rounded-full text-xs font-semibold ${
                          isPublished
                            ? 'border-warning/40 text-warning hover:bg-warning/10'
                            : 'bg-brand text-primary-foreground font-bold'
                        }`}
                      >
                        {isPublished ? (
                          <span className="flex items-center gap-1.5">
                            <PauseCircle className="h-3.5 w-3.5" /> Suspender
                          </span>
                        ) : (
                          <span className="flex items-center gap-1.5">
                            <CheckCircle className="h-3.5 w-3.5" /> Publicar
                          </span>
                        )}
                      </Button>

                      {product.variants.length > 0 && (
                        <Link
                          to="/seller/inventory"
                          search={{ variantId: product.variants[0]!.id } as never}
                        >
                          <Button
                            variant="outline"
                            size="sm"
                            pill
                            className="border-border text-brand hover:text-brand rounded-full"
                          >
                            <Package className="mr-1.5 h-3.5 w-3.5" /> Abastecer
                          </Button>
                        </Link>
                      )}

                      <Link
                        to="/seller/products/$productId"
                        params={{ productId: product.id }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Button
                          variant="outline"
                          size="sm"
                          pill
                          className="border-border text-foreground-muted hover:text-foreground rounded-full"
                        >
                          <Eye className="mr-1.5 h-3.5 w-3.5" /> Ficha
                        </Button>
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
