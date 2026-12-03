import { useState } from 'react';
import { Sliders, CheckCircle, AlertCircle, RefreshCw, Clock } from 'lucide-react';
import {
  Button,
  Badge,
  Input,
  Skeleton,
  Alert,
  AlertTitle,
  AlertDescription,
} from '@zentric/ui';
import {
  useInventoriesPagedQuery,
  useAdjustInventoryMutation,
  useProductsPagedQuery,
  useWarehousesQuery,
} from '../../core';
import { AdjustInventorySchema } from '../../core';
import type {
  AdjustInventoryResult,
  Inventory,
  ListInventoriesPagedParams,
  Product,
  Warehouse,
} from '../../core';

export function InventoryAdjustPage() {
  const [targetInventoryId, setTargetInventoryId] = useState('');
  const [countedQuantity, setCountedQuantity] = useState<number>(0);
  const [reason, setReason] = useState('');
  const [page] = useState(1);

  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [adjustmentResult, setAdjustmentResult] = useState<AdjustInventoryResult | null>(
    null,
  );
  const [serverError, setServerError] = useState<string | null>(null);

  // Pagination params for server-side pagination
  const params: ListInventoriesPagedParams = {
    page: page - 1, // backend uses 0-based
    size: 20,
  };

  const {
    data: pagedResult,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useInventoriesPagedQuery(params);
  const inventories = pagedResult?.items ?? [];

  const { data: productsResult } = useProductsPagedQuery();
  const products = productsResult?.items ?? [];
  const { data: warehouses = [] } = useWarehousesQuery();

  const variantLabelMap = new Map<string, string>();
  products.forEach((p: Product) => {
    (p.variants ?? []).forEach((v) => {
      variantLabelMap.set(v.id, `${v.sku} · ${p.name}`);
    });
  });

  const warehouseLabelMap = new Map<string, string>(
    warehouses.map((w: Warehouse) => [w.id, w.name || w.location]),
  );

  const adjustMutation = useAdjustInventoryMutation();

  const selectedInventory = inventories.find(
    (inv: Inventory) => inv.id === targetInventoryId,
  );

  const handleSelectInventory = (inv: Inventory) => {
    setTargetInventoryId(inv.id);
    setCountedQuantity(inv.availableQuantity);
    setAdjustmentResult(null);
    setServerError(null);
    setFormErrors({});
  };

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setFormErrors({});
    setAdjustmentResult(null);

    if (!targetInventoryId.trim()) {
      setServerError(
        'Debe seleccionar o especificar la posición de inventario a ajustar.',
      );
      return;
    }

    const validation = AdjustInventorySchema.safeParse({
      countedQuantity,
      reason,
    });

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
      const res = await adjustMutation.mutateAsync({
        id: targetInventoryId.trim(),
        input: validation.data,
      });

      setAdjustmentResult(res);
      void refetch();
    } catch (err) {
      setServerError(
        err instanceof Error
          ? err.message
          : 'Error al registrar el ajuste físico de inventario.',
      );
    }
  };

  if (isLoading) {
    return (
      <div className="w-full max-w-full space-y-8">
        <Skeleton className="bg-surface h-10 w-64 rounded-none" />
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <Skeleton className="bg-surface border-border h-96 rounded-none border lg:col-span-7" />
          <Skeleton className="bg-surface border-border h-96 rounded-none border lg:col-span-5" />
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="mx-auto w-full max-w-4xl space-y-6 p-6 sm:p-10">
        <Alert
          variant="destructive"
          className="border-destructive bg-destructive/10 text-destructive"
        >
          <AlertCircle className="text-destructive h-5 w-5" />
          <AlertTitle>Error al cargar inventarios</AlertTitle>
          <AlertDescription>
            {error instanceof Error ? error.message : 'Ocurrió un error inesperado.'}
          </AlertDescription>
        </Alert>
        <Button
          onClick={() => refetch()}
          variant="outline"
          className="border-border text-foreground hover:bg-border"
        >
          <RefreshCw className="mr-2 h-4 w-4" /> Reintentar
        </Button>
      </div>
    );
  }

  return (
    <div className="w-full max-w-full space-y-8">
      {/* ── Encabezado ─────────────────────────────────────────────────── */}
      <div className="border-border flex flex-col justify-between gap-4 border-b pb-6 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h1 className="text-foreground font-sans text-2xl font-bold tracking-tight sm:text-3xl">
              Ajuste de Inventario por Conteo Físico
            </h1>
            <Badge
              variant="outline"
              className="border-border text-warning font-mono text-xs"
            >
              ADR-0021
            </Badge>
          </div>
          <p className="text-foreground-muted text-sm">
            Conciliación atómica de existencias físicas en bodega con ventana de
            idempotencia de 5 minutos y motivo obligatorio.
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

      {/* ── Split-Frame (65% / 35%) ─────────────────────────────────────── */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* Lado Izquierdo (65%): Formulario de Ajuste y Resultado ───────── */}
        <section className="space-y-6 lg:col-span-7">
          <div className="border-border bg-surface space-y-6 rounded-none border p-6 sm:p-8">
            <h3 className="text-foreground flex items-center gap-2 text-base font-bold tracking-wider uppercase">
              <Sliders className="text-warning h-4 w-4" />
              Formulario de Conciliación Física
            </h3>

            {serverError && (
              <Alert
                variant="destructive"
                className="border-destructive bg-destructive/10 text-destructive rounded-none"
              >
                <AlertCircle className="text-destructive h-4 w-4" />
                <AlertTitle>Error en el ajuste</AlertTitle>
                <AlertDescription className="text-xs">{serverError}</AlertDescription>
              </Alert>
            )}

            <form onSubmit={handleAdjustSubmit} className="space-y-5">
              {/* Posición de Inventario */}
              <div className="space-y-1.5">
                <label
                  htmlFor="target-inventory-id"
                  className="text-foreground-muted text-xs font-semibold"
                >
                  Posición de Inventario (ID de Registro)
                </label>
                <Input
                  id="target-inventory-id"
                  type="text"
                  placeholder="UUID del inventario o seleccione de la lista derecha"
                  value={targetInventoryId}
                  onChange={(e) => setTargetInventoryId(e.target.value)}
                  className="bg-surface-muted border-border text-foreground focus:border-warning rounded-none font-mono text-xs"
                />
              </div>

              {selectedInventory && (
                <div className="bg-surface-muted/60 border-border grid grid-cols-4 gap-2 rounded-none border p-3.5 text-center text-xs">
                  <div>
                    <span className="text-foreground-muted block text-[10px] uppercase">
                      Disponible
                    </span>
                    <span className="text-foreground font-mono font-bold tabular-nums">
                      {selectedInventory.availableQuantity}
                    </span>
                  </div>
                  <div>
                    <span className="text-foreground-muted block text-[10px] uppercase">
                      Reservado
                    </span>
                    <span className="text-warning font-mono font-bold tabular-nums">
                      {selectedInventory.reservedQuantity}
                    </span>
                  </div>
                  <div>
                    <span className="text-foreground-muted block text-[10px] uppercase">
                      Usado
                    </span>
                    <span className="text-foreground-muted font-mono font-bold tabular-nums">
                      {selectedInventory.usedQuantity}
                    </span>
                  </div>
                  <div>
                    <span className="text-foreground-muted block text-[10px] uppercase">
                      Dañado
                    </span>
                    <span className="text-destructive font-mono font-bold tabular-nums">
                      {selectedInventory.damagedQuantity}
                    </span>
                  </div>
                </div>
              )}

              {/* Cantidad Física Contada */}
              <div className="space-y-1.5">
                <label
                  htmlFor="counted-quantity"
                  className="text-foreground-muted text-xs font-semibold"
                >
                  Cantidad Física Contada en Bodega (Mayor o igual a 0)
                </label>
                <Input
                  id="counted-quantity"
                  type="number"
                  min={0}
                  value={countedQuantity}
                  onChange={(e) =>
                    setCountedQuantity(Number.parseInt(e.target.value, 10) || 0)
                  }
                  aria-invalid={Boolean(formErrors.countedQuantity)}
                  aria-describedby={
                    formErrors.countedQuantity ? 'counted-quantity-error' : undefined
                  }
                  className="bg-surface-muted border-border text-foreground focus:border-warning rounded-none font-mono text-sm"
                />
                {formErrors.countedQuantity && (
                  <p
                    id="counted-quantity-error"
                    className="text-caption text-destructive"
                  >
                    {formErrors.countedQuantity}
                  </p>
                )}
                <p className="text-foreground-muted text-[11px]">
                  Corresponde al número real de unidades verificadas físicamente en el
                  almacén.
                </p>
              </div>

              {/* Motivo Obligatorio */}
              <div className="space-y-1.5">
                <label
                  htmlFor="adjust-reason"
                  className="text-foreground-muted text-xs font-semibold"
                >
                  Motivo Justificado del Ajuste (Auditoría)
                </label>
                <Input
                  id="adjust-reason"
                  type="text"
                  placeholder="Ej. Conteo físico trimestral / Merma por rotura / Corrección de ingreso"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  aria-invalid={Boolean(formErrors.reason)}
                  aria-describedby={formErrors.reason ? 'adjust-reason-error' : undefined}
                  className="bg-surface-muted border-border text-foreground placeholder:text-foreground-muted focus:border-warning rounded-none text-xs"
                />
                {formErrors.reason && (
                  <p id="adjust-reason-error" className="text-caption text-destructive">
                    {formErrors.reason}
                  </p>
                )}
              </div>

              <Button
                type="submit"
                pill={true}
                fillOnHover={true}
                disabled={adjustMutation.isPending}
                className="bg-warning text-primary-foreground hover:bg-warning/90 w-full text-xs font-semibold"
              >
                {adjustMutation.isPending ? (
                  <>
                    <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> Procesando
                    Ajuste...
                  </>
                ) : (
                  <>
                    <Sliders className="mr-2 h-4 w-4" /> Registrar Ajuste Físico
                  </>
                )}
              </Button>
            </form>
          </div>

          {/* Resultado Idempotente del Ajuste */}
          {adjustmentResult && (
            <div className="border-brand/40 bg-surface space-y-4 rounded-none border p-6">
              <div className="text-brand flex items-center gap-2">
                <CheckCircle className="h-5 w-5" />
                <h4 className="text-foreground font-sans text-sm font-bold">
                  Resultado del Ajuste (ADR-0021)
                </h4>
              </div>

              <div className="bg-surface-muted border-border space-y-2 rounded-none border p-4 font-mono text-xs">
                <div className="flex justify-between">
                  <span className="text-foreground-muted">ID de Ajuste:</span>
                  <span className="text-foreground">{adjustmentResult.adjustmentId}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-foreground-muted">Stock Anterior:</span>
                  <span className="text-foreground tabular-nums">
                    {adjustmentResult.previousAvailableQuantity} unidades
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-foreground-muted">Nuevo Stock Disponible:</span>
                  <span className="text-brand font-bold tabular-nums">
                    {adjustmentResult.newAvailableQuantity} unidades
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-foreground-muted">Variación Neta:</span>
                  <span className="text-warning tabular-nums">
                    {adjustmentResult.adjustedQuantity}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-foreground-muted">Motivo:</span>
                  <span className="text-foreground">{adjustmentResult.reason}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-foreground-muted">Fecha Conteo:</span>
                  <span className="text-foreground">{adjustmentResult.countedAt}</span>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Lado Derecho (35%): Selector de Inventarios y Reglas ─────────── */}
        <section className="space-y-6 lg:col-span-5">
          <div className="border-border bg-surface space-y-4 rounded-none border p-6">
            <div className="border-border flex items-center justify-between border-b pb-3">
              <h3 className="text-foreground font-sans text-xs font-bold tracking-wider uppercase">
                Posiciones de Inventario en Red
              </h3>
              <span className="text-foreground-muted font-mono text-xs">
                {inventories.length} registros
              </span>
            </div>

            <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
              {inventories.map((inv: Inventory) => {
                const isSelected = targetInventoryId === inv.id;
                const variantLabel = variantLabelMap.get(inv.variantId);
                const warehouseLabel = warehouseLabelMap.get(inv.warehouseId);
                return (
                  <div
                    key={inv.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleSelectInventory(inv)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleSelectInventory(inv);
                      }
                    }}
                    aria-pressed={isSelected}
                    className={`focus-visible:outline-ring cursor-pointer rounded-none border p-3 text-xs transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 ${
                      isSelected
                        ? 'border-warning bg-surface-muted'
                        : 'border-border bg-surface-muted/40 hover:bg-surface-muted'
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between">
                      <span className="text-brand font-mono">
                        Var: {inv.variantId.substring(0, 8)}...
                      </span>
                      <span className="text-foreground font-mono font-semibold tabular-nums">
                        {inv.availableQuantity} Disp.
                      </span>
                    </div>
                    {(variantLabel || warehouseLabel) && (
                      <div className="text-foreground mb-1 truncate font-sans text-[11px]">
                        {variantLabel ?? 'Variante catalogada'}{' '}
                        {warehouseLabel ? `· ${warehouseLabel}` : ''}
                      </div>
                    )}
                    <div className="text-foreground-muted flex justify-between font-mono text-[11px]">
                      <span>Bod: #{inv.warehouseId.substring(0, 8)}</span>
                      <span>ID: #{inv.id.substring(0, 8)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="border-border bg-surface space-y-3 rounded-none border p-5">
            <div className="text-warning flex items-center gap-2 text-xs font-bold">
              <Clock className="h-4 w-4" />
              <span>Garantía de Idempotencia (ADR-0021)</span>
            </div>
            <p className="text-foreground-muted text-xs leading-relaxed">
              El ajuste físico utiliza una clave de idempotencia temporal calculada a
              partir de la posición de inventario y la ventana de 5 minutos. Un conteo
              duplicado dentro del umbral devuelve la respuesta ya registrada, sin generar
              desfasajes dobles.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
