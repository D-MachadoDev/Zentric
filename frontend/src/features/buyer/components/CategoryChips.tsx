import { Button, Skeleton } from '@zentric/ui';
import { AlertCircle, Tags } from 'lucide-react';
import type { Category } from '../../../core';

interface CategoryChipsProps {
  categories: Category[] | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  selectedId: string;
  /** Id centinela que representa "sin filtro de categoria". */
  allId: string;
  onSelect: (categoryId: string) => void;
}

const CHIP_BASE =
  'inline-flex shrink-0 items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand';

/**
 * Chips de categoria alimentados por `GET api/catalog/categories` (S1).
 *
 * Fuente unica: el backend solo devuelve categorias con al menos un producto
 * publicado, asi que la UI no filtra, no completa ni inventa categorias. Los
 * estados de carga, vacio y error dicen la verdad en pantalla.
 */
export function CategoryChips({
  categories,
  isLoading,
  isError,
  onRetry,
  selectedId,
  allId,
  onSelect,
}: CategoryChipsProps) {
  const available = categories ?? [];
  const hasCategories = available.length > 0;

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center gap-2">
        <Tags className="text-foreground-subtle h-3.5 w-3.5" aria-hidden="true" />
        <span className="text-foreground-muted text-xs font-semibold tracking-wider uppercase">
          Categorías
        </span>
      </div>

      <fieldset
        aria-label="Categorías de productos"
        aria-busy={isLoading}
        className="relative -mx-1 flex min-w-0 scrollbar-none items-center gap-2 overflow-x-auto border-0 px-1 pb-1"
      >
        {isLoading && !categories ? (
          Array.from({ length: 5 }, (_, index) => `category-chip-skeleton-${index}`).map(
            (key) => <Skeleton key={key} className="h-8 w-28 shrink-0 rounded-full" />,
          )
        ) : (
          <>
            <button
              type="button"
              onClick={() => onSelect(allId)}
              aria-pressed={selectedId === allId}
              className={`${CHIP_BASE} ${
                selectedId === allId
                  ? 'border-brand bg-brand text-primary-foreground font-semibold'
                  : 'border-border bg-surface text-foreground-muted hover:border-brand/40 hover:bg-surface-muted hover:text-foreground'
              }`}
            >
              Todas las categorías
            </button>

            {available.map((category) => {
              const isActive = selectedId === category.id;
              return (
                <button
                  key={category.id}
                  type="button"
                  onClick={() => onSelect(category.id)}
                  aria-pressed={isActive}
                  className={`${CHIP_BASE} ${
                    isActive
                      ? 'border-brand bg-brand text-primary-foreground font-semibold'
                      : 'border-border bg-surface text-foreground-muted hover:border-brand/40 hover:bg-surface-muted hover:text-foreground'
                  }`}
                >
                  <span>{category.name}</span>
                  <span className="sr-only">, {category.productCount} productos</span>
                  <span
                    aria-hidden="true"
                    className={`rounded-full px-2 py-0.5 text-xs font-medium tabular-nums ${
                      isActive
                        ? 'bg-primary-foreground/20 text-primary-foreground'
                        : 'bg-surface-muted text-foreground-muted'
                    }`}
                  >
                    {category.productCount}
                  </span>
                </button>
              );
            })}
          </>
        )}
      </fieldset>

      {isError && (
        <div
          role="status"
          className="text-warning flex flex-wrap items-center gap-2 text-xs"
        >
          <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
          <span>No pudimos cargar las categorías</span>
          <Button
            variant="ghost"
            size="sm"
            onClick={onRetry}
            className="h-6 px-2 text-xs"
          >
            Reintentar
          </Button>
        </div>
      )}

      {!isLoading && !isError && !hasCategories && (
        <p className="text-foreground-muted text-xs">
          Aún no hay categorías publicadas: en cuanto un vendedor publique, aparecerán
          aquí.
        </p>
      )}
    </div>
  );
}
