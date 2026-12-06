import { cva, type VariantProps } from 'class-variance-authority';
import type * as React from 'react';
import { cn } from '../lib/cn';

/**
 * Insignia de estado semántico del dominio (Frontend-Design-System sección 3 y sección 5.3).
 *
 * El color jamás actúa como único portador de significado (WCAG AA). Por ello,
 * exige obligatoriamente punto cromático (6px) como refuerzo visual y rótulo
 * textual explícito en español.
 */
const statusBadgeVariants = cva(
  'inline-flex h-5.5 w-fit shrink-0 items-center gap-1.5 overflow-hidden rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap shadow-xs transition-colors',
  {
    variants: {
      tone: {
        neutral: 'border-border/80 bg-surface-muted text-foreground/80',
        info: 'border-info/30 bg-info/15 text-info',
        warning: 'border-warning/30 bg-warning/15 text-warning',
        success: 'border-success/30 bg-success/15 text-success',
        danger: 'border-destructive/30 bg-destructive/15 text-destructive',
        sale: 'border-accent-burgundy/30 bg-accent-burgundy/15 text-accent-burgundy',
        gold: 'border-accent-gold/40 bg-accent-gold/20 text-accent-gold',
      },
    },
    defaultVariants: {
      tone: 'neutral',
    },
  },
);

export type StatusTone =
  | 'neutral'
  | 'info'
  | 'warning'
  | 'success'
  | 'danger'
  | 'sale'
  | 'gold';

const dotByTone: Record<StatusTone, string> = {
  neutral: 'bg-foreground/40',
  info: 'bg-info',
  warning: 'bg-warning',
  success: 'bg-success',
  danger: 'bg-destructive',
  sale: 'bg-accent-burgundy',
  gold: 'bg-accent-gold',
};

export interface StatusBadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof statusBadgeVariants> {
  tone?: StatusTone | null;
  children: React.ReactNode;
  className?: string;
}

function StatusBadge({
  tone = 'neutral',
  children,
  className,
  ...props
}: StatusBadgeProps) {
  const activeTone: StatusTone = tone ?? 'neutral';

  return (
    <span
      data-slot="status-badge"
      data-tone={activeTone}
      className={cn(statusBadgeVariants({ tone: activeTone }), className)}
      {...props}
    >
      <span
        aria-hidden="true"
        className={cn('size-1.5 shrink-0 rounded-full', dotByTone[activeTone])}
      />
      {children}
    </span>
  );
}

export { StatusBadge, statusBadgeVariants };
