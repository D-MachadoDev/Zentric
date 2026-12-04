import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getSellerPayoutsHistory,
  getSellerPayoutsSummary,
  getSellerProfile,
  updateSellerProfile,
} from '../sellerApi';

describe('sellerApi', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('envía Authorization Bearer y resuelve perfil y liquidaciones del vendedor', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        text: () =>
          Promise.resolve(
            JSON.stringify({ storeName: 'Tienda Norte', isVerified: true }),
          ),
      })
      .mockResolvedValueOnce({
        ok: true,
        text: () => Promise.resolve(JSON.stringify({ storeName: 'Tienda Sur' })),
      })
      .mockResolvedValueOnce({
        ok: true,
        text: () =>
          Promise.resolve(
            JSON.stringify({
              availableBalance: 120000,
              totalSettledSales: 500000,
              totalConvertedToCredit: 0,
              currency: 'COP',
            }),
          ),
      })
      .mockResolvedValueOnce({
        ok: true,
        text: () => Promise.resolve(''),
      });

    vi.stubGlobal('fetch', fetchMock);

    const profile = await getSellerProfile('tok-seller');
    expect(profile).toEqual({ storeName: 'Tienda Norte', isVerified: true });
    const [, firstInit] = fetchMock.mock.calls[0]!;
    expect((firstInit.headers as Headers).get('Authorization')).toBe('Bearer tok-seller');

    await expect(
      updateSellerProfile('tok-seller', { storeName: 'Tienda Sur' }),
    ).resolves.toEqual({
      storeName: 'Tienda Sur',
    });

    await expect(getSellerPayoutsSummary('tok-seller')).resolves.toMatchObject({
      availableBalance: 120000,
    });

    await expect(getSellerPayoutsHistory(null)).resolves.toBeUndefined();
  });

  it('lanza error descriptivo cuando la respuesta HTTP no es ok', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: false, status: 503 }));

    await expect(getSellerProfile('tok-seller')).rejects.toThrow(
      'La petición falló con estado 503.',
    );
  });
});
