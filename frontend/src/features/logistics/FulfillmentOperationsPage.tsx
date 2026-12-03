import { useState } from 'react';
import { Link, useParams } from '@tanstack/react-router';
import {
  Truck,
  Package,
  CheckCircle,
  AlertCircle,
  RefreshCw,
  ArrowLeft,
  AlertTriangle,
  Ban,
  ShieldCheck,
  Send,
  CheckCheck,
} from 'lucide-react';
import {
  Button,
  Badge,
  Skeleton,
  Alert,
  AlertTitle,
  AlertDescription,
} from '@zentric/ui';
import {
  useFulfillmentQuery,
  usePackFulfillmentMutation,
  useDispatchFulfillmentMutation,
  useDeliverFulfillmentMutation,
} from '../../core';
import { NOMBRES_DE_ESTADO_DE_DESPACHO } from '../../core';
import { FulfillmentStatus } from '../../core';

interface FulfillmentOperationsPageProps {
  fulfillmentId?: string;
}

export function FulfillmentOperationsPage({
  fulfillmentId,
}: FulfillmentOperationsPageProps) {
  const params = useParams({ strict: false });
  const id = fulfillmentId ?? (params as Record<string, string>)?.id ?? '';

  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const {
    data: fulfillment,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useFulfillmentQuery(id);

  const packMutation = usePackFulfillmentMutation();
  const dispatchMutation = useDispatchFulfillmentMutation();
  const deliverMutation = useDeliverFulfillmentMutation();

  const handlePack = async () => {
    setActionError(null);
    setActionSuccess(null);
    try {
      await packMutation.mutateAsync(id);
      setActionSuccess('Paquete empacado y verificado en bodega exitosamente.');
      void refetch();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Error al registrar empaque.');
    }
  };

  const handleDispatch = async () => {
    setActionError(null);
    setActionSuccess(null);
    try {
      await dispatchMutation.mutateAsync(id);
      setActionSuccess('Paquete despachado con guía asignada en ruta.');
      void refetch();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Error al registrar despacho.');
    }
  };

  const handleDeliver = async () => {
    setActionError(null);
    setActionSuccess(null);
    try {
      await deliverMutation.mutateAsync(id);
      setActionSuccess('Entrega certificada exitosamente al comprador final.');
      void refetch();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Error al certificar entrega.');
    }
  };

  if (isLoading) {
    return (
      <div className="w-full max-w-full space-y-8">
        <Skeleton className="bg-surface h-10 w-64 rounded-none" />
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <Skeleton className="border-border bg-surface h-96 rounded-none border lg:col-span-7" />
          <Skeleton className="border-border bg-surface h-96 rounded-none border lg:col-span-5" />
        </div>
      </div>
    );
  }

  if (isError || !fulfillment) {
    return (
      <div className="mx-auto w-full max-w-4xl space-y-6 p-6 sm:p-10">
        <Alert
          variant="destructive"
          className="border-destructive bg-destructive/10 text-destructive"
        >
          <AlertCircle className="text-destructive h-5 w-5" />
          <AlertTitle>Error al cargar el despacho</AlertTitle>
          <AlertDescription>
            {error instanceof Error
              ? error.message
              : 'No se encontró el despacho solicitado.'}
          </AlertDescription>
        </Alert>
        <Link to="/logistics/fulfillments">
          <Button
            variant="outline"
            className="border-border text-foreground hover:bg-border"
          >
            <ArrowLeft className="mr-2 h-4 w-4" /> Volver a Despachos
          </Button>
        </Link>
      </div>
    );
  }

  const isPendingPack = fulfillment.status === FulfillmentStatus.PendingPack;
  const isPacked = fulfillment.status === FulfillmentStatus.Packed;
  const isDispatched = fulfillment.status === FulfillmentStatus.Dispatched;
  const isDelivered = fulfillment.status === FulfillmentStatus.Delivered;
  const isCancelled = fulfillment.status === FulfillmentStatus.Cancelled;

  return (
    <div className="w-full max-w-full space-y-8">
      {/* ── Encabezado ─────────────────────────────────────────────────── */}
      <div className="border-border flex flex-col justify-between gap-4 border-b pb-6 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Link
              to="/logistics/fulfillments"
              className="text-foreground-muted hover:text-foreground mr-1 transition-colors"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <h1 className="text-foreground font-sans text-2xl font-bold tracking-tight sm:text-3xl">
              Estación Operativa de Despacho
            </h1>
            <Badge
              variant="outline"
              className="border-border text-brand font-mono text-xs"
            >
              #{fulfillment.id.substring(0, 8)}
            </Badge>
          </div>
          <p className="text-foreground-muted text-sm">
            Transición secuencial de empaque, despacho y entrega de paquetes en la red
            Zentric.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          pill={true}
          onClick={() => refetch()}
          disabled={isFetching}
          className="border-border text-foreground-muted hover:text-foreground"
        >
          <RefreshCw className={`mr-2 h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
          Refrescar
        </Button>
      </div>

      {/* ── Feedback de Operación ────────────────────────────────────────── */}
      {actionSuccess && (
        <Alert className="border-brand/40 bg-brand/10 text-brand rounded-none">
          <CheckCircle className="text-brand h-4 w-4" />
          <AlertTitle>Operación Exitosa</AlertTitle>
          <AlertDescription className="text-xs">{actionSuccess}</AlertDescription>
        </Alert>
      )}

      {actionError && (
        <Alert
          variant="destructive"
          className="border-destructive bg-destructive/10 text-destructive rounded-none"
        >
          <AlertCircle className="text-destructive h-4 w-4" />
          <AlertTitle>Error en la Operación</AlertTitle>
          <AlertDescription className="text-xs">{actionError}</AlertDescription>
        </Alert>
      )}

      {/* ── Split-Frame (60% / 40%) ─────────────────────────────────────── */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* Lado Izquierdo (60%): Expediente de Despacho y Guías ──────────── */}
        <section className="space-y-6 lg:col-span-7">
          <div className="border-border bg-surface space-y-6 rounded-none border p-6 sm:p-8">
            <div className="border-border flex items-center justify-between border-b pb-4">
              <div>
                <span className="text-foreground-muted block font-mono text-[11px]">
                  ORDEN DE ENVÍO
                </span>
                <h3 className="text-foreground mt-0.5 text-lg font-bold">
                  Despacho #{fulfillment.id}
                </h3>
              </div>
              <Badge
                variant="outline"
                className={`font-mono text-xs ${
                  fulfillment.status === FulfillmentStatus.PendingPack
                    ? 'border-warning/40 text-warning bg-warning/10'
                    : fulfillment.status === FulfillmentStatus.Packed ||
                        fulfillment.status === FulfillmentStatus.Dispatched
                      ? 'border-brand/40 text-brand bg-brand/10'
                      : fulfillment.status === FulfillmentStatus.Delivered
                        ? 'border-success/40 text-success bg-success/10'
                        : 'border-destructive/30 text-destructive bg-destructive/10'
                }`}
              >
                {NOMBRES_DE_ESTADO_DE_DESPACHO[fulfillment.status] ?? fulfillment.status}
              </Badge>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div className="bg-surface-muted/60 border-border rounded-none border p-3.5">
                <span className="text-foreground-muted block font-sans text-[11px]">
                  Pedido Relacionado
                </span>
                <span className="text-foreground mt-1 block font-mono font-semibold">
                  #{fulfillment.customerOrderId}
                </span>
              </div>

              <div className="bg-surface-muted/60 border-border rounded-none border p-3.5">
                <span className="text-foreground-muted block font-sans text-[11px]">
                  Vendedor Titular
                </span>
                <span className="text-brand mt-1 block font-semibold">
                  Vendedor #{fulfillment.vendorId.substring(0, 8)}
                </span>
                <span className="text-2xs text-foreground-muted mt-0.5 block font-mono">
                  ID: {fulfillment.vendorId}
                </span>
              </div>
            </div>

            {/* Guías y Envíos Físicos */}
            <div className="space-y-3">
              <h4 className="text-foreground-muted flex items-center gap-2 font-sans text-xs font-bold tracking-wider uppercase">
                <Truck className="text-brand h-4 w-4" />
                Envíos y Guías de Transporte
              </h4>

              {fulfillment.shipments && fulfillment.shipments.length > 0 ? (
                <div className="divide-border border-border divide-y overflow-hidden rounded-none border">
                  {fulfillment.shipments.map((s, idx) => (
                    <div
                      key={s.id || idx}
                      className="bg-surface-muted/40 flex items-center justify-between p-3 text-xs"
                    >
                      <div>
                        <span className="text-foreground font-mono">
                          Guía: {s.trackingNumber}
                        </span>
                        <span className="text-foreground-muted block font-mono text-[11px]">
                          Bodega: #{s.warehouseId.substring(0, 8)}
                        </span>
                      </div>
                      <Badge
                        variant="outline"
                        className="border-border text-brand font-mono text-[10px]"
                      >
                        Asignada
                      </Badge>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="bg-surface-muted/40 border-border text-foreground-muted rounded-none border p-4 text-xs">
                  Guías de transporte pendientes de generación por transportadora.
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Lado Derecho (40%): Estación de Transición Secuencial ─────────── */}
        <section className="space-y-6 lg:col-span-5">
          <div className="border-border bg-surface space-y-5 rounded-none border p-6">
            <h3 className="text-foreground flex items-center gap-2 font-sans text-xs font-bold tracking-wider uppercase">
              <Package className="text-brand h-4 w-4" />
              Transición de Estado
            </h3>

            {/* Botón de Empaque */}
            {isPendingPack && (
              <div className="space-y-3">
                <p className="text-foreground-muted text-xs leading-relaxed">
                  El paquete se encuentra en cola de empaque. Verifique unidades físicas
                  en bodega antes de sellar.
                </p>
                <Button
                  onClick={handlePack}
                  pill={true}
                  fillOnHover={true}
                  disabled={packMutation.isPending}
                  className="bg-brand text-primary-foreground hover:bg-brand/90 w-full text-xs font-semibold transition-all active:scale-[0.98]"
                >
                  <Package className="mr-2 h-4 w-4" />
                  {packMutation.isPending ? 'Empacando...' : 'Registrar Empaque'}
                </Button>
              </div>
            )}

            {/* Botón de Despacho */}
            {isPacked && (
              <div className="space-y-3">
                <p className="text-foreground-muted text-xs leading-relaxed">
                  El paquete está sellado y listo en muelle de carga. Registre la salida
                  con la transportadora.
                </p>
                <Button
                  onClick={handleDispatch}
                  pill={true}
                  fillOnHover={true}
                  disabled={dispatchMutation.isPending}
                  className="bg-warning text-primary-foreground hover:bg-warning/90 w-full text-xs font-semibold transition-all active:scale-[0.98]"
                >
                  <Send className="mr-2 h-4 w-4" />
                  {dispatchMutation.isPending ? 'Despachando...' : 'Despachar Paquete'}
                </Button>
              </div>
            )}

            {/* Botón Exclusivo de Entrega */}
            {isDispatched && (
              <div className="space-y-3">
                <p className="text-foreground-muted text-xs leading-relaxed">
                  El paquete se encuentra en tránsito. Certifique la entrega efectiva en
                  el domicilio del comprador.
                </p>
                <Button
                  onClick={handleDeliver}
                  pill={true}
                  fillOnHover={true}
                  disabled={deliverMutation.isPending}
                  className="bg-brand text-primary-foreground hover:bg-brand/90 w-full text-xs font-bold transition-all active:scale-[0.98]"
                >
                  <CheckCheck className="mr-2 h-4 w-4" />
                  {deliverMutation.isPending
                    ? 'Certificando...'
                    : 'Certificar Entrega al Comprador'}
                </Button>
              </div>
            )}

            {isDelivered && (
              <div className="bg-brand/10 border-brand/30 space-y-1 rounded-none border p-4 text-center">
                <CheckCircle className="text-brand mx-auto h-6 w-6" />
                <h4 className="text-brand text-xs font-bold tracking-wider uppercase">
                  Entrega Certificada
                </h4>
                <p className="text-foreground-muted text-[11px]">
                  Ciclo de despacho cerrado exitosamente. El comprador ha recibido el
                  producto.
                </p>
              </div>
            )}

            {isCancelled && (
              <div className="bg-destructive/10 border-destructive/30 space-y-1 rounded-none border p-4 text-center">
                <Ban className="text-destructive mx-auto h-6 w-6" />
                <h4 className="text-destructive text-xs font-bold tracking-wider uppercase">
                  Despacho Cancelado
                </h4>
                {fulfillment.cancellationReason && (
                  <p className="text-destructive font-mono text-[11px]">
                    {fulfillment.cancellationReason}
                  </p>
                )}
              </div>
            )}

            {/* Acción de Quiebre por Stock Fantasma (AD) */}
            {!isDelivered && !isCancelled && (
              <div className="border-border border-t pt-3">
                <Link
                  to="/logistics/fulfillments/$id/ghost-stock"
                  params={{ id: fulfillment.id }}
                >
                  <Button
                    variant="outline"
                    pill={true}
                    className="border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive w-full text-xs"
                  >
                    <AlertTriangle className="mr-1.5 h-3.5 w-3.5" />
                    Reportar Quiebre de Stock Fantasma
                  </Button>
                </Link>
              </div>
            )}
          </div>

          <div className="border-border bg-surface space-y-2 rounded-none border p-5">
            <div className="text-brand flex items-center gap-2 text-xs font-semibold">
              <ShieldCheck className="h-4 w-4" />
              <span>Potestad Exclusiva de Entrega</span>
            </div>
            <p className="text-foreground-muted text-[11px] leading-relaxed">
              La certificación de entrega es potestad exclusiva del Operador Logístico. El
              Vendedor no puede ejecutar esta acción, para prevenir fraudes en la
              liquidación de fondos.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
