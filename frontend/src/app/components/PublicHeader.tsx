import { Link, useRouterState } from '@tanstack/react-router';
import { LogoWordmark } from '@zentric/ui/logo';
import { ArrowLeft } from 'lucide-react';
import { ThemeToggle } from './ThemeToggle';

/**
 * Cabecera pública unificada, minimalista y libre de distracciones.
 * Presenta exclusivamente el wordmark tipográfico "zentric.", enlace de retorno sutil a la tienda y ThemeToggle.
 * Erradica barras de navegación accesorias o elementos redundantes.
 */
export function PublicHeader() {
  const routerState = useRouterState();
  const currentPath = routerState.location.pathname;

  const isBuyer = currentPath === '/buyer';

  return (
    <header className="border-border/80 bg-surface/90 relative z-20 flex h-14 items-center justify-between border-b px-4 backdrop-blur-md transition-colors sm:h-16 sm:px-8">
      <div className="flex items-center gap-3">
        <Link
          to="/buyer"
          className="flex items-center gap-2.5 transition-opacity hover:opacity-90"
          aria-label="Zentric - Inicio"
        >
          <LogoWordmark className="text-foreground text-2xl font-bold tracking-tight" />
        </Link>
        {!isBuyer && (
          <Link
            to="/buyer"
            className="border-border text-foreground-muted hover:text-foreground ml-2 inline-flex items-center gap-1.5 border-l pl-2 text-xs font-medium transition-colors sm:ml-3 sm:pl-3"
          >
            <ArrowLeft className="size-3.5" />
            <span>Volver a la tienda</span>
          </Link>
        )}
      </div>

      <div className="flex items-center gap-3">
        <ThemeToggle />
      </div>
    </header>
  );
}
