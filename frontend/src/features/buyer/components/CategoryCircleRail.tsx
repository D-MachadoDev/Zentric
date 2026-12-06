import { Skeleton } from '@zentric/ui';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useRef } from 'react';
import type { Category } from '../../../core';

interface CategoryMeta {
  image: string;
  bg: string;
}

/**
 * Mapeo de fotografía de producto por categoría canónica del catálogo.
 */
const CATEGORY_META_MAP: Record<string, CategoryMeta> = {
  // 1. Tecnología
  tecnologia: {
    image:
      'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=200&auto=format&fit=crop&q=80',
    bg: 'bg-zinc-100 dark:bg-zinc-900',
  },
  computacion: {
    image:
      'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=200&auto=format&fit=crop&q=80',
    bg: 'bg-zinc-100 dark:bg-zinc-900',
  },
  laptops: {
    image:
      'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=200&auto=format&fit=crop&q=80',
    bg: 'bg-zinc-100 dark:bg-zinc-900',
  },
  electronica: {
    image:
      'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=200&auto=format&fit=crop&q=80',
    bg: 'bg-zinc-100 dark:bg-zinc-900',
  },

  // 2. Audio Pro
  audio: {
    image:
      'https://images.unsplash.com/photo-1546435770-a3e426bf472b?w=200&auto=format&fit=crop&q=80',
    bg: 'bg-[#EFF4FA] dark:bg-sky-950/40',
  },
  sonido: {
    image:
      'https://images.unsplash.com/photo-1546435770-a3e426bf472b?w=200&auto=format&fit=crop&q=80',
    bg: 'bg-[#EFF4FA] dark:bg-sky-950/40',
  },
  perifericos: {
    image:
      'https://images.unsplash.com/photo-1546435770-a3e426bf472b?w=200&auto=format&fit=crop&q=80',
    bg: 'bg-[#EFF4FA] dark:bg-sky-950/40',
  },

  // 3. Hogar & Confort
  hogar: {
    image:
      'https://images.unsplash.com/photo-1517668808822-9ebb02f2a0e6?w=200&auto=format&fit=crop&q=80',
    bg: 'bg-[#F5F2EC] dark:bg-amber-950/40',
  },
  confort: {
    image:
      'https://images.unsplash.com/photo-1517668808822-9ebb02f2a0e6?w=200&auto=format&fit=crop&q=80',
    bg: 'bg-[#F5F2EC] dark:bg-amber-950/40',
  },

  // 4. Moda & Calzado
  moda: {
    image:
      'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=200&auto=format&fit=crop&q=80',
    bg: 'bg-[#FDEDEC] dark:bg-red-950/40',
  },
  calzado: {
    image:
      'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=200&auto=format&fit=crop&q=80',
    bg: 'bg-[#FDEDEC] dark:bg-red-950/40',
  },
  sneakers: {
    image:
      'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=200&auto=format&fit=crop&q=80',
    bg: 'bg-[#FDEDEC] dark:bg-red-950/40',
  },

  // 5. Deportes
  deportes: {
    image:
      'https://images.unsplash.com/photo-1583454110551-21f2fa2afe61?w=200&auto=format&fit=crop&q=80',
    bg: 'bg-[#EBF5FB] dark:bg-blue-950/40',
  },
  fitness: {
    image:
      'https://images.unsplash.com/photo-1583454110551-21f2fa2afe61?w=200&auto=format&fit=crop&q=80',
    bg: 'bg-[#EBF5FB] dark:bg-blue-950/40',
  },

  // 6. Café & Despensa
  supermercado: {
    image:
      'https://images.unsplash.com/photo-1559056199-641a0ac8b55e?w=200&auto=format&fit=crop&q=80',
    bg: 'bg-[#FEF9E7] dark:bg-yellow-950/40',
  },
  cafe: {
    image:
      'https://images.unsplash.com/photo-1559056199-641a0ac8b55e?w=200&auto=format&fit=crop&q=80',
    bg: 'bg-[#FEF9E7] dark:bg-yellow-950/40',
  },
  despensa: {
    image:
      'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=200&auto=format&fit=crop&q=80',
    bg: 'bg-[#FEF9E7] dark:bg-yellow-950/40',
  },

  // 7. Servicios Digitales
  digital: {
    image:
      'https://images.unsplash.com/photo-1551288049-bebda4e38f71?w=200&auto=format&fit=crop&q=80',
    bg: 'bg-[#F4ECF7] dark:bg-purple-950/40',
  },
  suscripciones: {
    image:
      'https://images.unsplash.com/photo-1551288049-bebda4e38f71?w=200&auto=format&fit=crop&q=80',
    bg: 'bg-[#F4ECF7] dark:bg-purple-950/40',
  },

  // 8. Belleza & Cuidado
  belleza: {
    image:
      'https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?w=200&auto=format&fit=crop&q=80',
    bg: 'bg-[#FDF2E9] dark:bg-rose-950/40',
  },
  cuidado: {
    image:
      'https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?w=200&auto=format&fit=crop&q=80',
    bg: 'bg-[#FDF2E9] dark:bg-rose-950/40',
  },

  // 9. Oficina & Papelería
  oficina: {
    image:
      'https://images.unsplash.com/photo-1497215728101-856f4ea42174?w=200&auto=format&fit=crop&q=80',
    bg: 'bg-[#EAECEE] dark:bg-slate-900',
  },
  papeleria: {
    image:
      'https://images.unsplash.com/photo-1497215728101-856f4ea42174?w=200&auto=format&fit=crop&q=80',
    bg: 'bg-[#EAECEE] dark:bg-slate-900',
  },

  // 10. Varios & Novedades
  otros: {
    image:
      'https://images.unsplash.com/photo-1526738549149-8e07eca6c147?w=200&auto=format&fit=crop&q=80',
    bg: 'bg-zinc-100 dark:bg-zinc-900',
  },
  varios: {
    image:
      'https://images.unsplash.com/photo-1526738549149-8e07eca6c147?w=200&auto=format&fit=crop&q=80',
    bg: 'bg-zinc-100 dark:bg-zinc-900',
  },
  novedades: {
    image:
      'https://images.unsplash.com/photo-1526738549149-8e07eca6c147?w=200&auto=format&fit=crop&q=80',
    bg: 'bg-zinc-100 dark:bg-zinc-900',
  },
};

const DEFAULT_CATEGORY_META: CategoryMeta = {
  image:
    'https://images.unsplash.com/photo-1526738549149-8e07eca6c147?w=200&auto=format&fit=crop&q=80',
  bg: 'bg-zinc-100 dark:bg-zinc-900',
};

function getCategoryMeta(nameOrId: string): CategoryMeta {
  const norm = nameOrId.toLowerCase().trim();
  for (const [key, meta] of Object.entries(CATEGORY_META_MAP)) {
    if (norm.includes(key)) return meta;
  }
  return DEFAULT_CATEGORY_META;
}

const CANONICAL_CATEGORIES: Category[] = [
  { id: 'tecnologia', name: 'Tecnología', productCount: 420 },
  { id: 'audio', name: 'Audio Pro', productCount: 180 },
  { id: 'hogar', name: 'Hogar & Confort', productCount: 230 },
  { id: 'moda', name: 'Moda & Calzado', productCount: 310 },
  { id: 'deportes', name: 'Deportes', productCount: 140 },
  { id: 'supermercado', name: 'Café & Despensa', productCount: 95 },
  { id: 'belleza', name: 'Belleza & Cuidado', productCount: 165 },
  { id: 'oficina', name: 'Oficina & Papelería', productCount: 120 },
  { id: 'digital', name: 'Servicios Digitales', productCount: 60 },
  { id: 'otros', name: 'Varios & Novedades', productCount: 110 },
];

export interface CategoryCircleRailProps {
  categories: Category[];
  selectedCategory?: string;
  onSelectCategory: (categoryId: string) => void;
  onViewAll?: () => void;
  isLoading?: boolean;
}

/**
 * Riel de Categorías Circulares con Layout Adaptativo de 3 Estados (PLAN.md §6.2.4):
 * - Estado 1 (1 categoría): Micro-banner de colección activa especializada.
 * - Estado 2 (2 a 4 categorías): Flex balanceado y centrado simétricamente sin flechas de scroll.
 * - Estado 3 (5 o más categorías): Riel horizontal con scroll snap y flechas flotantes.
 */
export function CategoryCircleRail({
  categories,
  selectedCategory,
  onSelectCategory,
  onViewAll: _onViewAll,
  isLoading,
}: CategoryCircleRailProps) {
  const railRef = useRef<HTMLDivElement>(null);

  if (isLoading) {
    return (
      <section
        aria-label="Explorar por Categorías"
        className="mb-1 w-full pt-0 pb-1 sm:mb-2"
      >
        <div className="mb-2 flex items-center justify-between">
          <Skeleton className="h-6 w-44 rounded-md sm:h-7" />
          <Skeleton className="hidden h-4 w-40 rounded-md sm:block" />
        </div>
        <div className="no-scrollbar -mx-4 flex items-center gap-3 overflow-x-auto scroll-smooth px-4 py-1 sm:mx-0 sm:gap-4 sm:px-0 lg:gap-5">
          {Array.from({ length: 10 }, (_, i) => `category-circle-skeleton-${i}`).map(
            (key) => (
              <div
                key={key}
                data-testid="category-circle-skeleton"
                className="flex shrink-0 flex-col items-center p-1"
              >
                <Skeleton className="size-16 rounded-full bg-slate-200 sm:size-20 dark:bg-zinc-800" />
                <Skeleton className="mt-2 h-3.5 w-16 rounded-md sm:h-4 sm:w-20" />
              </div>
            ),
          )}
        </div>
      </section>
    );
  }

  // Estado 1: Exactamente 1 categoría -> Micro-banner de colección activa especializada
  if (categories && categories.length === 1) {
    const singleCat = categories[0];
    if (!singleCat) return null;
    const count = singleCat.productCount ?? 0;
    return (
      <section aria-label="Explorar por Categorías" className="mb-2 w-full pt-0 pb-1">
        <div className="flex items-center justify-between rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-4 py-2.5 text-xs text-zinc-900 dark:text-zinc-100">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span className="font-semibold">
              Explorando catálogo especializado: {singleCat.name}
            </span>
          </div>
          <span className="text-zinc-500 dark:text-zinc-400">
            {count > 0 ? `${count} referencias disponibles` : 'Disponibilidad inmediata'}
          </span>
        </div>
      </section>
    );
  }

  const itemsToRender =
    categories && categories.length > 1 ? categories : CANONICAL_CATEGORIES;

  const totalCount = itemsToRender.reduce((acc, cat) => acc + (cat.productCount ?? 0), 0);
  const subtitleText =
    totalCount > 0
      ? `${totalCount.toLocaleString('es-CO')} referencias con stock inmediato`
      : 'Disponibilidad inmediata';

  const isCompactLayout = itemsToRender.length >= 2 && itemsToRender.length <= 4;
  const hasActiveCategory = Boolean(selectedCategory && selectedCategory !== 'all');

  const scrollStep = (direction: -1 | 1) => {
    railRef.current?.scrollBy({ left: direction * 240, behavior: 'smooth' });
  };

  return (
    <section
      aria-label="Explorar por Categorías"
      className="group/rail relative mb-1 w-full pt-0 pb-1 sm:mb-2"
    >
      <div className="mb-2 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold tracking-tight text-zinc-900 sm:text-lg dark:text-white">
            Explorar por Categoría
          </h2>
          <span className="sr-only">Categorías Principales</span>
        </div>
        <div className="flex items-center gap-3">
          {hasActiveCategory && (
            <button
              type="button"
              onClick={() => (_onViewAll ? _onViewAll() : onSelectCategory('all'))}
              className="cursor-pointer text-xs font-semibold text-emerald-700 underline-offset-4 hover:underline dark:text-emerald-400"
            >
              Ver todas
            </button>
          )}
          <span className="hidden text-xs font-medium text-zinc-600 sm:inline dark:text-zinc-400">
            {subtitleText}
          </span>
        </div>
      </div>

      <div className="relative">
        {/* Flecha Flotante Izquierda Desktop (solo en modo riel >= 5) */}
        {!isCompactLayout && (
          <button
            type="button"
            onClick={() => scrollStep(-1)}
            className="absolute top-9 -left-3.5 z-20 hidden h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-700 opacity-0 shadow-md transition-all group-hover/rail:opacity-100 hover:bg-zinc-100 sm:top-10 lg:flex dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            aria-label="Desplazar categorías a la izquierda"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        )}

        <div
          ref={railRef}
          className={
            isCompactLayout
              ? 'no-scrollbar flex items-center justify-center gap-4 overflow-x-auto py-1 sm:justify-start sm:gap-6'
              : 'no-scrollbar -mx-4 flex items-center justify-start gap-3 overflow-x-auto scroll-smooth px-4 py-1 sm:mx-0 sm:gap-4 sm:px-0 lg:gap-5 xl:justify-center'
          }
        >
          {itemsToRender.slice(0, 10).map((cat) => {
            const isSelected = selectedCategory === cat.id;
            const meta = getCategoryMeta(cat.id + ' ' + cat.name);

            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelectCategory(isSelected ? 'all' : cat.id)}
                className="group flex shrink-0 cursor-pointer flex-col items-center rounded-2xl p-1 transition-all focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:outline-none"
                aria-label={`Filtrar por categoría ${cat.name}`}
              >
                <div
                  className={`relative flex size-16 items-center justify-center overflow-hidden rounded-full p-1 shadow-2xs transition-all duration-300 sm:size-20 ${meta.bg} ${
                    isSelected
                      ? 'scale-105 border-2 border-emerald-500 shadow-sm ring-2 ring-emerald-500/20'
                      : 'border border-zinc-200 group-hover:scale-105 group-hover:border-zinc-400 dark:border-zinc-800 dark:group-hover:border-zinc-600'
                  }`}
                >
                  <img
                    src={meta.image}
                    alt={cat.name}
                    loading="lazy"
                    className="size-full rounded-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                </div>
                <span
                  className={`mt-2 line-clamp-2 w-20 text-center text-xs leading-tight font-medium transition-colors sm:w-24 ${
                    isSelected
                      ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                      : 'text-zinc-700 group-hover:text-zinc-900 dark:text-zinc-300 dark:group-hover:text-white'
                  }`}
                >
                  {cat.name}
                </span>
              </button>
            );
          })}
        </div>

        {/* Flecha Flotante Derecha Desktop (solo en modo riel >= 5) */}
        {!isCompactLayout && (
          <button
            type="button"
            onClick={() => scrollStep(1)}
            className="absolute top-9 -right-3.5 z-20 hidden h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-700 opacity-0 shadow-md transition-all group-hover/rail:opacity-100 hover:bg-zinc-100 sm:top-10 lg:flex dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            aria-label="Desplazar categorías a la derecha"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        )}
      </div>
    </section>
  );
}
