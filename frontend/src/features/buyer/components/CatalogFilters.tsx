import { Search, X } from 'lucide-react';
import { type Category, ProductType } from '../../../core';
import { CategoryChips } from './CategoryChips';

export type CatalogSort = 'relevance' | 'price-asc' | 'price-desc';
export type CatalogTypeFilter = 'Todos' | ProductType;

interface CatalogFiltersProps {
  searchTerm: string;
  onSearchTermChange: (value: string) => void;
  typeFilter: CatalogTypeFilter;
  onTypeFilterChange: (value: CatalogTypeFilter) => void;
  sort: CatalogSort;
  onSortChange: (value: CatalogSort) => void;
  categoryId: string;
  categories: Category[] | undefined;
  isCategoriesLoading: boolean;
  isCategoriesError: boolean;
  onRetryCategories: () => void;
  onSelectCategory: (categoryId: string) => void;
  allCategoriesId: string;
  selectedCategoryName: string | null;
  hasActiveFilters: boolean;
  onClearFilters: () => void;
}

const TYPE_OPTIONS: { value: CatalogTypeFilter; label: string }[] = [
  { value: 'Todos', label: 'Todos' },
  { value: ProductType.Physical, label: 'Físicos' },
  { value: ProductType.Digital, label: 'Digitales' },
];

const SORT_OPTIONS: { value: CatalogSort; label: string }[] = [
  { value: 'relevance', label: 'Mayor Relevancia' },
  { value: 'price-asc', label: 'Precio: Menor a Mayor' },
  { value: 'price-desc', label: 'Precio: Mayor a Menor' },
];

/**
 * Barra abierta minimalista de filtros del catálogo (Réplica fiel de prototypes/buyer-marketplace-v2.html #catalogo):
 * Erradica cajas cerradas y pesadas, ofreciendo chips horizontales suaves y selector de ordenación a la derecha.
 */
export function CatalogFilters({
  searchTerm,
  onSearchTermChange,
  typeFilter,
  onTypeFilterChange,
  sort,
  onSortChange,
  categoryId,
  categories,
  isCategoriesLoading,
  isCategoriesError,
  onRetryCategories,
  onSelectCategory,
  allCategoriesId,
  selectedCategoryName,
  hasActiveFilters,
  onClearFilters,
}: CatalogFiltersProps) {
  return (
    <div className="space-y-4">
      {/* ── Barra Abierta Minimalista (v2 Prototipo) ── */}
      <div className="flex flex-col justify-between gap-3 border-b border-zinc-200 pb-3 sm:flex-row sm:items-center sm:gap-4 sm:pb-4 dark:border-zinc-800">
        {/* Fila 1 móvil / Izquierda desktop: Chips de Tipo + Buscador */}
        <div className="flex min-w-0 flex-1 flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-3">
          {/* Chips Horizontales de Filtro por Tipo */}
          <fieldset
            aria-label="Tipo de producto"
            className="no-scrollbar m-0 flex min-w-0 shrink-0 items-center gap-2 overflow-x-auto scroll-smooth border-0 py-0.5"
          >
            {TYPE_OPTIONS.map((option) => {
              const isSelected = typeFilter === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onTypeFilterChange(option.value)}
                  className={`focus-visible:ring-brand/30 shrink-0 cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:outline-none sm:px-3.5 ${
                    isSelected
                      ? 'bg-brand text-primary-foreground shadow-xs'
                      : 'border-border text-foreground-muted hover:bg-surface-muted hover:text-foreground border font-medium'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </fieldset>

          {/* Buscador de catálogo inline (ancho completo en móvil, compacto en desktop) */}
          <div className="relative w-full flex-1 sm:max-w-xs">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchTerm}
              onChange={(event) => onSearchTermChange(event.target.value)}
              aria-label="Buscar por nombre o especificación"
              placeholder="Buscar por nombre o especificación..."
              className="border-border bg-surface-muted text-foreground placeholder:text-foreground-muted focus-visible:border-brand focus-visible:ring-brand/25 h-8 w-full rounded-full border pr-8 pl-8 text-xs transition-colors focus-visible:ring-2 focus-visible:outline-none sm:h-9"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => onSearchTermChange('')}
                aria-label="Limpiar búsqueda"
                className="text-foreground-muted hover:text-foreground focus-visible:ring-brand/30 absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded-full p-0.5 transition-colors focus-visible:ring-2 focus-visible:outline-none"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Selector de ordenación a la derecha (con appearance-none y chevron sobrio) */}
        <div className="flex shrink-0 items-center justify-between gap-2 pt-0.5 text-xs sm:justify-end sm:pt-0">
          <label htmlFor="catalog-sort" className="font-medium text-zinc-500">
            Ordenar:
          </label>
          <div className="relative">
            <select
              id="catalog-sort"
              aria-label="Ordenar por"
              value={sort}
              onChange={(event) => onSortChange(event.target.value as CatalogSort)}
              className="border-border bg-surface text-foreground focus-visible:border-brand focus-visible:ring-brand/25 h-8 cursor-pointer appearance-none rounded-md border pr-7 pl-2.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none sm:h-9"
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2 text-zinc-400">
              <svg
                className="h-3.5 w-3.5"
                viewBox="0 0 20 20"
                fill="currentColor"
                aria-hidden="true"
                focusable="false"
              >
                <path
                  fillRule="evenodd"
                  d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z"
                  clipRule="evenodd"
                />
              </svg>
            </div>
          </div>
        </div>
      </div>

      {/* Chips de Categorías del Backend (Preservados para lectores de pantalla sin contaminar la UI visual minimalista) */}
      <div className="sr-only">
        <CategoryChips
          categories={categories}
          isLoading={isCategoriesLoading}
          isError={isCategoriesError}
          onRetry={onRetryCategories}
          selectedId={categoryId}
          allId={allCategoriesId}
          onSelect={onSelectCategory}
        />
      </div>

      {/* Indicadores de Filtros Activos y Limpieza */}
      {hasActiveFilters && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-zinc-400">Filtros activos:</span>
            {selectedCategoryName && (
              <span className="rounded-full border border-zinc-200 bg-zinc-100 px-2.5 py-0.5 text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
                Categoría: {selectedCategoryName}
              </span>
            )}
            {typeFilter !== 'Todos' && (
              <span className="rounded-full border border-zinc-200 bg-zinc-100 px-2.5 py-0.5 text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
                Tipo: {typeFilter === ProductType.Physical ? 'Físicos' : 'Digitales'}
              </span>
            )}
            {searchTerm.trim() !== '' && (
              <span className="rounded-full border border-zinc-200 bg-zinc-100 px-2.5 py-0.5 text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
                «{searchTerm.trim()}»
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClearFilters}
            className="text-foreground-muted hover:text-danger focus-visible:ring-brand/30 inline-flex cursor-pointer items-center gap-1 rounded-sm text-xs transition-colors focus-visible:ring-2 focus-visible:outline-none"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Limpiar filtros
          </button>
        </div>
      )}
    </div>
  );
}
