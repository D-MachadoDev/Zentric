import { ChevronRight, ShieldCheck } from 'lucide-react';

export interface OfficialStore {
  id: string;
  name: string;
  brandQuery: string;
  badge?: string;
  sector?: string;
  description?: string;
  logoText: string;
  actionText?: string;
}

const DEFAULT_OFFICIAL_STORES: OfficialStore[] = [
  {
    id: 'store-bosch',
    name: 'Bosch Profesional',
    brandQuery: 'Bosch Profesional',
    badge: 'Despacho 24h',
    logoText: 'BOSCH',
  },
  {
    id: 'store-apple',
    name: 'Apple Authorized',
    brandQuery: 'Apple Authorized',
    badge: 'AppleCare Oficial',
    logoText: 'APPLE',
  },
  {
    id: 'store-samsung',
    name: 'Samsung Enterprise',
    brandQuery: 'Samsung Enterprise',
    badge: 'Knox Security',
    logoText: 'SAMSUNG',
  },
  {
    id: 'store-3m',
    name: '3M Seguridad EPP',
    brandQuery: '3M Seguridad EPP',
    badge: 'Certificación ANSI',
    logoText: '3M',
  },
];

export interface OfficialStoresRailProps {
  stores?: OfficialStore[];
  onSelectStore: (storeBrand: string) => void;
  onViewAll?: () => void;
}

/**
 * Riel de Tiendas Oficiales (Carrusel Horizontal Minimalista):
 * Enfoque monocromático y limpio con logos de fabricantes, insignias de verificación
 * y hover sutil, erradicando descripciones largas y tarjetas complejas.
 */
export function OfficialStoresRail({
  stores = DEFAULT_OFFICIAL_STORES,
  onSelectStore,
  onViewAll,
}: OfficialStoresRailProps) {
  return (
    <section
      aria-label="Tiendas oficiales"
      className="border-t border-zinc-200 py-4 sm:py-6 dark:border-zinc-800"
    >
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-foreground text-base font-bold tracking-tight sm:text-lg">
            Tiendas Oficiales en Zentric
          </h2>
          <p className="text-foreground-muted text-[11px] sm:text-xs">
            Marcas y distribuidores autorizados con inventario reservado en bodega
          </p>
        </div>
        {onViewAll && (
          <button
            type="button"
            onClick={onViewAll}
            className="flex cursor-pointer items-center gap-1 text-xs font-semibold text-emerald-600 transition-colors hover:underline dark:text-emerald-400"
          >
            Ver todas
            <ChevronRight className="size-3.5" />
          </button>
        )}
      </div>

      <div className="no-scrollbar flex items-center gap-3 overflow-x-auto py-1 sm:gap-4">
        {stores.map((store) => (
          <button
            key={store.id}
            type="button"
            onClick={() => onSelectStore(store.brandQuery)}
            aria-label={`Ver Catálogo ${store.name}`}
            className="group flex shrink-0 cursor-pointer items-center gap-3 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-left transition-all hover:border-zinc-400 hover:shadow-xs focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:outline-none sm:px-4 sm:py-2.5 dark:border-zinc-800 dark:bg-zinc-900/60 dark:hover:border-zinc-600"
          >
            {/* Logo de Marca Monocromático */}
            <div
              aria-hidden="true"
              className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200/80 bg-zinc-100 text-xs font-bold tracking-wider text-zinc-900 transition-transform group-hover:scale-105 sm:size-10 dark:border-zinc-700/80 dark:bg-zinc-800/80 dark:text-zinc-100"
            >
              {store.logoText}
            </div>

            {/* Nombre y Verificación */}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-xs font-semibold text-zinc-900 transition-colors group-hover:text-emerald-600 sm:text-sm dark:text-zinc-100 dark:group-hover:text-emerald-400">
                  <span className="sr-only">Ver Catálogo </span>
                  {store.name}
                </span>
                <ShieldCheck
                  className="size-3.5 shrink-0 text-emerald-500"
                  aria-label="Verificado"
                />
              </div>
              {store.badge && (
                <span className="block truncate text-[10px] font-medium text-zinc-400 dark:text-zinc-500">
                  {store.badge}
                </span>
              )}
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}
