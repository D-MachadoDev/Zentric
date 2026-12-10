import type { HTMLAttributes } from 'react';
import { cn } from '../lib/cn';

/**
 * LogoWordmark: marca oficial tipográfica "zentric.", en minúsculas
 * con punto final en acento vibrante teal.
 */
export function LogoWordmark({ className, ...props }: LogoWordmarkProps) {
  return (
    <span
      className={cn(
        'text-foreground inline-flex items-baseline font-bold tracking-tight select-none',
        className,
      )}
      data-testid="logo-wordmark"
      {...props}
    >
      <span>zentric</span>
      <span
        className="font-extrabold text-teal-600 dark:text-teal-400"
        aria-hidden="true"
      >
        .
      </span>
    </span>
  );
}

export type LogoWordmarkProps = HTMLAttributes<HTMLSpanElement>;
