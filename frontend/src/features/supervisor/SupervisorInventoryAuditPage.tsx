import { useState } from 'react';
import { AlertCircle, CheckCircle, Clock, RefreshCw, Sliders } from 'lucide-react';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Input,
  Skeleton,
  Pagination,
} from '@zentric/ui';
import {
  useAdjustInventoryMutation,
  useInventoriesPagedQuery,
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

/**
 * Estación de Auditoría Física de Existencias (/supervisor/inventory-audit).
 *
 * Frontend-Role-Modules.md sección 2.6 y AD * ÚNICA acción de mutación autorizada para el rol Supervisor (`InventoryAdjust`).
 * Registra ajustes verificados por conteo físico con motivo obligatorio y ventana
 * de idempotencia de 5 minutos, mostrando `AdjustInventoryResult` en `Geist Mono`.
 * Paginación server-side: el backend filtra, pagina y ordena; el frontend solo renderiza.
 */
export function SupervisorInventoryAuditPage() {
  const [targetInventoryId, setTargetInventoryId] = useState('');
  const [countedQuantity, setCountedQuantity] = useState<number>(0);
  const [reason, setReason] = useState('');
  const [page, setPage] = useState(1);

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
  const totalItems = pagedResult?.totalItems ?? 0;
  const totalPages = pagedResult?.totalPages ?? 0;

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
        'Debe seleccionar o especificar la posición de inventario a auditar.',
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
          : 'Error al registrar el ajuste de auditoría física.',
      );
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

  if (isError) {
    return (
      <div className="mx-auto w-full max-w-4xl space-y-6 p-6 sm:p-10">
        <Alert
          variant="destructive"
          className="border-destructive bg-destructive/10 text-destructive rounded-none border"
        >
          <AlertCircle className="text-destructive h-5 w-5" />
          <AlertTitle>Error al cargar posiciones de inventario</AlertTitle>
          <AlertDescription>
            {error instanceof Error
              ? error.message
              : 'Ocurrió un error inesperado al consultar el inventario.'}
          </AlertDescription>
        </Alert>
        <Button
          onClick={() => refetch()}
          variant="outline"
          pill={true}
          className="border-border text-foreground hover:bg-border transition-all active:scale-[0.98]"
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
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-foreground font-sans text-2xl font-bold tracking-tight sm:text-3xl">
              Estación de Auditoría de Stock por Conteo Físico
            </h1>
            <Badge
              variant="outline"
              pill
              className="border-border text-warning font-mono text-xs"
            >
              ADR-0021
            </Badge>
            <Badge
              variant="outline"
              pill
              className="border-border text-brand font-mono text-xs"
            >
              Política InventoryAdjust
            </Badge>
          </div>
          <p className="text-foreground-muted text-sm">
            Única mutación autorizada al Supervisor: registro de discrepancias verificadas
            por conteo físico con motivo obligatorio e idempotencia de 5 minutos.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          pill={true}
          onClick={() => refetch()}
          disabled={isFetching}
          className="border-border text-foreground-muted hover:text-foreground transition-all active:scale-[0.98]"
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
            <h2 className="text-foreground flex items-center gap-2 text-base font-bold tracking-wider uppercase">
              <Sliders className="text-warning h-4 w-4" />
              Acta de Conteo Físico en Bodega
            </h2>

            {serverError && (
              <Alert
                variant="destructive"
                className="border-destructive bg-destructive/10 text-destructive rounded-none border"
              >
                <AlertCircle className="text-destructive h-4 w-4" />
                <AlertTitle>Error en el ajuste de auditoría</AlertTitle>
                <AlertDescription className="text-xs">{serverError}</AlertDescription>
              </Alert>
            )}

            <form onSubmit={handleAdjustSubmit} className="space-y-5">
              {/* Posición de Inventario */}
              <div className="space-y-1.5">
                <label
                  htmlFor="audit-inventory-id"
                  className="text-foreground-muted text-xs font-semibold"
                >
                  Posición de Inventario Auditada (ID de Registro)
                </label>
                <Input
                  id="audit-inventory-id"
                  type="text"
                  placeholder="UUID del inventario o seleccione de la lista derecha"
                  value={targetInventoryId}
                  onChange={(e) => setTargetInventoryId(e.target.value)}
                  className="bg-surface-muted border-border text-foreground focus:border-warning rounded-none font-mono text-xs"
                />
              </div>

              {selectedInventory && (
                <div className="bg-surface-muted/50 border-border grid grid-cols-4 gap-2 rounded-none border p-3.5 text-center text-xs">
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
                  htmlFor="audit-counted-quantity"
                  className="text-foreground-muted text-xs font-semibold"
                >
                  Cantidad Física Verificada en Bodega (Mayor o igual a 0)
                </label>
                <Input
                  id="audit-counted-quantity"
                  type="number"
                  min={0}
                  value={countedQuantity}
                  onChange={(e) =>
                    setCountedQuantity(Number.parseInt(e.target.value, 10) || 0)
                  }
                  aria-invalid={Boolean(formErrors.countedQuantity)}
                  aria-describedby={
                    formErrors.countedQuantity
                      ? 'audit-counted-quantity-error'
                      : undefined
                  }
                  className="bg-surface-muted border-border text-foreground focus:border-warning rounded-none font-mono text-sm"
                />
                {formErrors.countedQuantity && (
                  <p
                    id="audit-counted-quantity-error"
                    data-testid="counted-quantity-error"
                    className="text-caption text-destructive"
                  >
                    {formErrors.countedQuantity}
                  </p>
                )}
              </div>

              {/* Motivo Obligatorio */}
              <div className="space-y-1.5">
                <label
                  htmlFor="audit-reason"
                  className="text-foreground-muted text-xs font-semibold"
                >
                  Motivo Obligatorio del Conteo Físico
                </label>
                <Input
                  id="audit-reason"
                  type="text"
                  placeholder="Ej. Disminución verificada en arqueo físico de pasillo B"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  aria-invalid={Boolean(formErrors.reason)}
                  aria-describedby={formErrors.reason ? 'audit-reason-error' : undefined}
                  className="bg-surface-muted border-border text-foreground placeholder:text-foreground-muted focus:border-warning rounded-none text-xs"
                />
                {formErrors.reason && (
                  <p
                    id="audit-reason-error"
                    data-testid="reason-error"
                    className="text-caption text-destructive"
                  >
                    {formErrors.reason}
                  </p>
                )}
              </div>

              <Button
                type="submit"
                pill={true}
                disabled={adjustMutation.isPending}
                className="bg-warning text-primary-foreground hover:bg-warning/90 w-full text-xs font-semibold transition-all active:scale-[0.98]"
              >
                {adjustMutation.isPending ? (
                  <>
                    <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> Procesando Acta...
                  </>
                ) : (
                  <>
                    <Sliders className="mr-2 h-4 w-4" /> Registrar Conteo Físico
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
                <h3 className="text-foreground font-sans text-sm font-bold">
                  Resultado del Ajuste de Auditoría (ADR-0021)
                </h3>
              </div>

              <div className="bg-surface-muted/50 border-border space-y-2 rounded-none border p-4 font-mono text-xs">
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

        {/* Lado Derecho (35%): Selector de Posiciones de Inventario ─────── */}
        <section className="space-y-6 lg:col-span-5">
          <div className="border-border bg-surface space-y-4 rounded-none border p-6">
            <div className="border-border flex items-center justify-between border-b pb-3">
              <h3 className="text-foreground font-sans text-xs font-bold tracking-wider uppercase">
                Posiciones de Inventario Auditables
              </h3>
              <span className="text-foreground-muted font-mono text-xs">
                {inventories.length} registros
              </span>
            </div>

            {inventories.length === 0 ? (
              <p className="text-foreground-muted py-6 text-center text-xs">
                No hay posiciones de inventario cargadas en la red.
              </p>
            ) : (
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
            )}
          </div>

          <div className="border-border bg-surface space-y-3 rounded-none border p-5">
            <div className="text-warning flex items-center gap-2 text-xs font-bold">
              <Clock className="h-4 w-4" />
              <span>Ventana de Idempotencia de 5 Minutos (ADR-0021)</span>
            </div>
            <p className="text-foreground-muted text-xs leading-relaxed">
              Los ajustes por conteo físico registrados por el Supervisor se procesan de
              manera idempotente en bloques de 5 minutos para prevenir duplicidades por
              reintentos de red durante el arqueo en almacén.
            </p>
          </div>
        </section>

        {totalPages > 1 && (
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            totalItems={totalItems}
            onPageChange={setPage}
            className="mt-6"
          />
        )}
      </div>
    </div>
  );
}
