import { ArrowRight, Building2, ShoppingBag, X } from 'lucide-react';
import type * as React from 'react';
import { cn } from '../lib/cn';

export type BoundaryPortalTarget = 'corporate' | 'buyer';

export interface BoundaryNoticeCardProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Rol o portal detectado */
  targetPortal: BoundaryPortalTarget;
  /** Nombre del rol detectado (ej. 'Vendedor', 'Logística', 'Supervisión', 'Administrador', 'Comprador') */
  detectedRoleName?: string;
  /** Callback o URL para el salto en 1 clic */
  onJump?: () => void;
  jumpUrl?: string;
  jumpLabel?: string;
  /** Permitir cerrar o descartar el aviso */
  onDismiss?: () => void;
  /** Título y mensaje personalizados opcionales */
  title?: string;
  description?: string;
}

/**
 * Tarjeta de Aviso de Frontera (Boundary Enforcement UX).
 * Se presenta con una micro-animación fluida cuando un usuario intenta acceder por el portal equivocado,
 * ofreciendo un salto directo en 1 clic hacia la estación correspondiente sin frustración.
 */
export function BoundaryNoticeCard({
  targetPortal,
  detectedRoleName,
  onJump,
  jumpUrl,
  jumpLabel,
  onDismiss,
  title,
  description,
  className,
  ...props
}: BoundaryNoticeCardProps) {
  const isCorporateTarget = targetPortal === 'corporate';

  // Configuración predeterminada según la dirección del cruce de frontera
  const defaultTitle = isCorporateTarget
    ? `Cuenta de ${detectedRoleName || 'Operaciones'} detectada`
    : 'Cuenta de Comprador detectada';

  const defaultDescription = isCorporateTarget
    ? `Tus credenciales pertenecen a la estación corporativa de Zentric. Para gestionar inventario, muelle o gobernanza, ingresa por la Consola de Operaciones.`
    : 'Tus credenciales están registradas para compras en el Marketplace. Para ver tu carrito, pedidos y catálogo, ingresa por el Portal de Compradores.';

  const defaultJumpLabel = isCorporateTarget
    ? 'Ir a la Consola Corporativa'
    : 'Ir al Portal de Compradores';

  const resolvedTitle = title || defaultTitle;
  const resolvedDescription = description || defaultDescription;
  const resolvedJumpLabel = jumpLabel || defaultJumpLabel;

  return (
    <div
      role="alert"
      aria-live="polite"
      className={cn(
        'relative overflow-hidden rounded-xl border p-4 shadow-xs transition-all duration-200 sm:p-5',
        isCorporateTarget
          ? 'border-indigo-200/90 bg-indigo-50/70 text-indigo-950 dark:border-indigo-900/60 dark:bg-indigo-950/25 dark:text-indigo-100'
          : 'border-teal-200/90 bg-teal-50/70 text-teal-950 dark:border-teal-900/60 dark:bg-teal-950/25 dark:text-teal-100',
        className,
      )}
      {...props}
    >
      <div className="flex items-start gap-3.5">
        <div
          className={cn(
            'flex size-9 shrink-0 items-center justify-center rounded-lg shadow-2xs',
            isCorporateTarget
              ? 'bg-indigo-600 text-white dark:bg-indigo-500'
              : 'bg-teal-600 text-white dark:bg-teal-500',
          )}
          aria-hidden="true"
        >
          {isCorporateTarget ? (
            <Building2 className="size-4.5" />
          ) : (
            <ShoppingBag className="size-4.5" />
          )}
        </div>

        <div className="min-w-0 flex-1 pr-6">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                'inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase',
                isCorporateTarget
                  ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-300'
                  : 'bg-teal-100 text-teal-700 dark:bg-teal-900/60 dark:text-teal-300',
              )}
            >
              Frontera de Acceso
            </span>
            <span className="text-foreground-muted font-mono text-xs">
              {isCorporateTarget ? 'PORTAL-B2B' : 'PORTAL-B2C'}
            </span>
          </div>

          <h4 className="text-foreground mt-1.5 text-sm font-semibold tracking-tight">
            {resolvedTitle}
          </h4>

          <p className="text-foreground-muted mt-1 text-xs leading-relaxed sm:text-[13px]">
            {resolvedDescription}
          </p>

          <div className="mt-3.5 flex items-center gap-3">
            {jumpUrl ? (
              <a
                href={jumpUrl}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold shadow-xs transition-transform active:scale-[0.98]',
                  isCorporateTarget
                    ? 'bg-indigo-600 text-white hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600'
                    : 'bg-teal-600 text-white hover:bg-teal-700 dark:bg-teal-500 dark:hover:bg-teal-600',
                )}
              >
                <span>{resolvedJumpLabel}</span>
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </a>
            ) : onJump ? (
              <button
                type="button"
                onClick={onJump}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold shadow-xs transition-transform active:scale-[0.98]',
                  isCorporateTarget
                    ? 'bg-indigo-600 text-white hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600'
                    : 'bg-teal-600 text-white hover:bg-teal-700 dark:bg-teal-500 dark:hover:bg-teal-600',
                )}
              >
                <span>{resolvedJumpLabel}</span>
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>

        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Cerrar aviso de frontera"
            className="text-foreground-muted hover:text-foreground hover:bg-surface/50 absolute top-2.5 right-2.5 cursor-pointer rounded-md p-1 transition-colors"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
