import { type Product, ProductType } from '../../../core';

/**
 * Estado comercial con el que la vitrina del comprador comunica disponibilidad.
 *
 * La disponibilidad considera todas las variantes vendibles, incluso digitales. El umbral de escasez se
 * define una sola vez para que la grilla y el carrusel no cuenten distinto.
 */
export type ProductAvailability = 'digital' | 'in-stock' | 'low-stock' | 'out-of-stock';

const LOW_STOCK_THRESHOLD = 5;

export function resolveProductAvailability(product: Product): ProductAvailability {
  const variants = product.variants ?? [];
  const sellable = variants.filter(
    (variant) =>
      variant.canBeSold &&
      (variant.availableStock === undefined || variant.availableStock > 0),
  );
  if (variants.length > 0 && sellable.length === 0) return 'out-of-stock';
  if (product.type === ProductType.Digital) return 'digital';
  if (
    sellable.some(
      (variant) =>
        variant.availableStock === undefined ||
        variant.availableStock > LOW_STOCK_THRESHOLD,
    )
  )
    return 'in-stock';
  if (sellable.length > 0) return 'low-stock';

  return 'in-stock';
}

/** Etiqueta del tipo de producto tal como la lee el comprador. */
export function formatProductType(type: ProductType): string {
  return type === ProductType.Physical ? 'Físico' : 'Digital';
}

export function formatVariantCount(count: number): string {
  return count === 1 ? '1 variante' : `${count} variantes`;
}

/**
 * SKU de la primera variante (el identificador util para stock y carrito es el
 * de la VARIANTE, no el del producto — riesgo F). Se muestra en Geist Mono
 * con `tabular-nums` porque es un codigo legible literal, no una cifra.
 */
export function resolvePrimarySku(product: Product): string | null {
  return product.variants?.[0]?.sku ?? null;
}
