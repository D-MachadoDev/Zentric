import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Input,
  Skeleton,
} from '@zentric/ui';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Package,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { useState } from 'react';
import {
  type Order,
  type OrderItem,
  type OrderListItem,
  OrderStatus,
  useOrderQuery,
  useOrdersQuery,
  useRequestReturnMutation,
} from '../../core';
import { validateReturnRequest } from './returnValidation';

/**
 * Solicitud de Devolución para el Comprador (Frontend-Role-Modules sección 2.4 y Frontend-User-Flows sección 5).
 * Valida que el pedido esté en Delivered, permite seleccionar la variante física a devolver
 * y registra la solicitud técnica en el backend. La bodega de recepción la resuelve el sistema.
 */
export function RequestReturnPage() {
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as { orderId?: string };

  const { data: deliveredOrders, isLoading: isLoadingOrders } = useOrdersQuery(
    OrderStatus.Delivered,
  );

  const requestReturnMutation = useRequestReturnMutation();

  const [selectedOrderId, setSelectedOrderId] = useState<string>(search?.orderId ?? '');
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [quantity, setQuantity] = useState<number>(1);
  const [acceptedTerms, setAcceptedTerms] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Consultar detalle del pedido seleccionado
  const { data: selectedOrderData } = useOrderQuery(selectedOrderId);
  const selectedOrder = selectedOrderData as Order | undefined;

  const orderItems: OrderItem[] = selectedOrder?.items ?? [];
  const selectedItem = orderItems.find((item) => item.variantId === selectedVariantId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validateReturnRequest({
      orderId: selectedOrderId,
      variantId: selectedVariantId,
      quantity,
      purchasedQuantity: selectedItem?.quantity ?? 0,
      acceptedTerms,
    });
    if (validationError) {
      setFeedback({ type: 'error', message: validationError });
      return;
    }

    try {
      await requestReturnMutation.mutateAsync({
        customerOrderId: selectedOrderId,
        variantId: selectedVariantId,
        quantity,
      });

      setFeedback({
        type: 'success',
        message:
          'Solicitud de devolución registrada exitosamente. Pendiente de recepción física en bodega.',
      });

      setTimeout(() => {
        void navigate({ to: '/buyer/orders' });
      }, 2000);
    } catch (error: unknown) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Error al registrar la devolución.',
      });
    }
  };

  return (
    <div className="animate-in fade-in slide-in-from-bottom-4 mx-auto max-w-3xl space-y-6 duration-500">
      {/* Header */}
      <div className="border-border flex items-center gap-4 border-b pb-4">
        <Link
          to="/buyer/orders"
          aria-label="Volver a mis pedidos"
          className="hover:bg-surface-muted text-foreground-muted hover:text-foreground focus-visible:ring-brand/30 rounded-lg p-2 transition-colors focus-visible:ring-2 focus-visible:outline-none"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </Link>
        <div>
          <h1 className="text-foreground flex items-center gap-2 text-2xl font-bold tracking-tight">
            <RotateCcw className="text-brand h-6 w-6" aria-hidden="true" />
            Solicitud de Devolución
          </h1>
          <p className="text-foreground-muted mt-1 text-sm">
            Proceso de devolución asistido (Garantía Legal de 30 días). Selecciona el
            pedido entregado y el artículo a devolver.
          </p>
        </div>
      </div>

      {feedback && (
        <Alert
          variant={feedback.type === 'success' ? 'default' : 'destructive'}
          className={
            feedback.type === 'success'
              ? 'border-success/30 bg-success/10 text-success'
              : 'border-destructive/30 bg-destructive/10 text-destructive'
          }
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          ) : (
            <AlertCircle className="h-4 w-4" aria-hidden="true" />
          )}
          <AlertTitle className="text-sm font-bold">
            {feedback.type === 'success' ? 'Éxito' : 'Error'}
          </AlertTitle>
          <AlertDescription className="text-xs">{feedback.message}</AlertDescription>
        </Alert>
      )}

      <form
        onSubmit={handleSubmit}
        noValidate
        className="bg-surface border-border space-y-6 rounded-2xl border p-6 shadow-sm"
      >
        {/* Selección de Pedido */}
        <div className="space-y-2">
          <label
            htmlFor="return-order-select"
            className="text-foreground-muted block text-xs font-semibold tracking-wider uppercase"
          >
            1. Pedido Entregado
          </label>
          {isLoadingOrders ? (
            <Skeleton className="h-10 w-full" />
          ) : (deliveredOrders ?? []).length === 0 ? (
            <div className="border-warning/30 bg-warning/10 text-warning rounded-lg border p-4 text-xs">
              No cuenta con pedidos en estado Entregado para solicitar devoluciones.
            </div>
          ) : (
            <select
              id="return-order-select"
              value={selectedOrderId}
              onChange={(e) => {
                setSelectedOrderId(e.target.value);
                setSelectedVariantId('');
              }}
              className="border-border bg-surface-muted text-foreground focus-visible:border-brand focus-visible:ring-brand/25 w-full rounded-lg border px-3.5 py-2 text-sm focus-visible:ring-2 focus-visible:outline-none"
            >
              <option value="">-- Seleccionar Pedido --</option>
              {(deliveredOrders ?? []).map((order: OrderListItem) => (
                <option key={order.id} value={order.id}>
                  Orden #{order.id.slice(0, 8)} -{' '}
                  {new Date(order.createdAt).toLocaleDateString('es-CO')}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Selección de Variante */}
        {selectedOrder && (
          <div className="animate-in fade-in space-y-4">
            <div className="space-y-2">
              <span
                id="return-item-label"
                className="text-foreground-muted block text-xs font-semibold tracking-wider uppercase"
              >
                2. Artículo a Devolver
              </span>
              <fieldset
                className="m-0 grid grid-cols-1 gap-3 border-0 p-0"
                aria-labelledby="return-item-label"
              >
                {orderItems.map((item: OrderItem) => (
                  <button
                    type="button"
                    key={item.id}
                    onClick={() => {
                      setSelectedVariantId(item.variantId);
                      setQuantity(1);
                    }}
                    aria-pressed={selectedVariantId === item.variantId}
                    className={`focus-visible:ring-brand/30 flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-left transition-all focus-visible:ring-2 focus-visible:outline-none ${
                      selectedVariantId === item.variantId
                        ? 'border-brand bg-brand/5'
                        : 'border-border bg-surface-muted hover:border-brand/50'
                    }`}
                  >
                    <div className="bg-surface border-border/50 flex h-10 w-10 items-center justify-center rounded-lg border">
                      <Package
                        className="text-foreground-muted h-5 w-5"
                        aria-hidden="true"
                      />
                    </div>
                    <div className="flex-1">
                      <p className="text-foreground text-sm font-medium">
                        {item.productName ?? 'Artículo de compra'}
                      </p>
                      <p className="text-foreground-muted text-xs tabular-nums">
                        {item.sku ? `SKU: ${item.sku} · ` : ''}Cantidad comprada:{' '}
                        {item.quantity}
                      </p>
                    </div>
                    {selectedVariantId === item.variantId && (
                      <CheckCircle2 className="text-brand h-5 w-5" aria-hidden="true" />
                    )}
                  </button>
                ))}
              </fieldset>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <label
                  htmlFor="return-quantity"
                  className="text-foreground-muted block text-xs font-semibold tracking-wider uppercase"
                >
                  3. Cantidad a Devolver
                </label>
                <Input
                  id="return-quantity"
                  type="number"
                  min={1}
                  max={selectedItem?.quantity ?? 1}
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                  className="bg-surface-muted border-border text-foreground"
                />
              </div>
            </div>
          </div>
        )}

        {/* Advertencia Legal / Dominio */}
        <div className="border-warning/30 bg-warning/10 space-y-1 rounded-xl border p-4 text-xs">
          <div className="text-warning flex items-center gap-2 text-sm font-semibold">
            <ShieldAlert className="h-4 w-4" />
            Condiciones de Devolución (Garantía Legal)
          </div>
          <p className="text-foreground-muted leading-relaxed">
            Tienes hasta 30 días corridos desde la entrega para solicitar la devolución.
            Al registrar la solicitud, un Operador Logístico inspeccionará el paquete
            físico en bodega. Si el dictamen es favorable, el vendedor podrá aprobar el
            reingreso como stock usado y se autorizará el reembolso financiero.
          </p>
        </div>

        {/* Aceptación de términos */}
        <label className="text-foreground-muted flex cursor-pointer items-start gap-2 text-xs">
          <input
            type="checkbox"
            checked={acceptedTerms}
            onChange={(e) => setAcceptedTerms(e.target.checked)}
            className="border-border accent-brand focus-visible:ring-brand/30 mt-0.5 size-4 rounded focus-visible:ring-2 focus-visible:outline-none"
          />
          <span>
            Acepto los{' '}
            <Link to="/terms" className="text-brand font-medium underline">
              Términos y Condiciones
            </Link>{' '}
            y las Políticas de Devolución de Zentric (estilo Mercado Libre: el comprador
            asume el envío de vuelta salvo defecto de fábrica).
          </span>
        </label>

        {/* Botón de Envío */}
        <Button
          type="submit"
          disabled={
            !selectedOrderId ||
            !selectedVariantId ||
            !acceptedTerms ||
            requestReturnMutation.isPending
          }
          className="bg-brand hover:bg-brand-strong text-primary-foreground h-11 w-full rounded-lg text-sm font-semibold shadow-xs disabled:opacity-40"
        >
          {requestReturnMutation.isPending ? (
            <span className="flex items-center gap-2">
              <RotateCcw
                className="h-4 w-4 motion-safe:animate-spin"
                aria-hidden="true"
              />
              Registrando solicitud...
            </span>
          ) : (
            <span className="flex items-center gap-2">
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Enviar Solicitud de Devolución
            </span>
          )}
        </Button>
      </form>
    </div>
  );
}
