import { useNavigate, useSearch } from '@tanstack/react-router';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  StateView,
  useSlowLoadingNotice,
} from '@zentric/ui';
import { RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Product, ProductType } from '../../core';
import {
  getDefaultSession,
  useAddCartItemMutation,
  useCategoriesQuery,
  useCreateCartMutation,
  useOrdersQuery,
  useProductsPagedQuery,
} from '../../core';
import { trackConversionEvent } from '../../core/analytics/conversionEvents';
import {
  CatalogFilters,
  type CatalogSort,
  type CatalogTypeFilter,
} from './components/CatalogFilters';
import { CatalogHero } from './components/CatalogHero';
import { CatalogPagination } from './components/CatalogPagination';
import { CatalogPlaceholder } from './components/CatalogPlaceholder';
import { CatalogTrustStrip } from './components/CatalogTrustStrip';
import { CategoryCircleRail } from './components/CategoryCircleRail';
import { ProductCard } from './components/ProductCard';
import { resolveProductAvailability } from './components/productPresentation';
import { RecentlyViewedCarousel } from './components/RecentlyViewedCarousel';
import { addGuestCartItem } from './guestCart';
import { getProductImageUrl } from './productImages';

/** Cantidad de productos por pagina que pide la grilla al backend. */
const CATALOG_PAGE_SIZE = 12;
const PRODUCT_GRID_CLASSES =
  '-mx-2 grid grid-cols-2 gap-x-2 gap-y-3.5 sm:mx-0 sm:gap-5 md:grid-cols-3 lg:grid-cols-4 lg:gap-6';
/** Centinela de "sin filtro de categoria" (el backend tambien trata `all` como ausente). */
const ALL_CATEGORIES = 'all';

type CatalogSearch = {
  cat?: string;
  q?: unknown;
  page?: string | number;
};

function readPageParam(value: string | number | undefined): number {
  const parsed =
    typeof value === 'number' ? value : Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function resolveScrollBehavior(): ScrollBehavior {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'smooth';
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ? 'auto'
    : 'smooth';
}

function CatalogRefresh({
  pending,
  failed,
  refresh,
}: {
  pending: boolean;
  failed: boolean;
  refresh: () => Promise<{ isSuccess: boolean }>;
}) {
  const [state, setState] = useState<'idle' | 'pending' | 'success'>('idle');
  const busy = pending || state === 'pending';
  async function update() {
    if (busy) return;
    setState('pending');
    const result = await refresh();
    setState(result.isSuccess ? 'success' : 'idle');
  }
  useEffect(() => {
    if (state !== 'success') return;
    const timeout = window.setTimeout(() => setState('idle'), 2500);
    return () => window.clearTimeout(timeout);
  }, [state]);
  return (
    <Button
      variant="outline"
      size="sm"
      aria-live="polite"
      aria-disabled={busy}
      onClick={update}
      className="shrink-0 gap-1.5 text-xs aria-disabled:cursor-wait"
    >
      <RefreshCw
        aria-hidden="true"
        className={state === 'pending' ? 'size-3.5 motion-safe:animate-spin' : 'size-3.5'}
      />
      <span>
        {state === 'pending'
          ? 'Actualizando…'
          : failed
            ? 'Refrescar'
            : state === 'success'
              ? 'Catálogo actualizado'
              : 'Actualizar'}
      </span>
    </Button>
  );
}

/**
 * Tienda del comprador (S1 + S2 + S3).
 */
export function BuyerCatalogPage() {
  const search = useSearch({ strict: false }) as CatalogSearch;
  const navigate = useNavigate();
  const session = getDefaultSession();
  const hasActiveSession = Boolean(session && session.getAccessToken() !== null);
  const { data: cartOrders } = useOrdersQuery('Cart', undefined, {
    enabled: hasActiveSession,
  });
  const createCartMutation = useCreateCartMutation();
  const addCartItemMutation = useAddCartItemMutation();

  const [scrollRequest, setScrollRequest] = useState(0);
  const [page, setPage] = useState(() => readPageParam(search?.page));
  const searchInput = search?.q == null ? '' : String(search.q);
  const [typeFilter, setTypeFilter] = useState<CatalogTypeFilter>('Todos');
  const [selectedCategory, setSelectedCategory] = useState<string>(
    search?.cat ?? ALL_CATEGORIES,
  );
  const [sort, setSort] = useState<CatalogSort>('relevance');

  const urlCategory = search?.cat;
  const urlQuery = searchInput;
  const urlPage = readPageParam(search?.page);
  const [seenUrl, setSeenUrl] = useState(() => ({
    cat: urlCategory,
    q: urlQuery,
    page: urlPage,
  }));

  if (seenUrl.cat !== urlCategory || seenUrl.q !== urlQuery || seenUrl.page !== urlPage) {
    setSeenUrl({ cat: urlCategory, q: urlQuery, page: urlPage });

    if (seenUrl.q !== urlQuery) {
      setPage(1);
    }
    if (seenUrl.cat !== urlCategory) {
      setSelectedCategory(urlCategory ?? ALL_CATEGORIES);
      setPage(1);
    }
    if (seenUrl.page !== urlPage) {
      setPage(urlPage);
    }
  }

  const {
    data: categories,
    isLoading: isCategoriesLoading,
    isError: isCategoriesError,
    refetch: refetchCategories,
  } = useCategoriesQuery();

  const {
    data: pagedData,
    isLoading,
    isError,

    refetch,
    isFetching,
  } = useProductsPagedQuery({
    page,
    size: CATALOG_PAGE_SIZE,
    category: selectedCategory !== ALL_CATEGORIES ? selectedCategory : undefined,
    search: searchInput.trim() || undefined,
    sort,
    type: typeFilter !== 'Todos' ? typeFilter : (undefined as ProductType | undefined),
  });

  const pagedItems = pagedData?.items;
  const products: Product[] = useMemo(() => pagedItems ?? [], [pagedItems]);
  const totalItems = pagedData?.totalItems ?? 0;
  const totalPages = pagedData?.totalPages ?? 0;

  const slow = useSlowLoadingNotice(isLoading, 3000);
  const refreshKey = JSON.stringify([
    page,
    selectedCategory,
    searchInput,
    sort,
    typeFilter,
  ]);

  const selectedCategoryName = useMemo(() => {
    if (selectedCategory === ALL_CATEGORIES) return null;
    return (
      categories?.find((category) => category.id === selectedCategory)?.name ??
      selectedCategory
    );
  }, [categories, selectedCategory]);

  const hasActiveFilters =
    searchInput.trim() !== '' ||
    typeFilter !== 'Todos' ||
    selectedCategory !== ALL_CATEGORIES;

  const scrollToProductGrid = useCallback(
    (behavior: ScrollBehavior = resolveScrollBehavior()) => {
      const target =
        document.getElementById('catalogo') ?? document.getElementById('product-grid');
      if (target) {
        const headerHeight =
          document.querySelector('header')?.getBoundingClientRect().height ?? 0;
        const topOffset =
          target.getBoundingClientRect().top + window.scrollY - headerHeight - 12;
        window.scrollTo({
          top: Math.max(0, topOffset),
          behavior,
        });
      }
    },
    [],
  );

  // Measure after the hero is inserted or removed. Never steal focus from the header search.
  const previousQuery = useRef(searchInput);
  useEffect(() => {
    const cleared = previousQuery.current !== '' && searchInput === '';
    previousQuery.current = searchInput;
    if (
      !cleared ||
      !document.getElementById('catalogo')?.contains(document.activeElement)
    )
      return;
    setScrollRequest((value) => value + 1);
  }, [searchInput]);
  useEffect(() => {
    if (scrollRequest === 0) return;
    const frame = window.requestAnimationFrame(() => scrollToProductGrid('instant'));
    return () => window.cancelAnimationFrame(frame);
  }, [scrollRequest, scrollToProductGrid]);

  const buildSearchParams = useCallback(
    (overrides: { cat?: string | null; page?: number | null; q?: string | null }) => {
      const next: Record<string, unknown> = { ...(search ?? {}) };

      if (overrides.cat !== undefined) {
        if (overrides.cat === null) delete next.cat;
        else next.cat = overrides.cat;
      }
      if (overrides.page !== undefined) {
        if (overrides.page === null || overrides.page <= 1) delete next.page;
        else next.page = overrides.page;
      }
      if (overrides.q !== undefined) {
        if (overrides.q === null || overrides.q === '') delete next.q;
        else next.q = overrides.q;
      }

      return next;
    },
    [search],
  );

  function restartPage() {
    setPage(1);
    if (urlPage !== 1)
      void navigate({
        search: buildSearchParams({ page: null }) as never,
        resetScroll: false,
      });
    setScrollRequest((value) => value + 1);
  }

  const handleSelectCategory = useCallback(
    (categoryId: string) => {
      if (categoryId === selectedCategory) return;
      document.getElementById('catalogo')?.focus({ preventScroll: true });
      setSelectedCategory(categoryId);
      setPage(1);
      void navigate({
        search: buildSearchParams({
          cat: categoryId === ALL_CATEGORIES ? null : categoryId,
          page: null,
        }) as never,
        resetScroll: false,
      });
      setScrollRequest((value) => value + 1);
    },
    [buildSearchParams, navigate, selectedCategory],
  );

  const handlePageChange = useCallback(
    (nextPage: number) => {
      setPage(nextPage);
      void navigate({
        search: buildSearchParams({ page: nextPage }) as never,
        resetScroll: false,
      });
      setScrollRequest((value) => value + 1);
    },
    [buildSearchParams, navigate],
  );

  const handleClearFilters = useCallback(() => {
    setTypeFilter('Todos');
    setSelectedCategory(ALL_CATEGORIES);
    setSort('relevance');
    setPage(1);
    void navigate({
      search: buildSearchParams({ cat: null, page: null, q: null }) as never,
      resetScroll: false,
    });
    document
      .querySelector<HTMLButtonElement>('#catalogo fieldset button')
      ?.focus({ preventScroll: true });
    setScrollRequest((value) => value + 1);
  }, [buildSearchParams, navigate]);

  const handleAddToCart = useCallback(
    async (product: Product) => {
      if (resolveProductAvailability(product) === 'out-of-stock') return;
      const matchedVariant = product.variants?.find(
        (candidate) =>
          candidate.canBeSold &&
          (candidate.availableStock === undefined || candidate.availableStock > 0),
      );

      const variantId = matchedVariant?.id ?? product.variants?.[0]?.id ?? product.id;
      const sku = matchedVariant?.sku ?? product.variants?.[0]?.sku ?? product.id;
      const unitPrice =
        matchedVariant?.price ?? product.variants?.[0]?.price ?? product.price;

      if (!hasActiveSession) {
        addGuestCartItem({
          variantId,
          productId: product.id,
          productName: product.name,
          sku,
          unitPrice,
          currency: product.currency ?? 'COP',
          quantity: 1,
          imageUrl: getProductImageUrl(product),
        });
        trackConversionEvent('add_to_cart', {
          productId: product.id,
          variantId,
          quantity: 1,
          value: unitPrice,
          currency: product.currency ?? 'COP',
        });
        return;
      }

      let activeCartId = cartOrders?.[0]?.id ?? null;
      if (!activeCartId) {
        activeCartId = await createCartMutation.mutateAsync();
      }

      await addCartItemMutation.mutateAsync({
        orderId: activeCartId,
        variantId,
        quantity: 1,
      });

      trackConversionEvent('add_to_cart', {
        productId: product.id,
        variantId,
        quantity: 1,
        value: unitPrice,
        currency: product.currency ?? 'COP',
      });
    },
    [addCartItemMutation, cartOrders, createCartMutation, hasActiveSession],
  );

  return (
    <div className="space-y-3 pt-0 pb-1 sm:space-y-4 sm:pb-2">
      {!hasActiveFilters && page === 1 && (
        <CatalogHero
          onExploreAll={() => {
            document.getElementById('catalogo')?.focus({ preventScroll: true });
            scrollToProductGrid();
          }}
        />
      )}

      <CategoryCircleRail
        categories={categories ?? []}
        selectedCategory={selectedCategory}
        onSelectCategory={handleSelectCategory}
        isLoading={isCategoriesLoading}
      />

      {/* ── 3. Sección completa del catálogo: filtros, grilla y paginación ── */}
      <section
        id="catalogo"
        tabIndex={-1}
        aria-label="Catálogo de productos"
        className="border-border scroll-mt-24 space-y-3 border-t pt-3 sm:pt-4"
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col gap-x-3 gap-y-0.5 sm:flex-row sm:flex-wrap sm:items-baseline">
            <h1 className="text-foreground text-xl font-bold tracking-tight sm:text-2xl">
              Catálogo de Productos
            </h1>
            <p aria-live="polite" className="text-foreground-muted text-xs sm:text-sm">
              {isLoading
                ? slow
                  ? 'Conectando con el servidor…'
                  : 'Buscando productos…'
                : pagedData
                  ? `${totalItems} ${totalItems === 1 ? 'producto publicado' : 'productos publicados'}`
                  : 'Resultados no disponibles'}
            </p>
          </div>
          <CatalogRefresh
            key={refreshKey}
            pending={isFetching}
            failed={isError}
            refresh={() => refetch({ cancelRefetch: false })}
          />
        </div>

        <CatalogFilters
          searchTerm={searchInput}
          typeFilter={typeFilter}
          onTypeFilterChange={(value) => {
            if (value === typeFilter) return;
            setTypeFilter(value);
            restartPage();
          }}
          sort={sort}
          onSortChange={(value) => {
            setSort(value);
            restartPage();
          }}
          categoryId={selectedCategory}
          categories={categories}
          isCategoriesLoading={isCategoriesLoading}
          isCategoriesError={isCategoriesError}
          onRetryCategories={() => refetchCategories()}
          onSelectCategory={handleSelectCategory}
          allCategoriesId={ALL_CATEGORIES}
          selectedCategoryName={selectedCategoryName}
          hasActiveFilters={hasActiveFilters}
          onClearFilters={handleClearFilters}
        />

        {isError && pagedData && (
          <Alert className="border-l-destructive border-l-4">
            <AlertDescription className="text-foreground">
              No se pudo actualizar. Sigues viendo los resultados anteriores. Pulsa
              «Refrescar» para reintentar.
            </AlertDescription>
          </Alert>
        )}
        {isError && !pagedData ? (
          <Alert className="border-l-destructive border-l-4">
            <AlertTitle>Error al cargar el catálogo</AlertTitle>
            <AlertDescription className="text-foreground">
              Comprueba tu conexión y pulsa «Refrescar» para volver a intentarlo.
            </AlertDescription>
          </Alert>
        ) : isLoading ? (
          <div className={PRODUCT_GRID_CLASSES} aria-busy="true" aria-hidden="true">
            {Array.from(
              { length: CATALOG_PAGE_SIZE },
              (_, index) => `catalog-skeleton-${index}`,
            ).map((key) => (
              <div
                key={key}
                className="border-border bg-surface min-w-0 overflow-hidden rounded-xl border"
              >
                <CatalogPlaceholder className="aspect-square w-full" />
                <div className="p-2 sm:px-4 sm:pb-4">
                  <CatalogPlaceholder className="mb-1 h-4 w-1/2 rounded" />
                  <CatalogPlaceholder className="h-10 w-full rounded" />
                  <CatalogPlaceholder className="mt-6 mb-2 h-7 w-3/4 rounded max-[350px]:h-12 min-[420px]:mt-1 sm:mt-3" />
                  <CatalogPlaceholder className="h-10 w-full rounded-lg" />
                </div>
              </div>
            ))}
          </div>
        ) : products.length === 0 ? (
          <StateView
            state="empty"
            title="No se encontraron productos"
            description={
              hasActiveFilters
                ? 'No hay productos que coincidan con los criterios de búsqueda seleccionados.'
                : 'El catálogo no cuenta con productos publicados en este momento.'
            }
            action={
              hasActiveFilters
                ? { label: 'Mostrar todo el catálogo', onClick: handleClearFilters }
                : undefined
            }
          />
        ) : (
          <div id="product-grid" className={PRODUCT_GRID_CLASSES}>
            {products.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                onAddToCart={handleAddToCart}
              />
            ))}
          </div>
        )}

        {!isLoading && products.length > 0 && (
          <CatalogPagination
            page={page}
            totalPages={totalPages}
            totalItems={totalItems}
            onPageChange={handlePageChange}
          />
        )}
      </section>

      {/* ── 4. Franja de garantías institucionales de confianza (Prototipo v2) ── */}
      <CatalogTrustStrip />

      {/* Historial accesible preservado sin contaminar la UI comercial visual */}
      <div className="sr-only">
        <RecentlyViewedCarousel title="Vistos Recientemente por Ti" maxItems={10} />
      </div>
    </div>
  );
}
