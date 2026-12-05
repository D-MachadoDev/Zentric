import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getSellerPayoutsHistory,
  getSellerPayoutsSummary,
  getSellerProfile,
  updateSellerProfile,
} from '../sellerApi';

describe('sellerApi — perfil comercial, normalización de liquidaciones y manejo de errores', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('envía Authorization Bearer y resuelve perfil y liquidaciones en formato legado', async () => {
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
    const [, historyInit] = fetchMock.mock.calls[3]!;
    expect((historyInit.headers as Headers).get('Authorization')).toBeNull();
  });

  it('normaliza SellerPayoutSummaryDto real del backend (totalPaidOut, pendingBalance, alias y fallback de moneda)', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        text: () =>
          Promise.resolve(
            JSON.stringify({
              availableBalance: 90000,
              pendingBalance: 25000,
              totalPaidOut: 310000,
              currency: 'COP',
              bankAccount: null,
            }),
          ),
      })
      .mockResolvedValueOnce({
        ok: true,
        text: () =>
          Promise.resolve(
            JSON.stringify({
              availableCredit: 45000,
              totalSettled: 140000,
              pendingOrdersCredit: 15000,
              currency: '   ',
            }),
          ),
      })
      .mockResolvedValueOnce({
        ok: true,
        text: () => Promise.resolve(''),
      });

    vi.stubGlobal('fetch', fetchMock);

    await expect(getSellerPayoutsSummary('tok-1')).resolves.toEqual({
      availableBalance: 90000,
      totalSettledSales: 310000,
      totalConvertedToCredit: 25000,
      currency: 'COP',
    });

    await expect(getSellerPayoutsSummary('tok-1')).resolves.toEqual({
      availableBalance: 45000,
      totalSettledSales: 140000,
      totalConvertedToCredit: 15000,
      currency: 'COP',
    });

    await expect(getSellerPayoutsSummary(null)).resolves.toBeUndefined();
  });

  it('normaliza SellerPayoutDto[] del backend mapeando estados, fechas, referencia y concepto', async () => {
    const backendPayouts = [
      {
        id: 'pay-1',
        amount: 80000,
        currency: 'COP',
        status: 'Pending',
        bankSummary: 'Bancolombia - Ahorros (terminada en 4455)',
        requestedAt: '2026-12-01T10:00:00Z',
        processedAt: null,
        referenceNumber: 'RET-001',
      },
      {
        id: 'pay-2',
        amount: 120000,
        currency: 'COP',
        status: 'Completed',
        bankSummary: '   ',
        processedAt: '2026-12-02T14:00:00Z',
      },
      {
        id: 'pay-3',
        amount: 50000,
        currency: 'COP',
        status: 'Rejected',
        bankSummary: 'Cuenta inválida',
        requestedAt: '2026-12-03T09:00:00Z',
        referenceNumber: 'RET-003',
      },
      {
        id: 'pay-4',
        amount: 30000,
        currency: 'COP',
        status: 'Liquidado',
        bankSummary: 'Liquidación directa',
        requestedAt: '2026-12-03T11:00:00Z',
      },
      {
        id: 'pay-5',
        amount: 10000,
        currency: 'COP',
        status: 'EnRevision',
        bankSummary: 'Revisión manual',
        requestedAt: '2026-12-04T08:00:00Z',
      },
      {
        id: 'pay-6',
        reference: 'LEG-006',
        concept: 'Movimiento legado',
        date: '2026-12-04T09:00:00Z',
        amount: 20000,
        type: 'sale_settlement',
        status: 'Aplicado',
      },
    ];

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce({
        ok: true,
        text: () => Promise.resolve(JSON.stringify(backendPayouts)),
      }),
    );

    const history = await getSellerPayoutsHistory('tok-seller');

    expect(history).toEqual([
      {
        id: 'pay-1',
        reference: 'RET-001',
        concept: 'Bancolombia - Ahorros (terminada en 4455)',
        date: '2026-12-01T10:00:00Z',
        amount: 80000,
        type: 'credit_applied',
        status: 'Pendiente',
      },
      {
        id: 'pay-2',
        reference: 'pay-2',
        concept: 'Solicitud de retiro de saldo',
        date: '2026-12-02T14:00:00Z',
        amount: 120000,
        type: 'credit_applied',
        status: 'Aplicado',
      },
      {
        id: 'pay-3',
        reference: 'RET-003',
        concept: 'Cuenta inválida',
        date: '2026-12-03T09:00:00Z',
        amount: 50000,
        type: 'credit_applied',
        status: 'Rechazado',
      },
      {
        id: 'pay-4',
        reference: 'pay-4',
        concept: 'Liquidación directa',
        date: '2026-12-03T11:00:00Z',
        amount: 30000,
        type: 'credit_applied',
        status: 'Liquidado',
      },
      {
        id: 'pay-5',
        reference: 'pay-5',
        concept: 'Revisión manual',
        date: '2026-12-04T08:00:00Z',
        amount: 10000,
        type: 'credit_applied',
        status: 'EnRevision',
      },
      {
        id: 'pay-6',
        reference: 'LEG-006',
        concept: 'Movimiento legado',
        date: '2026-12-04T09:00:00Z',
        amount: 20000,
        type: 'sale_settlement',
        status: 'Aplicado',
      },
    ]);
  });

  it('lanza error descriptivo cuando la respuesta HTTP no es ok y tolera cuerpo vacío en perfil', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce({ ok: false, status: 503 })
        .mockResolvedValueOnce({ ok: true, text: () => Promise.resolve('') }),
    );

    await expect(getSellerProfile('tok-seller')).rejects.toThrow(
      'La petición falló con estado 503.',
    );
    await expect(getSellerProfile(null)).resolves.toBeUndefined();
  });
});
