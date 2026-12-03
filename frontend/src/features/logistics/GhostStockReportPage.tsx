import { useState } from 'react';
import { Link, useParams } from '@tanstack/react-router';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle,
  AlertCircle,
  RefreshCw,
  Ban,
} from 'lucide-react';
import { Button, Badge, Input, Alert, AlertTitle, AlertDescription } from '@zentric/ui';
import {
  useCancelGhostStockMutation,
  useProductsPagedQuery,
  useWarehousesQuery,
} from '../../core';
import { CancelGhostStockSchema } from '../../core';
import type { CancelGhostStockInput, Product, Warehouse } from '../../core';

interface GhostStockReportPageProps {
  fulfillmentId?: string;
}

export function GhostStockReportPage({ fulfillmentId }: GhostStockReportPageProps) {
  const params = useParams({ strict: false });
  const id = fulfillmentId ?? (params as Record<string, string>)?.id ?? '';

  const [formData, setFormData] = useState<CancelGhostStockInput>({
    fulfillmentOrderId: id,
    variantId: '',
    warehouseId: '',
    quantityToCancel: 1,
  });

  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [success, setSuccess] = useState<boolean>(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const cancelGhostMutation = useCancelGhostStockMutation();
  const { data: productsResult } = useProductsPagedQuery();
  const products = productsResult?.items ?? [];
  const { data: warehousesRaw } = useWarehousesQuery();
  const warehouses = Array.isArray(warehousesRaw)
    ? warehousesRaw
    : ((warehousesRaw as { items?: Warehouse[] } | null | undefined)?.items ?? []);
  const catalogVariants = products.flatMap((p: Product) =>
    (p.variants ?? []).map((v) => ({
      id: v.id,
      sku: v.sku,
      productName: p.name,
    })),
  );

  const handleFieldChange = (
    field: keyof CancelGhostStockInput,
    value: string | number,
  ) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    setFormErrors((prev) => {
      const copy = { ...prev };
      delete copy[field];
      return copy;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setFormErrors({});

    const payload = {
      ...formData,
      fulfillmentOrderId: id || formData.fulfillmentOrderId,
    };

    const validation = CancelGhostStockSchema.safeParse(payload);
    if (!validation.success) {
      const errMap: Record<string, string> = {};
      for (const err of validation.error.issues) {
        if (err.path[0]) {
          errMap[err.path[0] as string] = err.message;
        }
      }
      setFormErrors(errMap);
      return;
    }

    try {
      await cancelGhostMutation.mutateAsync(validation.data);
      setSuccess(true);
    } catch (err) {
      setServerError(
        err instanceof Error
          ? err.message
          : 'Error al reportar el quiebre por stock fantasma.',
      );
    }
  };

  return (
    <div className="w-full max-w-full space-y-8">
      {/* ── Encabezado ─────────────────────────────────────────────────── */}
      <div className="border-border flex flex-col justify-between gap-4 border-b pb-6 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Link
              to={id ? '/logistics/fulfillments/$id' : '/logistics/fulfillments'}
              params={id ? { id } : undefined}
              className="text-foreground-muted hover:text-foreground mr-1 transition-colors"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <h1 className="text-foreground font-sans text-2xl font-bold tracking-tight sm:text-3xl">
              Reporte de Stock Fantasma
            </h1>
            <Badge
              variant="outline"
              className="border-destructive/30 text-destructive font-mono text-xs"
            >
              ADR-0014 / ADR-0022
            </Badge>
          </div>
          <p className="text-foreground-muted text-sm">
            Notificación de discrepancia física en bodega: cancela el despacho y revierte
            fondos al comprador.
          </p>
        </div>
      </div>

      {success ? (
        <div className="border-brand/40 bg-surface space-y-6 rounded-none border p-8 text-center">
          <CheckCircle className="text-brand mx-auto h-10 w-10" />
          <div className="space-y-2">
            <h3 className="text-foreground font-sans text-lg font-bold">
              Quiebre por Stock Fantasma Notificado
            </h3>
            <p className="text-foreground-muted mx-auto max-w-md text-xs leading-relaxed">
              La orden de despacho #{id.substring(0, 8)} ha sido cancelada. Las unidades
              no existentes han sido ajustadas en la bodega física y el pedido pasará a
              liquidación de saldo para el comprador.
            </p>
          </div>

          <Link to="/logistics/fulfillments">
            <Button
              pill={true}
              fillOnHover={true}
              className="bg-brand text-primary-foreground hover:bg-brand/90 text-xs font-semibold"
            >
              Volver a la Cola de Despachos
            </Button>
          </Link>
        </div>
      ) : (
        <div className="border-destructive/30 bg-surface space-y-6 rounded-none border p-6 sm:p-8">
          <Alert
            variant="destructive"
            className="border-destructive bg-destructive/10 text-destructive rounded-none"
          >
            <AlertTriangle className="text-destructive h-4 w-4" />
            <AlertTitle>Acción Crítica e Irreversible</AlertTitle>
            <AlertDescription className="text-xs">
              Al reportar este quiebre, se cancelará inmediatamente el despacho físico y
              se desencadenará la anulación de comprobantes y devolución de dinero al
              cliente (ADR-0022).
            </AlertDescription>
          </Alert>

          {serverError && (
            <Alert
              variant="destructive"
              className="border-destructive bg-destructive/10 text-destructive rounded-none"
            >
              <AlertCircle className="text-destructive h-4 w-4" />
              <AlertTitle>Error en el reporte</AlertTitle>
              <AlertDescription className="text-xs">{serverError}</AlertDescription>
            </Alert>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* ID de Despacho */}
            <div className="space-y-1.5">
              <label
                htmlFor="fulfillment-order-id"
                className="text-foreground-muted text-xs font-semibold"
              >
                ID de la Orden de Despacho (UUID)
              </label>
              <Input
                id="fulfillment-order-id"
                type="text"
                placeholder="UUID del despacho"
                value={formData.fulfillmentOrderId}
                onChange={(e) => handleFieldChange('fulfillmentOrderId', e.target.value)}
                aria-invalid={Boolean(formErrors.fulfillmentOrderId)}
                aria-describedby={
                  formErrors.fulfillmentOrderId ? 'fulfillment-order-id-error' : undefined
                }
                className="bg-surface-muted border-border text-foreground focus:border-destructive rounded-none font-mono text-xs"
              />
              {formErrors.fulfillmentOrderId && (
                <p
                  id="fulfillment-order-id-error"
                  className="text-caption text-destructive"
                >
                  {formErrors.fulfillmentOrderId}
                </p>
              )}
            </div>

            {/* Variante */}
            <div className="space-y-1.5">
              <label
                htmlFor="variant-id"
                className="text-foreground-muted text-xs font-semibold"
              >
                ID de la Variante con Quiebre Físico (UUID)
              </label>
              {catalogVariants.length > 0 && (
                <select
                  value={formData.variantId}
                  onChange={(e) => handleFieldChange('variantId', e.target.value)}
                  aria-label="Seleccionar variante con quiebre"
                  className="bg-surface-muted border-border text-foreground focus-visible:border-destructive focus-visible:ring-destructive/30 focus-visible:ring-offset-background w-full rounded-none border px-3 py-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
                >
                  <option value="">
                    -- Seleccionar variante del catálogo o ingresar UUID --
                  </option>
                  {catalogVariants.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.sku} — {v.productName}
                    </option>
                  ))}
                </select>
              )}
              <Input
                id="variant-id"
                type="text"
                placeholder="UUID de la variante que no se encuentra en bodega"
                value={formData.variantId}
                onChange={(e) => handleFieldChange('variantId', e.target.value)}
                aria-invalid={Boolean(formErrors.variantId)}
                aria-describedby={formErrors.variantId ? 'variant-id-error' : undefined}
                className="bg-surface-muted border-border text-foreground focus:border-destructive rounded-none font-mono text-xs"
              />
              {formErrors.variantId && (
                <p id="variant-id-error" className="text-caption text-destructive">
                  {formErrors.variantId}
                </p>
              )}
            </div>

            {/* Bodega */}
            <div className="space-y-1.5">
              <label
                htmlFor="warehouse-id"
                className="text-foreground-muted text-xs font-semibold"
              >
                ID de la Bodega Física del Quiebre (UUID)
              </label>
              {warehouses.length > 0 && (
                <select
                  value={formData.warehouseId}
                  onChange={(e) => handleFieldChange('warehouseId', e.target.value)}
                  aria-label="Seleccionar bodega del quiebre"
                  className="bg-surface-muted border-border text-foreground focus-visible:border-destructive focus-visible:ring-destructive/30 focus-visible:ring-offset-background w-full rounded-none border px-3 py-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
                >
                  <option value="">
                    -- Seleccionar bodega física o ingresar UUID --
                  </option>
                  {warehouses.map((w: Warehouse) => (
                    <option key={w.id} value={w.id}>
                      {w.name} — {w.location}
                    </option>
                  ))}
                </select>
              )}
              <Input
                id="warehouse-id"
                type="text"
                placeholder="UUID de la bodega donde ocurrió el faltante"
                value={formData.warehouseId}
                onChange={(e) => handleFieldChange('warehouseId', e.target.value)}
                aria-invalid={Boolean(formErrors.warehouseId)}
                aria-describedby={
                  formErrors.warehouseId ? 'warehouse-id-error' : undefined
                }
                className="bg-surface-muted border-border text-foreground focus:border-destructive rounded-none font-mono text-xs"
              />
              {formErrors.warehouseId && (
                <p id="warehouse-id-error" className="text-caption text-destructive">
                  {formErrors.warehouseId}
                </p>
              )}
            </div>

            {/* Cantidad */}
            <div className="space-y-1.5">
              <label
                htmlFor="quantity-to-cancel"
                className="text-foreground-muted text-xs font-semibold"
              >
                Cantidad Faltante a Cancelar
              </label>
              <Input
                id="quantity-to-cancel"
                type="number"
                min={1}
                value={formData.quantityToCancel}
                onChange={(e) =>
                  handleFieldChange(
                    'quantityToCancel',
                    Number.parseInt(e.target.value, 10) || 0,
                  )
                }
                aria-invalid={Boolean(formErrors.quantityToCancel)}
                aria-describedby={
                  formErrors.quantityToCancel ? 'quantity-to-cancel-error' : undefined
                }
                className="bg-surface-muted border-border text-foreground focus:border-destructive rounded-none font-mono text-sm"
              />
              {formErrors.quantityToCancel && (
                <p
                  id="quantity-to-cancel-error"
                  className="text-caption text-destructive"
                >
                  {formErrors.quantityToCancel}
                </p>
              )}
            </div>

            <Button
              type="submit"
              pill={true}
              fillOnHover={true}
              disabled={cancelGhostMutation.isPending}
              className="bg-destructive hover:bg-destructive/90 text-destructive-foreground mt-2 w-full text-xs font-semibold transition-all active:scale-[0.98]"
            >
              {cancelGhostMutation.isPending ? (
                <>
                  <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> Cancelando
                  Despacho...
                </>
              ) : (
                <>
                  <Ban className="mr-2 h-4 w-4" /> Confirmar Quiebre y Cancelar Despacho
                </>
              )}
            </Button>
          </form>
        </div>
      )}
    </div>
  );
}
