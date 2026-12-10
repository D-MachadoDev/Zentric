import type { createRouter } from '@tanstack/react-router';
import { appServices } from '../providers/appServices';
import { RouteErrorComponent } from './RouteErrorComponent';
import { routeTree } from './routeTree';

/**
 * Opciones compartidas del router.
 *
 * En producción y en pruebas unitarias se aplican las MISMAS opciones, garantizando
 * que el contexto de dependencias y el tratamiento de errores 403 / 404 sean idénticos.
 */
export const routerOptions = {
  routeTree,
  context: {
    session: appServices.session,
    sessionPort: appServices.session,
    api: appServices.api,
    apiPort: appServices.api,
  },
  defaultPreload: 'intent',
  defaultNotFoundComponent: () => (
    <main className="text-foreground grid place-items-center gap-4 p-12 text-center">
      <div className="border-border bg-surface max-w-md space-y-3 rounded-xl border p-8 shadow-xl">
        <span className="text-warning font-mono text-sm font-semibold">404</span>
        <h1 className="text-2xl font-semibold">Página no encontrada</h1>
        <p className="text-foreground-muted text-sm">
          La ruta solicitada no existe en la consola.
        </p>
      </div>
    </main>
  ),
  defaultErrorComponent: RouteErrorComponent,
} satisfies Parameters<typeof createRouter>[0];
