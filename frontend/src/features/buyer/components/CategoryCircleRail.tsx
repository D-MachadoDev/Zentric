import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Category } from '../../../core';
import { CatalogPlaceholder } from './CatalogPlaceholder';

export interface CategoryCircleRailProps {
  categories: Category[];
  selectedCategory?: string;
  onSelectCategory: (categoryId: string) => void;
  isLoading?: boolean;
}

export function CategoryCircleRail({
  categories,
  selectedCategory,
  onSelectCategory,
  isLoading,
}: CategoryCircleRailProps) {
  const rail = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState(false);
  useEffect(() => {
    const element = rail.current;
    if (
      isLoading ||
      !categories.length ||
      !element ||
      typeof ResizeObserver === 'undefined'
    )
      return;
    const observer = new ResizeObserver(() =>
      setOverflow(element.scrollWidth > element.clientWidth),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [categories, isLoading]);
  if (isLoading)
    return (
      <div aria-hidden="true" className="py-2">
        <div className="flex min-h-6 items-center">
          <CatalogPlaceholder className="h-5 w-44 rounded" />
        </div>
        <div className="mt-1 flex gap-2 overflow-hidden p-1 pb-3 lg:pb-1">
          {Array.from({ length: 10 }, (_, i) => `category-${i}`).map((key) => (
            <div
              key={key}
              data-testid="category-circle-skeleton"
              className="w-32 shrink-0"
            >
              <CatalogPlaceholder className="h-11 rounded-lg" />
            </div>
          ))}
        </div>
      </div>
    );
  if (!categories.length) return null;
  const count = categories.every((c) => c.productCount != null)
    ? categories.reduce((sum, c) => sum + (c.productCount ?? 0), 0)
    : null;
  const control =
    'bg-surface border-border grid size-9 cursor-pointer place-items-center rounded-lg border hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-brand';
  return (
    <section aria-label="Explorar por Categorías" className="py-2">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-bold tracking-tight">Categorías Principales</h2>
        {count !== null && (
          <span className="text-foreground-muted text-xs">
            {count} {count === 1 ? 'referencia' : 'referencias'}
          </span>
        )}
        {selectedCategory && selectedCategory !== 'all' && (
          <button
            type="button"
            onClick={() => onSelectCategory('all')}
            className="focus-visible:outline-brand min-h-9 cursor-pointer text-sm underline focus-visible:outline-2"
          >
            Ver todas
          </button>
        )}
        {categories.length >= 5 && (
          <div className={overflow ? 'ml-auto hidden gap-2 lg:flex' : 'hidden'}>
            <button
              type="button"
              aria-label="Desplazar categorías a la izquierda"
              className={control}
              onClick={() => rail.current?.scrollBy({ left: -240 })}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              aria-label="Desplazar categorías a la derecha"
              className={control}
              onClick={() => rail.current?.scrollBy({ left: 240 })}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>
      <div ref={rail} className="mt-1 flex gap-2 overflow-x-auto p-1">
        {categories.map((cat) => {
          const selected = cat.id === selectedCategory;
          return (
            <button
              key={cat.id}
              type="button"
              aria-pressed={selected}
              onClick={() => onSelectCategory(selected ? 'all' : cat.id)}
              className={`focus-visible:outline-brand relative flex min-h-11 shrink-0 grow cursor-pointer items-center justify-between gap-4 rounded-lg border px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 ${selected ? 'border-brand bg-brand text-primary-foreground' : 'bg-surface border-border hover:border-brand'}`}
            >
              <span className="whitespace-nowrap">
                <span className="sr-only">Filtrar por categoría</span> {cat.name}
              </span>
              {cat.productCount != null && (
                <>
                  {' '}
                  <span className="text-xs tabular-nums">{cat.productCount}</span>
                </>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
