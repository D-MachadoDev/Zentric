import { Button } from '../atoms/Button';

export type PageSlot = number | 'gap';

export function buildPageWindow(current: number, total: number): PageSlot[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, index) => index + 1);
  }
  const visible = new Set<number>([1, total, current - 1, current, current + 1]);
  const pages = [...visible]
    .filter((page) => page >= 1 && page <= total)
    .sort((a, b) => a - b);
  const slots: PageSlot[] = [];
  let previous = 0;
  for (const page of pages) {
    if (previous !== 0 && page - previous > 1) {
      slots.push('gap');
    }
    slots.push(page);
    previous = page;
  }
  return slots;
}

export interface PaginationProps {
  currentPage?: number;
  /** Alias for currentPage */
  page?: number;
  totalPages: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  /** Singular/plural label for total item count (default: 'elementos') */
  itemLabel?: string;
  /** Accessible label for the nav element (default: 'Paginación') */
  ariaLabel?: string;
  className?: string;
}

export function Pagination({
  currentPage,
  page,
  totalPages,
  totalItems,
  onPageChange,
  itemLabel = 'elementos',
  ariaLabel = 'Paginación',
  className,
}: PaginationProps) {
  const activePage = currentPage ?? page ?? 1;

  if (totalPages <= 1) return null;

  let gapOrdinal = 0;
  const slots = buildPageWindow(activePage, totalPages).map((slot) => ({
    slot,
    key: slot === 'gap' ? `gap-${gapOrdinal++}` : `page-${slot}`,
  }));

  return (
    <nav
      aria-label={ariaLabel}
      className={`border-border flex flex-col gap-4 border-t pt-5 sm:flex-row sm:items-center sm:justify-between ${className ?? ''}`}
    >
      <p className="text-foreground-muted text-xs tabular-nums" aria-live="polite">
        Página <span className="text-foreground font-semibold">{activePage}</span> de{' '}
        <span className="text-foreground font-semibold">{totalPages}</span>
        <span aria-hidden="true"> · </span>
        <span className="text-foreground">{totalItems}</span> {itemLabel}
      </p>

      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          variant="outline"
          size="sm"
          pill
          onClick={() => onPageChange(activePage - 1)}
          disabled={activePage <= 1}
          className="text-foreground-muted hover:text-foreground"
        >
          Anterior
        </Button>

        <ul className="flex flex-wrap items-center gap-1">
          {slots.map(({ slot, key }) =>
            slot === 'gap' ? (
              <li
                key={key}
                aria-hidden="true"
                className="text-foreground-subtle px-1 text-xs"
              >
                …
              </li>
            ) : (
              <li key={key}>
                <button
                  type="button"
                  onClick={() => onPageChange(slot)}
                  aria-label={`Ir a la página ${slot}`}
                  aria-current={slot === activePage ? 'page' : undefined}
                  className={`h-8 min-w-8 rounded-full px-2 text-xs font-medium tabular-nums transition-colors ${
                    slot === activePage
                      ? 'bg-brand text-primary-foreground font-semibold'
                      : 'text-foreground-muted hover:bg-surface-muted hover:text-foreground'
                  }`}
                >
                  {slot}
                </button>
              </li>
            ),
          )}
        </ul>

        <Button
          variant="outline"
          size="sm"
          pill
          onClick={() => onPageChange(activePage + 1)}
          disabled={activePage >= totalPages}
          className="text-foreground-muted hover:text-foreground"
        >
          Siguiente
        </Button>
      </div>
    </nav>
  );
}
