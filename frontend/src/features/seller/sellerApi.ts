/**
 * Cliente HTTP específico del vendedor para los endpoints que aún no forman
 * parte del ZentricApiPort (perfil de tienda y billetera comercial).
 *
 * Reutiliza la misma resolución de base URL que el HttpClient central
 * (`VITE_API_BASE_URL` / `window.__ZENTRIC_API_BASE_URL__`, con fallback al
 * puerto de desarrollo) y adjunta el Bearer token de la sesión para que estas
 * llamadas funcionen también fuera del proxy de desarrollo.
 */

import { resolveApiBaseUrl } from '../../core/api/baseUrl';

export interface SellerProfilePayload {
  storeName: string;
  logoUrl?: string | null;
  isVerified?: boolean;
}

export interface PayoutSummaryPayload {
  availableBalance: number;
  totalSettledSales: number;
  totalConvertedToCredit: number;
  currency: string;
}

export interface BalanceMovementPayload {
  id: string;
  reference: string;
  concept: string;
  date: string;
  amount: number;
  type: 'sale_settlement' | 'credit_applied';
  status: 'Liquidado' | 'Aplicado' | 'Pendiente' | 'Rechazado' | (string & {});
}

interface RawPayoutSummaryDto {
  availableBalance?: number;
  availableCredit?: number;
  totalSettledSales?: number;
  totalSettled?: number;
  totalPaidOut?: number;
  totalConvertedToCredit?: number;
  pendingOrdersCredit?: number;
  pendingBalance?: number;
  currency?: string;
}

interface RawSellerPayoutDto {
  id?: string;
  reference?: string;
  referenceNumber?: string;
  concept?: string;
  bankSummary?: string;
  date?: string;
  requestedAt?: string;
  processedAt?: string | null;
  amount?: number;
  type?: 'sale_settlement' | 'credit_applied';
  status?: string;
}

function normalizePayoutSummary(
  raw: RawPayoutSummaryDto | null | undefined,
): PayoutSummaryPayload {
  if (!raw || typeof raw !== 'object') {
    return raw as unknown as PayoutSummaryPayload;
  }

  if (
    typeof raw.totalSettledSales === 'number' &&
    typeof raw.totalConvertedToCredit === 'number'
  ) {
    return raw as PayoutSummaryPayload;
  }

  return {
    availableBalance: raw.availableBalance ?? raw.availableCredit ?? 0,
    totalSettledSales: raw.totalSettledSales ?? raw.totalSettled ?? raw.totalPaidOut ?? 0,
    totalConvertedToCredit:
      raw.totalConvertedToCredit ?? raw.pendingOrdersCredit ?? raw.pendingBalance ?? 0,
    currency:
      typeof raw.currency === 'string' && raw.currency.trim().length > 0
        ? raw.currency
        : 'COP',
  };
}

function normalizeMovementStatus(
  status: string | undefined,
): BalanceMovementPayload['status'] {
  if (!status || status.trim().length === 0) return 'Pendiente';

  switch (status.trim().toLowerCase()) {
    case 'liquidado':
      return 'Liquidado';
    case 'aplicado':
    case 'completed':
      return 'Aplicado';
    case 'pending':
      return 'Pendiente';
    case 'rejected':
      return 'Rechazado';
    default:
      return status;
  }
}

function normalizeBalanceMovement(raw: RawSellerPayoutDto): BalanceMovementPayload {
  if (
    typeof raw.reference === 'string' &&
    typeof raw.concept === 'string' &&
    typeof raw.date === 'string' &&
    (raw.type === 'sale_settlement' || raw.type === 'credit_applied')
  ) {
    return raw as BalanceMovementPayload;
  }

  const bankSummary = raw.bankSummary?.trim();

  return {
    id: raw.id ?? '',
    reference: raw.reference ?? raw.referenceNumber ?? raw.id ?? '',
    concept:
      raw.concept ??
      (bankSummary && bankSummary.length > 0
        ? bankSummary
        : 'Solicitud de retiro de saldo'),
    date: raw.date ?? raw.requestedAt ?? raw.processedAt ?? '',
    amount: typeof raw.amount === 'number' ? raw.amount : 0,
    type: raw.type ?? 'credit_applied',
    status: normalizeMovementStatus(raw.status),
  };
}

async function request<T>(
  path: string,
  init: RequestInit,
  token: string | null,
): Promise<T> {
  const baseUrl = resolveApiBaseUrl();
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body !== undefined) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(`${baseUrl}${path}`, { ...init, headers });

  if (!response.ok) {
    throw new Error(`La petición falló con estado ${response.status}.`);
  }

  const text = await response.text();
  return (text === '' ? undefined : JSON.parse(text)) as T;
}

export function getSellerProfile(
  token: string | null,
): Promise<SellerProfilePayload | null> {
  return request<SellerProfilePayload | null>(
    '/api/seller/profile',
    { method: 'GET' },
    token,
  );
}

export function updateSellerProfile(
  token: string | null,
  payload: SellerProfilePayload,
): Promise<SellerProfilePayload> {
  return request<SellerProfilePayload>(
    '/api/seller/profile',
    { method: 'PUT', body: JSON.stringify(payload) },
    token,
  );
}

export async function getSellerPayoutsSummary(
  token: string | null,
): Promise<PayoutSummaryPayload> {
  const raw = await request<RawPayoutSummaryDto | null | undefined>(
    '/api/seller/payouts/summary',
    { method: 'GET' },
    token,
  );
  return normalizePayoutSummary(raw);
}

export async function getSellerPayoutsHistory(
  token: string | null,
): Promise<BalanceMovementPayload[]> {
  const raw = await request<RawSellerPayoutDto[] | null | undefined>(
    '/api/seller/payouts/history',
    { method: 'GET' },
    token,
  );
  if (!Array.isArray(raw)) {
    return raw as unknown as BalanceMovementPayload[];
  }
  return raw.map(normalizeBalanceMovement);
}
