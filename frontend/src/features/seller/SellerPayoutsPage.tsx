import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  MoneyAmount,
  Skeleton,
} from '@zentric/ui';
import {
  AlertCircle,
  History,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useContext, useEffect, useState } from 'react';
import { appServices } from '../../app/providers/appServices';
import { AuthContext } from '../../app/providers/authContext';
import type {
  BalanceMovementPayload as BalanceMovement,
  PayoutSummaryPayload as PayoutSummary,
} from './sellerApi';
import { getSellerPayoutsHistory, getSellerPayoutsSummary } from './sellerApi';

const STORAGE_SUMMARY_KEY = 'zentric_seller_wallet_summary';
const STORAGE_MOVEMENTS_KEY = 'zentric_seller_wallet_movements';

/** Lee una clave de localStorage de forma segura (JSON inválido o ausente → null). */
function readStoredJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/**
 * Página de Saldo y Billetera Comercial del Vendedor (/seller/pagos).
 * Modelo canónico Zentric: CERO formularios de bancos externos.
 * El saldo neto de ventas permanece como Crédito a Favor Zentric para reinversión y compras en el Marketplace.
 */
export function SellerPayoutsPage() {
  const auth = useContext(AuthContext);
  const session = auth?.session ?? appServices.session;

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [summary, setSummary] = useState<PayoutSummary>({
    availableBalance: 0,
    totalSettledSales: 0,
    totalConvertedToCredit: 0,
    currency: 'COP',
  });

  const [movements, setMovements] = useState<BalanceMovement[]>([]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reloadToken is an intentional refetch trigger
  useEffect(() => {
    let isMounted = true;

    async function loadData() {
      let hadRemoteError = false;
      try {
        const token = session.getAccessToken();
        let remoteSummary: PayoutSummary | null = null;
        let remoteMovements: BalanceMovement[] | null = null;

        try {
          remoteSummary = await getSellerPayoutsSummary(token);
        } catch {
          // Fallback a localStorage si la API aún no está disponible.
          hadRemoteError = true;
        }

        try {
          remoteMovements = await getSellerPayoutsHistory(token);
        } catch {
          // Fallback a localStorage si la API aún no está disponible.
          hadRemoteError = true;
        }

        const savedSummary = readStoredJson<PayoutSummary>(STORAGE_SUMMARY_KEY);
        const savedMovements = readStoredJson<BalanceMovement[]>(STORAGE_MOVEMENTS_KEY);

        if (isMounted) {
          if (remoteSummary) {
            setSummary(remoteSummary);
          } else if (savedSummary) {
            setSummary(savedSummary);
          }

          if (remoteMovements && remoteMovements.length > 0) {
            setMovements(remoteMovements);
          } else if (Array.isArray(savedMovements)) {
            setMovements(savedMovements);
          } else {
            setMovements([]);
          }

          setLoadError(hadRemoteError);
        }
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    void loadData();
    return () => {
      isMounted = false;
    };
  }, [session, reloadToken]);

  if (isLoading) {
    return (
      <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <Skeleton className="bg-surface h-8 w-64 rounded-lg" />
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          <Skeleton className="bg-surface h-36 rounded-2xl" />
          <Skeleton className="bg-surface h-36 rounded-2xl" />
          <Skeleton className="bg-surface h-36 rounded-2xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      {loadError && (
        <div className="space-y-3">
          <Alert
            variant="destructive"
            className="border-destructive/40 bg-destructive/10 text-destructive rounded-2xl"
          >
            <AlertCircle className="text-destructive size-5" />
            <AlertTitle>No se pudo sincronizar tu saldo</AlertTitle>
            <AlertDescription className="mt-0.5 text-xs">
              Mostrando los últimos datos disponibles en este equipo. Reintenta para
              actualizar con el servidor.
            </AlertDescription>
          </Alert>
          <Button
            variant="outline"
            size="sm"
            pill
            onClick={() => {
              setLoadError(false);
              setIsLoading(true);
              setReloadToken((t) => t + 1);
            }}
            className="border-border text-foreground hover:bg-surface-muted rounded-full"
          >
            <RefreshCw className="mr-1.5 size-3.5" /> Reintentar
          </Button>
        </div>
      )}

      {/* ── Encabezado ─────────────────────────────────────────────────── */}
      <div className="border-border/70 flex flex-col justify-between gap-4 border-b pb-4 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="bg-brand/10 text-brand flex size-9 items-center justify-center rounded-xl">
              <Wallet className="size-5" />
            </div>
            <h1 className="text-foreground text-xl font-bold tracking-tight sm:text-2xl">
              Saldo y Billetera Comercial
            </h1>
          </div>
          <p className="text-foreground-muted text-xs sm:text-sm">
            Crédito a favor neto liquidado de tus ventas para reinversión y compras dentro
            del marketplace Zentric.
          </p>
        </div>
      </div>

      {/* ── Tarjetas de Saldo y Métricas ────────────────────────────────── */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        {/* Tarjeta Destacada: Crédito a Favor Zentric */}
        <div className="border-success/30 bg-success/5 dark:bg-success/10 flex flex-col justify-between rounded-2xl border-2 p-6 shadow-xs">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-success dark:text-success text-xs font-bold tracking-wider uppercase">
                Crédito a Favor Zentric
              </span>
              <div className="bg-success/20 text-success dark:text-success rounded-xl p-2">
                <Wallet className="size-4" />
              </div>
            </div>
            <div className="text-foreground font-mono text-2xl font-extrabold tracking-tight sm:text-3xl">
              <MoneyAmount
                amount={summary.availableBalance}
                currency={summary.currency}
              />
            </div>
          </div>
          <p className="text-foreground-muted mt-3 text-[11px]">
            Neto liquidado disponible para gastar en el marketplace.
          </p>
        </div>

        {/* Tarjeta 2: Ventas Netas Liquidadas */}
        <div className="border-border/80 bg-surface flex flex-col justify-between rounded-2xl border p-6 shadow-xs">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-foreground-muted text-xs font-bold tracking-wider uppercase">
                Ventas Netas Liquidadas
              </span>
              <div className="bg-brand/10 text-brand rounded-xl p-2">
                <TrendingUp className="size-4" />
              </div>
            </div>
            <div className="text-foreground font-mono text-2xl font-extrabold tracking-tight sm:text-3xl">
              <MoneyAmount
                amount={summary.totalSettledSales}
                currency={summary.currency}
              />
            </div>
          </div>
          <p className="text-foreground-muted mt-3 text-[11px]">
            Total histórico acumulado de ventas entregadas y liquidadas.
          </p>
        </div>

        {/* Tarjeta 3: Crédito Aplicado a Compras */}
        <div className="border-border/80 bg-surface flex flex-col justify-between rounded-2xl border p-6 shadow-xs">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-foreground-muted text-xs font-bold tracking-wider uppercase">
                Crédito Aplicado a Compras
              </span>
              <div className="bg-info/10 text-info dark:text-info rounded-xl p-2">
                <ShoppingBag className="size-4" />
              </div>
            </div>
            <div className="text-foreground font-mono text-2xl font-extrabold tracking-tight sm:text-3xl">
              <MoneyAmount
                amount={summary.totalConvertedToCredit}
                currency={summary.currency}
              />
            </div>
          </div>
          <p className="text-foreground-muted mt-3 text-[11px]">
            Monto reinvertido en compras y adquisiciones comerciales.
          </p>
        </div>
      </div>

      {/* ── Tabla de Movimientos de Saldo ───────────────────────────────── */}
      <div className="border-border/80 bg-surface overflow-hidden rounded-2xl border shadow-xs">
        <div className="border-border/70 flex items-center justify-between border-b px-6 py-4">
          <div className="flex items-center gap-2">
            <History className="text-brand size-4" />
            <h2 className="text-foreground text-sm font-bold">
              Historial de Movimientos de Saldo
            </h2>
          </div>
          <span className="text-foreground-muted text-xs">
            {movements.length} movimientos registrados
          </span>
        </div>

        {movements.length === 0 ? (
          <div className="text-foreground-muted px-6 py-12 text-center text-sm">
            Aún no hay movimientos de saldo. Las liquidaciones de tus ventas aparecerán
            aquí cuando se acrediten.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-border/60 bg-surface-muted/30 text-foreground-muted border-b text-[11px] font-semibold tracking-wider uppercase">
                  <th className="px-6 py-3">Referencia / Concepto</th>
                  <th className="px-6 py-3">Fecha</th>
                  <th className="px-6 py-3">Tipo</th>
                  <th className="px-6 py-3 text-right">Monto</th>
                  <th className="px-6 py-3 text-center">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-border/50 divide-y">
                {movements.map((mov) => {
                  const isSettlement = mov.type === 'sale_settlement';
                  return (
                    <tr
                      key={mov.id}
                      className="hover:bg-surface-muted/15 transition-colors"
                    >
                      <td className="px-6 py-4">
                        <div className="text-foreground font-semibold">{mov.concept}</div>
                        <div className="text-foreground-muted font-mono text-[11px]">
                          {mov.reference}
                        </div>
                      </td>
                      <td className="text-foreground-muted px-6 py-4 text-xs whitespace-nowrap">
                        {new Date(mov.date).toLocaleDateString('es-CO', {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                        })}
                      </td>
                      <td className="px-6 py-4">
                        {isSettlement ? (
                          <Badge
                            variant="outline"
                            className="border-success/30 text-success dark:text-success bg-success/10 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                          >
                            + Venta Liquidada
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="border-info/30 text-info dark:text-info bg-info/10 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                          >
                            - Aplicación a Compras
                          </Badge>
                        )}
                      </td>
                      <td className="px-6 py-4 text-right font-mono font-bold whitespace-nowrap">
                        <span
                          className={
                            isSettlement
                              ? 'text-success dark:text-success'
                              : 'text-foreground'
                          }
                        >
                          {isSettlement ? '+ ' : '- '}
                          <MoneyAmount amount={mov.amount} currency="COP" />
                        </span>
                      </td>
                      <td className="px-6 py-4 text-center">
                        <Badge
                          variant="outline"
                          className="border-border text-foreground-muted rounded-full px-2 py-0.5 text-[11px]"
                        >
                          {mov.status}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
