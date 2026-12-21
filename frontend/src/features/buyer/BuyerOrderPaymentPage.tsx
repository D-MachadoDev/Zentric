import { Link, useNavigate, useParams } from '@tanstack/react-router';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Input,
  MoneyAmount,
  Skeleton,
} from '@zentric/ui';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Edit3,
  Lock,
  MapPin,
  Package,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Truck,
  XCircle,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  type Order,
  type OrderItem,
  OrderStatus,
  useCancelOrderMutation,
  useCheckoutOrderMutation,
  useOrderQuery,
  usePayOrderMutation,
  useUpdateUserProfileMutation,
  useUserProfileQuery,
} from '../../core';
import { trackConversionEvent } from '../../core/analytics/conversionEvents';

/**
 * Consola de Pago y Reserva Atómica para el Comprador (Above the Fold / 2 Columnas).
 * Diseñada para conversión limpia: CERO scroll necesario en desktop para pagar.
 * Columna izquierda: Domicilio de entrega y selector de medios de pago colombianos (PSE, Tarjetas, Billeteras).
 * Columna derecha (sticky): Botón de pago prominente arriba, reloj de reserva atómica y resumen visual con fotos.
 */
export function BuyerOrderPaymentPage() {
  const { orderId } = useParams({ strict: false }) as { orderId?: string };
  const navigate = useNavigate();

  const {
    data: orderData,
    isLoading,
    isError,
    error,
    refetch,
  } = useOrderQuery(orderId ?? '');
  const { data: profileData } = useUserProfileQuery();
  const updateProfileMutation = useUpdateUserProfileMutation();
  const payOrderMutation = usePayOrderMutation();
  const renewReservationMutation = useCheckoutOrderMutation();
  const cancelOrderMutation = useCancelOrderMutation();

  const [paymentMethod, setPaymentMethod] = useState<'pse' | 'card' | 'wallet'>('pse');

  const calculateRemainingSeconds = () => {
    const expiresAt = (orderData as Order | undefined)?.expiresAt;
    if (!expiresAt) return 900;
    const diff = Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000);
    return Math.max(0, diff);
  };

  const [secondsRemaining, setSecondsRemaining] = useState<number>(() =>
    calculateRemainingSeconds(),
  );
  const canPay = (orderData as Order | undefined)?.canStillPay !== false;
  const isExpired = !canPay || secondsRemaining <= 0;

  const expiresAt = (orderData as Order | undefined)?.expiresAt;
  const [seenExpiresAt, setSeenExpiresAt] = useState<string | undefined>(expiresAt);

  if (seenExpiresAt !== expiresAt) {
    setSeenExpiresAt(expiresAt);
    const initialSeconds = calculateRemainingSeconds();
    setSecondsRemaining(initialSeconds);
  }

  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [renewalSuccess, setRenewalSuccess] = useState<string | null>(null);

  const [isEditingAddress, setIsEditingAddress] = useState(false);
  const [street, setStreet] = useState('');
  const [city, setCity] = useState('');
  const [stateRegion, setStateRegion] = useState('');
  const [zipCode, setZipCode] = useState('');
  const [phone, setPhone] = useState('');
  const [addressSavedMessage, setAddressSavedMessage] = useState<string | null>(null);
  const [seenProfileId, setSeenProfileId] = useState<string | undefined>(undefined);

  if (profileData && seenProfileId !== profileData.id) {
    setSeenProfileId(profileData.id);
    setStreet(profileData.address?.street ?? '');
    setCity(profileData.address?.city ?? '');
    setStateRegion(profileData.address?.state ?? '');
    setZipCode(profileData.address?.zipCode ?? '');
    setPhone(profileData.phone ?? '');
  }

  useEffect(() => {
    if (isExpired) return;

    const interval = setInterval(() => {
      setSecondsRemaining((prev) => {
        let next: number;
        if (expiresAt) {
          const serverDiff = Math.floor(
            (new Date(expiresAt).getTime() - Date.now()) / 1000,
          );
          next = Math.min(prev - 1, serverDiff);
        } else {
          next = prev - 1;
        }

        if (next <= 0) {
          return 0;
        }
        return next;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [expiresAt, isExpired]);

  const minutes = Math.floor(secondsRemaining / 60);
  const seconds = secondsRemaining % 60;
  const formattedTime = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  const isUrgent = secondsRemaining > 0 && secondsRemaining <= 180;

  const handleSaveAddressInline = async () => {
    setAddressSavedMessage(null);
    try {
      await updateProfileMutation.mutateAsync({
        fullName: profileData?.fullName ?? '',
        phone: phone.trim(),
        documentNumber: profileData?.documentNumber ?? '',
        address: {
          street: street.trim(),
          city: city.trim(),
          state: stateRegion.trim(),
          zipCode: zipCode.trim(),
          country: profileData?.address?.country || 'Colombia',
        },
      });
      setIsEditingAddress(false);
      setAddressSavedMessage('Dirección de entrega actualizada para este pedido.');
      setTimeout(() => setAddressSavedMessage(null), 4000);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No fue posible guardar la dirección de entrega.';
      setPaymentError(msg);
    }
  };

  const handleRenewReservation = async () => {
    if (!orderId) return;
    setPaymentError(null);
    setRenewalSuccess(null);
    try {
      await renewReservationMutation.mutateAsync(orderId);
      setSecondsRemaining(900);
      setRenewalSuccess(
        '¡Reserva de stock renovada por 15 minutos adicionales! Ya puedes confirmar tu pago.',
      );
      void refetch();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No fue posible renovar la reserva porque el stock ya no está disponible.';
      setPaymentError(msg);
    }
  };

  const handleCancelOrder = async () => {
    if (!orderId) return;
    setPaymentError(null);
    try {
      await cancelOrderMutation.mutateAsync(orderId);
      await navigate({ to: '/buyer/orders' });
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'No fue posible cancelar el pedido.';
      setPaymentError(msg);
    }
  };

  const handlePay = async () => {
    if (!orderId || isExpired) return;
    setPaymentError(null);

    try {
      await payOrderMutation.mutateAsync(orderId);
      const paidOrder = orderData as Order | undefined;
      trackConversionEvent('order_paid', {
        orderId,
        value: paidOrder?.totalAmount,
        currency: paidOrder?.currency,
      });
      await navigate({
        to: '/buyer/orders/$orderId',
        params: { orderId },
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al procesar el pago.';
      setPaymentError(msg);
    }
  };

  if (isLoading) {
    return (
      <div
        className="mx-auto w-full max-w-5xl space-y-6 p-6 sm:p-10"
        role="status"
        aria-busy="true"
      >
        <Skeleton className="bg-surface-muted h-8 w-48" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Skeleton className="bg-surface-muted h-96 rounded-xl lg:col-span-7" />
          <Skeleton className="bg-surface-muted h-96 rounded-xl lg:col-span-5" />
        </div>
        <span className="sr-only">Cargando consola de pago…</span>
      </div>
    );
  }

  if (isError || !orderData) {
    return (
      <div className="mx-auto w-full max-w-4xl space-y-4 p-6 sm:p-10">
        <Link to="/buyer/orders">
          <Button
            variant="outline"
            size="sm"
            className="border-border text-foreground-muted"
          >
            <ArrowLeft className="mr-1.5 h-4 w-4" /> Volver a Mis Pedidos
          </Button>
        </Link>
        <Alert
          variant="destructive"
          className="border-danger/30 bg-danger/10 text-danger rounded-xl"
        >
          <AlertCircle className="text-danger h-5 w-5" />
          <AlertTitle>Error al consultar el pedido para pago</AlertTitle>
          <AlertDescription>
            {error instanceof Error
              ? error.message
              : 'No fue posible cargar la información de pago.'}
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const order = orderData as Order;

  if (order.status !== OrderStatus.PendingPayment && order.status !== OrderStatus.Cart) {
    return (
      <div className="mx-auto w-full max-w-2xl space-y-6 p-6 text-center sm:p-10">
        <div className="border-border bg-surface space-y-4 rounded-2xl border p-8 shadow-xs">
          <CheckCircle2 className="text-success mx-auto h-16 w-16" />
          <h1 className="text-foreground text-2xl font-bold">
            Este pedido ya fue procesado
          </h1>
          <p className="text-foreground-muted text-sm">
            El pedido #{order.id.slice(0, 8)} se encuentra en estado{' '}
            <strong className="text-foreground">{order.status}</strong> y no requiere pago
            adicional.
          </p>
          <Link to="/buyer/orders/$orderId" params={{ orderId: order.id }}>
            <Button className="bg-brand text-primary-foreground rounded-full px-6 font-semibold">
              Ver Expediente de Pedido
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const canStillPayWithStock = order.canStillPay !== false;
  const hasAddressConfigured = Boolean(street.trim() && city.trim());

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      {/* ── Encabezado Compacto ────────────────────────────────────────── */}
      <div className="border-border/70 flex flex-col justify-between gap-4 border-b pb-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <Link to="/buyer/orders">
            <Button
              variant="outline"
              size="sm"
              pill
              className="border-border text-foreground-muted hover:text-foreground flex size-9 cursor-pointer items-center justify-center rounded-full p-0"
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-foreground text-xl font-bold tracking-tight sm:text-2xl">
                Pasarela de Pago
              </h1>
              <Badge
                variant="outline"
                className="border-brand/40 text-brand rounded-full px-2 py-0.5 text-xs font-semibold"
              >
                Pedido #{order.id.slice(0, 8).toUpperCase()}
              </Badge>
            </div>
            <p className="text-foreground-muted mt-0.5 text-xs">
              Transacción protegida con reserva de inventario y cifrado bancario de 256
              bits.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            pill
            onClick={() => void handleCancelOrder()}
            disabled={cancelOrderMutation.isPending}
            className="text-foreground-muted hover:text-danger hover:bg-danger/10 cursor-pointer rounded-full text-xs"
          >
            <XCircle className="text-danger/80 mr-1 h-3.5 w-3.5" />
            {cancelOrderMutation.isPending ? 'Cancelando...' : 'Cancelar pedido'}
          </Button>
          <div className="bg-surface-muted/50 border-border text-foreground-muted hidden items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium sm:flex">
            <Lock className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Pago Seguro SSL</span>
          </div>
        </div>
      </div>

      {paymentError && (
        <Alert
          variant="destructive"
          className="border-danger/30 bg-danger/10 text-danger rounded-xl"
        >
          <AlertCircle className="text-danger h-5 w-5" />
          <AlertTitle>Fallo en la transacción</AlertTitle>
          <AlertDescription className="text-xs">{paymentError}</AlertDescription>
        </Alert>
      )}

      {renewalSuccess && (
        <Alert className="border-success/30 bg-success/10 text-success rounded-xl">
          <CheckCircle2 className="text-success h-5 w-5" />
          <AlertTitle>Reserva reactivada</AlertTitle>
          <AlertDescription className="text-xs">{renewalSuccess}</AlertDescription>
        </Alert>
      )}

      {/* ── Composición 2 Columnas: Above the Fold (CERO Scroll para Pagar en Desktop) ── */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12 lg:gap-8">
        {/* ── COLUMNA IZQUIERDA: Domicilio y Selector de Medios de Pago (7 cols) ── */}
        <div className="space-y-5 lg:col-span-7">
          {/* 1. Domicilio de entrega */}
          <section className="border-border/80 bg-surface space-y-4 rounded-2xl border p-5 shadow-xs sm:p-6">
            <div className="border-border/60 flex flex-wrap items-center justify-between gap-3 border-b pb-3">
              <div className="flex items-center gap-2.5">
                <div className="bg-brand/10 text-brand flex size-8 items-center justify-center rounded-lg">
                  <MapPin className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-foreground text-sm font-bold">
                    Domicilio de Entrega
                  </h2>
                  <p className="text-foreground-muted text-xs">
                    Dirección física a donde se despachará tu guía trazable.
                  </p>
                </div>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                pill
                onClick={() => setIsEditingAddress((v) => !v)}
                className="border-border text-foreground hover:bg-surface-muted cursor-pointer rounded-full text-xs font-semibold"
              >
                <Edit3 className="mr-1.5 h-3 w-3" />
                {isEditingAddress ? 'Cerrar' : 'Modificar'}
              </Button>
            </div>

            {hasAddressConfigured && !isEditingAddress ? (
              <div className="border-border/60 bg-surface-muted/20 flex items-start gap-3 rounded-xl border p-3.5">
                <Truck className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <div className="text-foreground space-y-0.5 text-xs leading-relaxed">
                  <div className="text-foreground flex items-center gap-2 font-semibold">
                    <span>{street}</span>
                    <Badge
                      variant="outline"
                      className="rounded-full border-emerald-500/30 bg-emerald-500/10 px-2 py-0 text-xs font-medium text-emerald-700 dark:text-emerald-300"
                    >
                      Verificado
                    </Badge>
                  </div>
                  <p className="text-foreground-muted">
                    {city}
                    {stateRegion ? `, ${stateRegion}` : ''}
                    {zipCode ? ` · Código Postal: ${zipCode}` : ''}
                  </p>
                  {phone && (
                    <p className="text-foreground-muted font-mono">
                      Teléfono de contacto: {phone}
                    </p>
                  )}
                </div>
              </div>
            ) : null}

            {addressSavedMessage && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{addressSavedMessage}</span>
              </div>
            )}

            {isEditingAddress && (
              <div className="border-border bg-surface-muted/30 space-y-3 rounded-xl border p-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1 sm:col-span-2">
                    <label
                      htmlFor="shipping-street"
                      className="text-foreground block text-xs font-semibold"
                    >
                      Dirección exacta (Calle, Carrera, Número, Apto/Oficina)
                    </label>
                    <Input
                      id="shipping-street"
                      placeholder="Ej. Carrera 7 # 71-21, Apto 502"
                      value={street}
                      onChange={(e) => setStreet(e.target.value)}
                      className="bg-surface border-border text-foreground rounded-lg text-xs sm:text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="shipping-city"
                      className="text-foreground block text-xs font-semibold"
                    >
                      Ciudad / Municipio
                    </label>
                    <Input
                      id="shipping-city"
                      placeholder="Ej. Bogotá D.C."
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="bg-surface border-border text-foreground rounded-lg text-xs sm:text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="shipping-state"
                      className="text-foreground block text-xs font-semibold"
                    >
                      Departamento
                    </label>
                    <Input
                      id="shipping-state"
                      placeholder="Ej. Cundinamarca"
                      value={stateRegion}
                      onChange={(e) => setStateRegion(e.target.value)}
                      className="bg-surface border-border text-foreground rounded-lg text-xs sm:text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="shipping-zip"
                      className="text-foreground block text-xs font-semibold"
                    >
                      Código Postal
                    </label>
                    <Input
                      id="shipping-zip"
                      placeholder="110221"
                      value={zipCode}
                      onChange={(e) => setZipCode(e.target.value)}
                      className="bg-surface border-border text-foreground rounded-lg text-xs sm:text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="shipping-phone"
                      className="text-foreground block text-xs font-semibold"
                    >
                      Teléfono de contacto
                    </label>
                    <Input
                      id="shipping-phone"
                      placeholder="+57 300 123 4567"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="bg-surface border-border text-foreground rounded-lg text-xs sm:text-sm"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    pill
                    onClick={() => setIsEditingAddress(false)}
                    className="border-border text-foreground-muted cursor-pointer rounded-full text-xs"
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    pill
                    onClick={() => void handleSaveAddressInline()}
                    disabled={updateProfileMutation.isPending}
                    className="bg-brand text-primary-foreground cursor-pointer rounded-full text-xs font-semibold"
                  >
                    {updateProfileMutation.isPending
                      ? 'Guardando domicilio...'
                      : 'Guardar domicilio de entrega'}
                  </Button>
                </div>
              </div>
            )}
          </section>

          {/* 2. Selector de Métodos de Pago */}
          <section className="border-border/80 bg-surface space-y-4 rounded-2xl border p-5 shadow-xs sm:p-6">
            <div className="border-border/60 flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2.5">
                <div className="bg-brand/10 text-brand flex size-8 items-center justify-center rounded-lg">
                  <CreditCard className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-foreground text-sm font-bold">Método de Pago</h2>
                  <p className="text-foreground-muted text-xs">
                    Selecciona tu canal de pago preferido en Colombia
                  </p>
                </div>
              </div>
              <Badge
                variant="outline"
                className="rounded-full border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
              >
                Pasarela Segura
              </Badge>
            </div>

            {/* Opciones de Método de Pago */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => setPaymentMethod('pse')}
                className={`flex cursor-pointer flex-col justify-between rounded-xl border p-3.5 text-left transition-all ${
                  paymentMethod === 'pse'
                    ? 'border-brand bg-brand/5 ring-brand shadow-xs ring-1'
                    : 'border-border/80 bg-surface hover:border-brand/40 hover:bg-surface-muted/30'
                }`}
              >
                <div className="flex items-center justify-between">
                  <Building2
                    className={`size-5 ${paymentMethod === 'pse' ? 'text-brand' : 'text-foreground-muted'}`}
                  />
                  {paymentMethod === 'pse' && <Check className="text-brand size-4" />}
                </div>
                <div className="mt-3">
                  <span className="text-foreground block text-xs font-bold">PSE</span>
                  <span className="text-foreground-muted mt-0.5 block text-xs">
                    Débito bancario en línea
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPaymentMethod('card')}
                className={`flex cursor-pointer flex-col justify-between rounded-xl border p-3.5 text-left transition-all ${
                  paymentMethod === 'card'
                    ? 'border-brand bg-brand/5 ring-brand shadow-xs ring-1'
                    : 'border-border/80 bg-surface hover:border-brand/40 hover:bg-surface-muted/30'
                }`}
              >
                <div className="flex items-center justify-between">
                  <CreditCard
                    className={`size-5 ${paymentMethod === 'card' ? 'text-brand' : 'text-foreground-muted'}`}
                  />
                  {paymentMethod === 'card' && <Check className="text-brand size-4" />}
                </div>
                <div className="mt-3">
                  <span className="text-foreground block text-xs font-bold">
                    Tarjeta Crédito / Débito
                  </span>
                  <span className="text-foreground-muted mt-0.5 block text-xs">
                    Visa, Mastercard, Amex
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPaymentMethod('wallet')}
                className={`flex cursor-pointer flex-col justify-between rounded-xl border p-3.5 text-left transition-all ${
                  paymentMethod === 'wallet'
                    ? 'border-brand bg-brand/5 ring-brand shadow-xs ring-1'
                    : 'border-border/80 bg-surface hover:border-brand/40 hover:bg-surface-muted/30'
                }`}
              >
                <div className="flex items-center justify-between">
                  <Smartphone
                    className={`size-5 ${paymentMethod === 'wallet' ? 'text-brand' : 'text-foreground-muted'}`}
                  />
                  {paymentMethod === 'wallet' && <Check className="text-brand size-4" />}
                </div>
                <div className="mt-3">
                  <span className="text-foreground block text-xs font-bold">
                    Billetera Móvil
                  </span>
                  <span className="text-foreground-muted mt-0.5 block text-xs">
                    Nequi · Daviplata
                  </span>
                </div>
              </button>
            </div>

            {/* Aviso de Seguridad Bancaria */}
            <div className="border-border/80 bg-surface-muted/20 space-y-1 rounded-xl border p-4">
              <div className="text-foreground flex items-center gap-1.5 text-xs font-semibold">
                <ShieldCheck className="text-brand size-4" />
                <span>No ingreses datos de tarjeta</span>
              </div>
              <p className="text-foreground-muted text-xs leading-relaxed">
                El proceso de pago se realiza de manera segura y verificada. La
                confirmación del débito se transmite con cifrado extremo de extremo a
                extremo sin exponer credenciales bancarias.
              </p>
            </div>
          </section>
        </div>

        {/* ── COLUMNA DERECHA (STICKY): Resumen del Pedido y Botón de Pago (5 cols) ── */}
        <div className="space-y-4 lg:sticky lg:top-6 lg:col-span-5">
          {/* Botón de Acción de Pago — ARRIBA DESTACADO SIN SCROLL */}
          <div className="border-border/80 bg-surface space-y-4 rounded-2xl border p-5 shadow-xs sm:p-6">
            <div className="flex items-center justify-between">
              <span className="text-foreground-muted text-xs font-bold tracking-wider uppercase">
                Total a Debitar
              </span>
              <div className="text-foreground font-mono text-2xl font-black tabular-nums">
                <MoneyAmount amount={order.totalAmount} currency={order.currency} />
              </div>
            </div>

            <Button
              onClick={handlePay}
              disabled={isExpired || !canPay || payOrderMutation.isPending}
              pill
              className="bg-brand hover:bg-brand-strong text-primary-foreground h-12 w-full cursor-pointer rounded-full text-sm font-bold shadow-md transition-all active:scale-[0.98] sm:text-base"
            >
              {payOrderMutation.isPending ? (
                <span className="flex items-center justify-center gap-2">
                  <Clock className="h-4 w-4 motion-safe:animate-spin" />
                  Procesando con el banco...
                </span>
              ) : isExpired ? (
                'Tiempo de reserva agotado (00:00)'
              ) : (
                <span className="flex items-center justify-center gap-2">
                  <CheckCircle2 className="h-4 w-4" />
                  Confirmar y Pagar Pedido
                </span>
              )}
            </Button>

            <div className="text-foreground-muted flex items-center justify-center gap-1.5 text-xs">
              <ShieldCheck className="size-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Garantía de compra protegida · Despacho oficial</span>
            </div>
          </div>

          {/* Temporizador de Reserva Atómica (15 Minutos) */}
          <div
            className={`rounded-2xl border p-4 transition-all ${
              isExpired
                ? canStillPayWithStock
                  ? 'border-warning/50 bg-warning/10'
                  : 'border-danger/30 bg-danger/10'
                : isUrgent
                  ? 'animate-pulse border-amber-500 bg-amber-500/10 shadow-xs'
                  : 'border-border/80 bg-surface shadow-xs'
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`shrink-0 rounded-xl border p-2.5 ${
                    isExpired
                      ? canStillPayWithStock
                        ? 'border-warning/60 bg-warning/20 text-warning'
                        : 'border-danger/40 bg-danger/10 text-danger'
                      : isUrgent
                        ? 'border-amber-500/50 bg-amber-500/20 text-amber-600 dark:text-amber-400'
                        : 'border-border bg-surface-muted text-brand'
                  }`}
                >
                  <Clock className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-foreground-muted text-xs font-bold tracking-wider uppercase">
                    {isExpired
                      ? 'Reserva Expirada'
                      : 'Tiempo Restante de Reserva Atómica'}
                  </h3>
                  <p className="text-foreground-muted mt-0.5 text-xs leading-tight">
                    {isExpired
                      ? canStillPayWithStock
                        ? 'El tiempo concluyó, pero aún hay stock disponible en bodega.'
                        : 'La reserva ha expirado y las existencias se liberaron.'
                      : isUrgent
                        ? '¡Últimos minutos! Completa tu pago antes de que se libere el stock.'
                        : 'Stock reservado exclusivamente en bodega durante esta ventana.'}
                  </p>
                </div>
              </div>

              <div className="shrink-0 text-right">
                <span
                  className={`font-mono text-2xl font-black tracking-tight tabular-nums ${
                    isExpired
                      ? 'text-danger'
                      : isUrgent
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-foreground'
                  }`}
                >
                  {formattedTime}
                </span>
              </div>
            </div>

            {isExpired && canStillPayWithStock && (
              <div className="border-warning/30 mt-3 flex justify-end border-t pt-3">
                <Button
                  type="button"
                  size="sm"
                  pill
                  onClick={() => void handleRenewReservation()}
                  disabled={renewReservationMutation.isPending}
                  className="bg-brand hover:bg-brand-strong text-primary-foreground cursor-pointer rounded-full text-xs font-semibold"
                >
                  <RefreshCw
                    className={`mr-1.5 h-3 w-3 ${
                      renewReservationMutation.isPending ? 'motion-safe:animate-spin' : ''
                    }`}
                  />
                  {renewReservationMutation.isPending
                    ? 'Reactivando...'
                    : 'Reactivar reserva (15 min)'}
                </Button>
              </div>
            )}
          </div>

          {/* Resumen de Artículos con Fotos Claras */}
          <div className="border-border/80 bg-surface space-y-3 rounded-2xl border p-4 shadow-xs sm:p-5">
            <div className="border-border/60 flex items-center justify-between border-b pb-2.5">
              <span className="text-foreground text-xs font-bold">
                Artículos en el pedido ({order.items.length})
              </span>
              <span className="flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                <Truck className="size-3.5" /> Envío Gratuito
              </span>
            </div>

            <div className="divide-border/60 max-h-64 scrollbar-thin divide-y overflow-y-auto pr-1">
              {order.items.map((item: OrderItem) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 py-2.5 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.productName || 'Producto'}
                        className="bg-surface-muted border-border/70 size-11 shrink-0 rounded-lg border object-cover"
                      />
                    ) : (
                      <div className="bg-surface-muted border-border/70 text-foreground-subtle flex size-11 shrink-0 items-center justify-center rounded-lg border">
                        <Package className="size-5" aria-hidden="true" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-foreground truncate font-semibold">
                        {item.productName || `Artículo #${item.variantId.slice(0, 8)}`}
                      </p>
                      <p className="text-foreground-muted text-xs">
                        Cant: {item.quantity} ×{' '}
                        <MoneyAmount amount={item.unitPrice} currency={order.currency} />
                      </p>
                    </div>
                  </div>
                  <div className="text-foreground shrink-0 font-mono font-bold tabular-nums">
                    <MoneyAmount amount={item.totalPrice} currency={order.currency} />
                  </div>
                </div>
              ))}
            </div>

            {/* Desglose Económico */}
            <div className="border-border/60 text-foreground-muted space-y-1.5 border-t pt-3 text-xs">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="text-foreground font-mono tabular-nums">
                  <MoneyAmount amount={order.totalAmount} currency={order.currency} />
                </span>
              </div>
              <div className="flex justify-between">
                <span>Costo de Envío Nacional</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  GRATIS
                </span>
              </div>
              <div className="border-border/60 text-foreground flex justify-between border-t pt-2 text-sm font-bold">
                <span>Total</span>
                <span className="font-mono text-base tabular-nums">
                  <MoneyAmount amount={order.totalAmount} currency={order.currency} />
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
