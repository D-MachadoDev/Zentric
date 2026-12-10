import { cva, type VariantProps } from 'class-variance-authority';
import type * as React from 'react';
import { cn } from '../lib/cn';

export const inputVariants = cva(
  'border-border/90 bg-surface/90 text-foreground file:text-foreground placeholder:text-foreground-muted hover:border-foreground-muted/50 focus-visible:border-ring focus-visible:ring-ring focus-visible:ring-offset-background disabled:bg-surface-muted/60 disabled:border-border/60 aria-invalid:border-destructive aria-invalid:ring-destructive/30 w-full min-w-0 rounded-md border shadow-xs transition-colors duration-200 outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium focus-visible:ring-2 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:ring-2 md:text-sm',
  {
    variants: {
      density: {
        comfortable: 'h-11 px-3.5 py-2 text-sm',
        compact: 'h-[34px] px-2.5 py-1 text-xs md:text-sm',
      },
      pill: {
        true: 'rounded-full px-5',
        false: 'rounded-md',
      },
    },
    defaultVariants: {
      density: 'comfortable',
      pill: false,
    },
  },
);

export interface InputProps
  extends Omit<React.ComponentProps<'input'>, 'size'>,
    VariantProps<typeof inputVariants> {
  hasError?: boolean;
  pill?: boolean;
}

function Input({
  className,
  type,
  density = 'comfortable',
  pill = false,
  hasError = false,
  'aria-invalid': ariaInvalid,
  ...props
}: InputProps) {
  const isInvalid = ariaInvalid === true || ariaInvalid === 'true' || hasError;

  return (
    <input
      type={type}
      data-slot="input"
      data-density={density}
      data-pill={pill ? 'true' : undefined}
      aria-invalid={isInvalid ? 'true' : undefined}
      className={cn(inputVariants({ density, pill }), className)}
      {...props}
    />
  );
}

export { Input };
