import { forwardRef, type HTMLAttributes } from 'react';
import { cn } from '../lib/cn';
import { type BrandRole, LogoMark, normalizeRole } from './LogoMark';
import { LogoWordmark } from './LogoWordmark';

/**
 * Logo oficial Zentric: marca puramente tipográfica "zentric." con acento en el punto,
 * sin el isotipo PNG en la cabecera. Soporta showMark opcional para retrocompatibilidad.
 */
export const Logo = forwardRef<HTMLSpanElement, LogoProps>(function Logo(
  { className, showTagline = false, showMark = false, userRole, ...props },
  ref,
) {
  const normalizedRole = userRole ? normalizeRole(userRole) : undefined;
  return (
    <span
      ref={ref}
      data-role={
        normalizedRole && normalizedRole !== 'buyer' ? normalizedRole : undefined
      }
      className={cn('text-foreground inline-flex items-center', className)}
      data-testid="logo"
      {...props}
    >
      {showMark ? (
        <LogoMark userRole={userRole} className="mr-2 size-7 shrink-0" />
      ) : null}
      <span className="flex flex-col leading-none">
        <LogoWordmark className="text-2xl sm:text-[1.75rem]" />
        {showTagline ? (
          <span className="text-foreground/55 mt-1 font-mono text-[0.625rem] tracking-[0.14em] uppercase">
            Sistema Operativo para Comercio
          </span>
        ) : null}
      </span>
    </span>
  );
});

export interface LogoProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'role'> {
  /** Muestra el tagline debajo del nombre de marca. */
  showTagline?: boolean;
  /** Muestra el isotipo PNG opcional para contextos operativos legacy. Por defecto false. */
  showMark?: boolean;
  /** Selecciona la variante de imagen y el acento visual del rol. */
  userRole?: BrandRole | string;
}
