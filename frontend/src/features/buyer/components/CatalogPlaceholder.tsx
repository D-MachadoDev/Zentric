/** Decorative only. The catalog announces loading once for the whole grid. */
export function CatalogPlaceholder({ className }: { className: string }) {
  return (
    <div
      aria-hidden="true"
      className={`bg-foreground/10 motion-safe:animate-pulse ${className}`}
    />
  );
}
