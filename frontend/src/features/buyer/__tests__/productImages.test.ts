import { beforeEach, describe, expect, it } from 'vitest';
import { ProductStatus, ProductType } from '../../../core';
import {
  getProductImageUrl,
  getProductImageUrls,
  getRecentlyViewedProducts,
  MAX_PRODUCT_PHOTOS,
  saveRecentlyViewedProduct,
} from '../productImages';

describe('productImages', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it('prioritizes seller imageUrls deduped and capped at MAX_PRODUCT_PHOTOS', () => {
    const urls = Array.from(
      { length: MAX_PRODUCT_PHOTOS + 2 },
      (_, i) => `https://cdn.example.com/${i}.png`,
    );
    const result = getProductImageUrls({
      name: 'Cafetera',
      type: ProductType.Physical,
      imageUrls: ['  ', urls[0] ?? '', ...(urls ?? []), 'ftp://invalid'],
    });
    expect(result).toHaveLength(MAX_PRODUCT_PHOTOS);
    expect(result[0]).toBe(urls[0]);
  });

  it('falls back to single seller imageUrl or curated keyword photos', () => {
    expect(
      getProductImageUrls({
        name: 'Monitor',
        type: ProductType.Physical,
        imageUrl: ' https://cdn.example.com/single.jpg ',
      }),
    ).toEqual(['https://cdn.example.com/single.jpg']);

    const curated = [
      'Cafetera Espresso',
      'Freidora Airfryer',
      'Aspiradora Robot',
      'Tenis Running',
      'Morral Urbano',
      'Café Origen',
      'Aceite Oliva',
      'Mancuerna Pro',
      'Bicicleta Spinning',
      'Smart TV OLED',
      'Teclado Mecánico',
      'Mouse Gamer',
      'Laptop Pro',
      'Monitor 4K',
      'Auriculares Studio',
      'Licencia Software',
      'Disco SSD',
      'Servidor Red',
      'Producto Genérico',
    ];
    for (const name of curated) {
      expect(getProductImageUrl({ name, type: ProductType.Physical })).toMatch(/^https:/);
    }
    expect(
      getProductImageUrl({ name: 'Genérico Digital', type: ProductType.Digital }),
    ).toMatch(/^https:/);
  });

  it('persists and retrieves recently viewed products deduped in sessionStorage', () => {
    const p1 = {
      id: 'p1',
      name: 'Uno',
      description: '',
      price: 10,
      currency: 'COP',
      vendorId: 'v1',
      type: ProductType.Digital,
      status: ProductStatus.Published,
      createdAt: '2026-12-20T00:00:00.000Z',
      variants: [],
    };
    const p2 = { ...p1, id: 'p2', name: 'Dos' };

    saveRecentlyViewedProduct(p1);
    saveRecentlyViewedProduct(p2);
    saveRecentlyViewedProduct(p1);

    const list = getRecentlyViewedProducts();
    expect(list.map((p) => p.id)).toEqual(['p1', 'p2']);
  });
});
