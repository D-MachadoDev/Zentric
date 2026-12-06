import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type Product,
  ProductStatus,
  ProductType,
  setDefaultApi,
  setDefaultSession,
  type ZentricApiPort,
} from '../../../core';
import { MemorySessionAdapter } from '../../../core/session/MemorySessionAdapter';
import { syncGuestFavoritesToBackend } from '../favoritesSync';
import { useFavorite } from '../useFavorite';
import {
  addFavorite,
  clearWishlist,
  getWishlistCount,
  getWishlistItems,
  isProductFavorite,
  removeFavorite,
  subscribeWishlist,
  toggleFavorite,
  WISHLIST_STORAGE_KEY,
} from '../wishlistStorage';

/** Envoltura estable de React Query para los hooks bajo prueba. */
function QueryClientWrapper({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
      }),
  );
  return createElement(QueryClientProvider, { client }, children);
}

describe('Favoritos del comprador — wishlistStorage, useFavorite y favoritesSync', () => {
  beforeEach(() => {
    localStorage.clear();
    clearWishlist();
    setDefaultSession(new MemorySessionAdapter());
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('wishlistStorage — persistencia local y fallback en memoria', () => {
    it('recurre a la memoria cuando localStorage lanza QuotaExceededError al leer o escribir', () => {
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new DOMException('QuotaExceeded', 'QuotaExceededError');
      });
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new DOMException('SecurityError', 'SecurityError');
      });

      expect(addFavorite({ id: 'prod-mem', name: 'En memoria', price: 5000 })).toBe(true);
      expect(getWishlistItems().some((i) => i.productId === 'prod-mem')).toBe(true);
      expect(isProductFavorite('prod-mem')).toBe(true);
      expect(removeFavorite('prod-mem')).toBe(true);
      expect(isProductFavorite('prod-mem')).toBe(false);
    });

    it('tolera JSON corrupto o no-arreglo en localStorage y filtra ítems sin productId', () => {
      localStorage.setItem(WISHLIST_STORAGE_KEY, '{corrupto');
      expect(getWishlistItems()).toEqual([]);

      localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify({ invalido: true }));
      expect(getWishlistItems()).toEqual([]);

      localStorage.setItem(
        WISHLIST_STORAGE_KEY,
        JSON.stringify([{ noId: true }, { productId: 'p-1', price: 'no-num' }]),
      );
      const parsed = getWishlistItems();
      expect(parsed).toHaveLength(1);
      expect(parsed[0]).toMatchObject({
        productId: 'p-1',
        name: 'Producto',
        price: 0,
        currency: 'COP',
      });
    });

    it('evita duplicados, valida identificadores vacíos y notifica suscriptores de forma resiliente', () => {
      const brokenListener = vi.fn(() => {
        throw new Error('Fallo de listener');
      });
      const healthyListener = vi.fn();
      const unsub1 = subscribeWishlist(brokenListener);
      const unsub2 = subscribeWishlist(healthyListener);

      expect(addFavorite({})).toBe(false);
      expect(toggleFavorite({})).toBe(false);
      expect(removeFavorite('')).toBe(false);
      expect(isProductFavorite('')).toBe(false);

      expect(addFavorite({ id: 'p-dup', name: 'Uno', price: 100 })).toBe(true);
      expect(addFavorite({ id: 'p-dup', name: 'Uno', price: 100 })).toBe(false);
      expect(healthyListener).toHaveBeenCalledTimes(1);

      expect(toggleFavorite({ id: 'p-dup' })).toBe(false);
      expect(removeFavorite('p-dup')).toBe(false);
      expect(toggleFavorite({ id: 'p-dup', name: 'Uno' })).toBe(true);

      unsub1();
      unsub2();
    });
  });

  describe('favoritesSync — migración de favoritos al autenticar', () => {
    it('retorna contadores en cero sin invocar la API cuando la lista está vacía', async () => {
      const mockApi: ZentricApiPort = {
        addFavorite: vi.fn().mockResolvedValue({}),
      } as unknown as ZentricApiPort;

      const result = await syncGuestFavoritesToBackend(mockApi);

      expect(result).toEqual({ syncedCount: 0, failedCount: 0 });
      expect(mockApi.addFavorite).not.toHaveBeenCalled();
    });

    it('agrega cada favorito al backend y limpia el almacenamiento local al terminar', async () => {
      addFavorite({ id: 'prod-1', name: 'Producto Uno', price: 1000 });
      addFavorite({ id: 'prod-2', name: 'Producto Dos', price: 2000 });

      const mockApi: ZentricApiPort = {
        addFavorite: vi.fn().mockResolvedValue({}),
      } as unknown as ZentricApiPort;

      const result = await syncGuestFavoritesToBackend(mockApi);

      expect(result).toEqual({ syncedCount: 2, failedCount: 0 });
      expect(mockApi.addFavorite).toHaveBeenCalledTimes(2);
      expect(mockApi.addFavorite).toHaveBeenCalledWith('prod-1');
      expect(mockApi.addFavorite).toHaveBeenCalledWith('prod-2');
      expect(getWishlistCount()).toBe(0);
      expect(getWishlistItems()).toEqual([]);
    });

    it('ignora errores por ítem sin abortar la migración y limpia igualmente', async () => {
      addFavorite({ id: 'prod-ok-1', name: 'Producto OK', price: 1000 });
      addFavorite({ id: 'prod-fail', name: 'Producto Falla', price: 2000 });
      addFavorite({ id: 'prod-ok-2', name: 'Producto OK 2', price: 3000 });

      const mockApi: ZentricApiPort = {
        addFavorite: vi.fn().mockImplementation((productId: string) => {
          if (productId === 'prod-fail') {
            return Promise.reject(new Error('Error de red en addFavorite'));
          }
          return Promise.resolve({});
        }),
      } as unknown as ZentricApiPort;

      const result = await syncGuestFavoritesToBackend(mockApi);

      expect(result).toEqual({ syncedCount: 2, failedCount: 1 });
      expect(mockApi.addFavorite).toHaveBeenCalledTimes(3);
      expect(getWishlistCount()).toBe(0);
    });

    it('guarda la ausencia del método opcional addFavorite y no lanza error', async () => {
      addFavorite({ id: 'prod-1', name: 'Producto Uno', price: 1000 });

      const mockApi = {} as ZentricApiPort;

      const result = await syncGuestFavoritesToBackend(mockApi);

      expect(result).toEqual({ syncedCount: 0, failedCount: 1 });
      expect(getWishlistCount()).toBe(0);
    });
  });

  describe('useFavorite — modo invitado, modo autenticado y producto ausente', () => {
    const sampleProduct: Product = {
      id: 'prod-hook-1',
      name: 'Monitor 4K',
      description: 'IPS',
      price: 1200000,
      currency: 'COP',
      vendorId: 'ven-1',
      type: ProductType.Physical,
      status: ProductStatus.Published,
      variants: [],
      createdAt: '2026-12-04T00:00:00Z',
      imageUrl: 'https://cdn.zentric.co/mon.png',
      category: 'Monitores',
    };

    it('opera sin errores cuando el producto es null o undefined (no-op seguro)', async () => {
      const { result } = renderHook(() => useFavorite(null), {
        wrapper: QueryClientWrapper,
      });

      expect(result.current.isFavorite).toBe(false);
      expect(result.current.isPending).toBe(false);
      await act(async () => {
        await result.current.toggle();
      });
      expect(getWishlistCount()).toBe(0);
    });

    it('en modo invitado usa wishlistStorage y reacciona ante cambios externos por subscribeWishlist', async () => {
      const { result } = renderHook(() => useFavorite(sampleProduct), {
        wrapper: QueryClientWrapper,
      });

      expect(result.current.isFavorite).toBe(false);

      await act(async () => {
        await result.current.toggle();
      });
      expect(result.current.isFavorite).toBe(true);
      expect(isProductFavorite(sampleProduct.id)).toBe(true);

      // Simula cambio externo desde otro componente
      act(() => {
        removeFavorite(sampleProduct.id);
      });
      expect(result.current.isFavorite).toBe(false);
    });

    it('en modo autenticado consulta el backend e invoca addFavorite / removeFavorite', async () => {
      const session = new MemorySessionAdapter();
      session.setAccessToken('jwt-buyer');
      setDefaultSession(session);

      let favoritesOnServer = [] as Array<{
        id: string;
        productId: string;
        productName: string;
        price: number;
        currency: string;
        imageUrl: null;
        availableQuantity: number;
        averageRating: number;
        reviewsCount: number;
        createdAt: string;
      }>;

      const getFavorites = vi.fn(async () => favoritesOnServer);
      const addFavoriteApi = vi.fn(async (productId: string) => {
        const item = {
          id: 'fav-1',
          productId,
          productName: sampleProduct.name,
          price: sampleProduct.price,
          currency: 'COP',
          imageUrl: null,
          availableQuantity: 5,
          averageRating: 5,
          reviewsCount: 1,
          createdAt: '2026-12-04T00:00:00Z',
        };
        favoritesOnServer = [item];
        return item;
      });
      const removeFavoriteApi = vi.fn(async () => {
        favoritesOnServer = [];
      });

      setDefaultApi({
        getFavorites,
        addFavorite: addFavoriteApi,
        removeFavorite: removeFavoriteApi,
      } as unknown as ZentricApiPort);

      const { result } = renderHook(() => useFavorite(sampleProduct), {
        wrapper: QueryClientWrapper,
      });

      await waitFor(() => {
        expect(getFavorites).toHaveBeenCalledTimes(1);
      });
      expect(result.current.isFavorite).toBe(false);

      await act(async () => {
        await result.current.toggle();
      });
      expect(addFavoriteApi).toHaveBeenCalledWith(sampleProduct.id);

      await waitFor(() => {
        expect(result.current.isFavorite).toBe(true);
      });

      await act(async () => {
        await result.current.toggle();
      });
      expect(removeFavoriteApi).toHaveBeenCalledWith(sampleProduct.id);

      await waitFor(() => {
        expect(result.current.isFavorite).toBe(false);
      });
    });
  });
});
