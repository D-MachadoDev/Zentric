import { cva, type VariantProps } from 'class-variance-authority';
import type * as React from 'react';
import { cn } from '../lib/cn';

export const textareaVariants = cva(
  'border-border/90 bg-surface/90 text-foreground placeholder:text-foreground-muted hover:border-foreground-muted/50 focus-visible:border-ring focus-visible:ring-ring focus-visible:ring-offset-background disabled:bg-surface-muted/60 disabled:border-border/60 aria-invalid:border-destructive aria-invalid:border-danger aria-invalid:ring-destructive/30 aria-invalid:ring-danger/30 flex field-sizing-content w-full rounded-md border shadow-inner transition-all outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:ring-2 md:text-sm',
  {
    variants: {
      density: {
        comfortable: 'min-h-24 p-3 text-sm leading-relaxed',
        compact: 'min-h-16 p-2 text-xs leading-normal md:text-sm',
      },
    },
    defaultVariants: {
      density: 'comfortable',
    },
  },
);

export interface TextareaProps
  extends React.ComponentProps<'textarea'>,
    VariantProps<typeof textareaVariants> {
  hasError?: boolean;
}

function Textarea({
  className,
  density = 'comfortable',
  hasError = false,
  'aria-invalid': ariaInvalid,
  ...props
}: TextareaProps) {
  const isInvalid = ariaInvalid === true || ariaInvalid === 'true' || hasError;

  return (
    <textarea
      data-slot="textarea"
      data-density={density}
      aria-invalid={isInvalid ? 'true' : undefined}
      className={cn(textareaVariants({ density }), className)}
      {...props}
    />
  );
}

export { Textarea };
