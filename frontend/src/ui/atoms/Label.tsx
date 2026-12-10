import { Label as LabelPrimitive } from 'radix-ui';
import type * as React from 'react';
import { cn } from '../lib/cn';

export interface LabelProps extends React.ComponentProps<typeof LabelPrimitive.Root> {
  required?: boolean;
  optional?: boolean;
  optionalText?: string;
}

function Label({
  className,
  children,
  required = false,
  optional = false,
  optionalText = '(Opcional)',
  ...props
}: LabelProps) {
  return (
    <LabelPrimitive.Root
      data-slot="label"
      className={cn(
        'text-foreground flex cursor-pointer items-center gap-1.5 text-sm leading-none font-medium select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50',
        className,
      )}
      {...props}
    >
      {children}
      {required && (
        <span
          data-slot="label-required"
          className="text-danger ml-0.5 font-bold"
          aria-hidden="true"
        >
          *
        </span>
      )}
      {optional && (
        <span
          data-slot="label-optional"
          className="text-caption text-foreground-muted ml-1 font-normal"
          aria-hidden="true"
        >
          {optionalText}
        </span>
      )}
    </LabelPrimitive.Root>
  );
}

export { Label };
