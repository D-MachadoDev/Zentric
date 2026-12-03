import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import {
  Truck,
  Plus,
  Search,
  RefreshCw,
  AlertCircle,
  CheckCircle,
  PackageCheck,
  ArrowUpRight,
} from 'lucide-react';
import {
  Button,
  Badge,
  Input,
  Skeleton,
  Alert,
  AlertTitle,
  AlertDescription,
  Pagination,
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@zentric/ui';
import {
  useFulfillmentsPagedQuery,
  useCreateFulfillmentMutation,
  usePackFulfillmentMutation,
  useDispatchFulfillmentMutation,
  useDeliverFulfillmentMutation,
} from '../../core';
import { CreateFulfillmentSchema } from '../../core';
import { NOMBRES_DE_ESTADO_DE_DESPACHO } from '../../core';
import type {
  CreateFulfillmentInput,
  FulfillmentOrder,
  ListFulfillmentsPagedParams,
} from '../../core';
import { FulfillmentStatus } from '../../core';

/**
 * Monitoreo de Despachos y Cancelaciones por Quiebre (/logistics/fulfillments).
 *
 * Frontend-Role-Modules.md sección 2.6:
 * Supervisión en modo sólo lectura de todas las órdenes de fulfillment en la red
 * logística (`GET /api/logistics/fulfillments`), incluyendo guías y motivos de
 * cancelación por stock fantasma (AD/ AD). Cero botones de mutación.
 * Paginación server-side: el backend filtra, pagina y ordena; el frontend solo renderiza.
 */
export function LogisticsFulfillmentsPage() {
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);

  // Formulario nuevo despacho
  const [formData, setFormData] = useState<CreateFulfillmentInput>({
    customerOrderId: '',
    vendorId: '',
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [createSuccess, setCreateSuccess] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);

  const parsedStatus =
    statusFilter === 'All' ? undefined : (statusFilter as FulfillmentStatus);

  // Pagination params for server-side pagination
  const params: ListFulfillmentsPagedParams = {
    status: parsedStatus,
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
  } = useFulfillmentsPagedQuery(params);
  const fulfillments = pagedResult?.items ?? [];
  const totalItems = pagedResult?.totalItems ?? 0;
  const totalPages = pagedResult?.totalPages ?? 0;

  const createMutation = useCreateFulfillmentMutation();
  const packMutation = usePackFulfillmentMutation();
  const dispatchMutation = useDispatchFulfillmentMutation();
  const deliverMutation = useDeliverFulfillmentMutation();

  const pendingPackTotal = fulfillments.filter(
    (f: FulfillmentOrder) => f.status === FulfillmentStatus.PendingPack,
  ).length;
  const packedTotal = fulfillments.filter(
    (f: FulfillmentOrder) => f.status === FulfillmentStatus.Packed,
  ).length;
  const dispatchedTotal = fulfillments.filter(
    (f: FulfillmentOrder) => f.status === FulfillmentStatus.Dispatched,
  ).length;
  const deliveredTotal = fulfillments.filter(
    (f: FulfillmentOrder) => f.status === FulfillmentStatus.Delivered,
  ).length;

  const handleQuickPack = async (id: string) => {
    try {
      await packMutation.mutateAsync(id);
      void refetch();
    } catch {
      // Manejado en estado
    }
  };

  const handleQuickDispatch = async (id: string) => {
    try {
      await dispatchMutation.mutateAsync(id);
      void refetch();
    } catch {
      // Manejado en estado
    }
  };

  const handleQuickDeliver = async (id: string) => {
    try {
      await deliverMutation.mutateAsync(id);
      void refetch();
    } catch {
      // Manejado en estado
    }
  };

  const filteredFulfillments = fulfillments.filter((ful: FulfillmentOrder) => {
    const matchesSearch =
      !searchTerm.trim() ||
      ful.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
      ful.customerOrderId.toLowerCase().includes(searchTerm.toLowerCase()) ||
      ful.vendorId.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesStatus = statusFilter === 'All' || ful.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setCreateSuccess(null);
    setFormErrors({});

    const validation = CreateFulfillmentSchema.safeParse(formData);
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
      const newId = await createMutation.mutateAsync(validation.data);
      setCreateSuccess(`Orden de despacho creada con ID #${newId.substring(0, 8)}...`);
      setFormData({ customerOrderId: '', vendorId: '' });
      void refetch();
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : 'Error al registrar orden de despacho.',
      );
    }
  };

  if (isLoading) {
    return (
      <div className="w-full max-w-full space-y-8">
        <Skeleton className="bg-surface h-10 w-64 rounded-none" />
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <Skeleton className="border-border bg-surface h-96 rounded-none border lg:col-span-8" />
          <Skeleton className="border-border bg-surface h-96 rounded-none border lg:col-span-4" />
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
          <AlertTitle>Error al cargar despachos</AlertTitle>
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
              Cola de Despachos y Operaciones Logísticas
            </h1>
            <Badge
              variant="outline"
              className="border-border text-brand font-mono text-xs"
            >
              {fulfillments.length} Envíos
            </Badge>
          </div>
          <p className="text-foreground-muted text-sm">
            Monitoreo y ejecución de empaque, despacho y entrega de paquetes en la red
            logística.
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

      {/* ── Cinta KPI de Muelle y Transporte (Filtro 1-clic) ────────────── */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <button
          type="button"
          onClick={() =>
            setStatusFilter(
              statusFilter === FulfillmentStatus.PendingPack
                ? 'All'
                : FulfillmentStatus.PendingPack,
            )
          }
          className={`rounded-none border p-4 text-left transition-colors ${
            statusFilter === FulfillmentStatus.PendingPack
              ? 'border-warning bg-warning/10'
              : 'border-border bg-surface hover:border-warning/50'
          }`}
        >
          <span className="text-foreground-muted block font-mono text-[11px] tracking-wider uppercase">
            1. Por Empacar
          </span>
          <span className="text-warning mt-1 block font-mono text-2xl font-bold tabular-nums">
            {pendingPackTotal}
          </span>
          <span className="text-foreground-muted font-mono text-[10px]">
            En cola de preparación
          </span>
        </button>

        <button
          type="button"
          onClick={() =>
            setStatusFilter(
              statusFilter === FulfillmentStatus.Packed
                ? 'All'
                : FulfillmentStatus.Packed,
            )
          }
          className={`rounded-none border p-4 text-left transition-colors ${
            statusFilter === FulfillmentStatus.Packed
              ? 'border-brand bg-brand/10'
              : 'border-border bg-surface hover:border-brand/50'
          }`}
        >
          <span className="text-foreground-muted block font-mono text-[11px] tracking-wider uppercase">
            2. En Muelle
          </span>
          <span className="text-brand mt-1 block font-mono text-2xl font-bold tabular-nums">
            {packedTotal}
          </span>
          <span className="text-foreground-muted font-mono text-[10px]">
            Listos para despacho
          </span>
        </button>

        <button
          type="button"
          onClick={() =>
            setStatusFilter(
              statusFilter === FulfillmentStatus.Dispatched
                ? 'All'
                : FulfillmentStatus.Dispatched,
            )
          }
          className={`rounded-none border p-4 text-left transition-colors ${
            statusFilter === FulfillmentStatus.Dispatched
              ? 'border-brand bg-brand/10'
              : 'border-border bg-surface hover:border-brand/50'
          }`}
        >
          <span className="text-foreground-muted block font-mono text-[11px] tracking-wider uppercase">
            3. En Tránsito
          </span>
          <span className="text-foreground mt-1 block font-mono text-2xl font-bold tabular-nums">
            {dispatchedTotal}
          </span>
          <span className="text-foreground-muted font-mono text-[10px]">
            Con guía de transporte
          </span>
        </button>

        <button
          type="button"
          onClick={() =>
            setStatusFilter(
              statusFilter === FulfillmentStatus.Delivered
                ? 'All'
                : FulfillmentStatus.Delivered,
            )
          }
          className={`rounded-none border p-4 text-left transition-colors ${
            statusFilter === FulfillmentStatus.Delivered
              ? 'border-success/60 bg-success/10'
              : 'border-border bg-surface hover:border-success/40'
          }`}
        >
          <span className="text-foreground-muted block font-mono text-[11px] tracking-wider uppercase">
            4. Entregados
          </span>
          <span className="text-success mt-1 block font-mono text-2xl font-bold tabular-nums">
            {deliveredTotal}
          </span>
          <span className="text-foreground-muted font-mono text-[10px]">
            Entrega certificada
          </span>
        </button>
      </div>

      {/* ── Split-Frame (70% / 30%) ─────────────────────────────────────── */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* Lado Izquierdo (70%): Tabla de Despachos ─────────────────────── */}
        <section className="space-y-6 lg:col-span-8">
          {/* Controles de Búsqueda y Pestañas de Estado */}
          <div className="flex flex-col gap-4 sm:flex-row">
            <div className="relative flex-1">
              <Search className="text-foreground-muted absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2" />
              <Input
                type="text"
                placeholder="Buscar por ID despacho, pedido o vendedor..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="bg-surface border-border text-foreground placeholder:text-foreground-muted focus:border-brand rounded-none pl-10"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filtrar por estado de despacho"
              className="bg-surface border-border text-foreground focus-visible:border-ring focus-visible:ring-ring focus-visible:ring-offset-background rounded-none border px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
            >
              <option value="All">Todos los Estados</option>
              <option value={FulfillmentStatus.PendingPack}>Por Empacar</option>
              <option value={FulfillmentStatus.Packed}>Empacado</option>
              <option value={FulfillmentStatus.Dispatched}>En Tránsito</option>
              <option value={FulfillmentStatus.Delivered}>Entregado</option>
              <option value={FulfillmentStatus.Cancelled}>Cancelado</option>
            </select>
          </div>

          {filteredFulfillments.length === 0 ? (
            <div className="border-border bg-surface rounded-none border p-12 text-center">
              <Truck className="text-foreground-muted mx-auto mb-3 h-10 w-10" />
              <h3 className="text-foreground text-sm font-semibold">
                No se encontraron despachos
              </h3>
              <p className="text-foreground-muted mt-1 text-xs">
                No hay órdenes de envío que coincidan con los filtros seleccionados.
              </p>
            </div>
          ) : (
            <div className="border-border bg-surface overflow-hidden rounded-none border">
              <Table density="compact" aria-label="Cola de despachos">
                <TableHeader>
                  <TableRow>
                    <TableHead className="px-4 py-3">Despacho</TableHead>
                    <TableHead className="px-4 py-3">Pedido Original</TableHead>
                    <TableHead className="px-4 py-3">Vendedor</TableHead>
                    <TableHead className="px-4 py-3">Estado</TableHead>
                    <TableHead numeric className="px-4 py-3">
                      Acción
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredFulfillments.map((ful: FulfillmentOrder) => {
                    const statusName =
                      NOMBRES_DE_ESTADO_DE_DESPACHO[ful.status] ?? ful.status;
                    const vendorLabel = `Vendedor #${ful.vendorId.substring(0, 8)}`;
                    const vendorSub = ful.vendorId;

                    const isPendingPack = ful.status === FulfillmentStatus.PendingPack;

                    return (
                      <TableRow
                        key={ful.id}
                        className={
                          isPendingPack ? 'bg-warning/5 hover:bg-warning/10' : undefined
                        }
                      >
                        <TableCell className="text-foreground px-4 py-4 font-mono font-semibold">
                          <div>#{ful.id.substring(0, 8)}</div>
                          <div className="text-foreground-muted font-mono text-[10px]">
                            Despacho
                          </div>
                        </TableCell>
                        <TableCell className="text-foreground-muted px-4 py-4 font-mono">
                          <div>#{ful.customerOrderId.substring(0, 8)}</div>
                          <div className="text-foreground-muted font-sans text-[10px]">
                            Pedido Comercial
                          </div>
                        </TableCell>
                        <TableCell className="px-4 py-4">
                          <div className="text-foreground text-xs font-semibold">
                            {vendorLabel}
                          </div>
                          <div className="text-foreground-muted font-mono text-[11px]">
                            {vendorSub}
                          </div>
                        </TableCell>
                        <TableCell className="px-4 py-4">
                          <Badge
                            variant="outline"
                            className={`font-mono text-[11px] ${
                              ful.status === FulfillmentStatus.PendingPack
                                ? 'border-warning/50 text-warning bg-warning/15 font-semibold'
                                : ful.status === FulfillmentStatus.Packed ||
                                    ful.status === FulfillmentStatus.Dispatched
                                  ? 'border-brand/40 text-brand bg-brand/10'
                                  : ful.status === FulfillmentStatus.Delivered
                                    ? 'border-success/40 text-success bg-success/10'
                                    : 'border-destructive/30 text-destructive bg-destructive/10'
                            }`}
                          >
                            {isPendingPack && (
                              <span className="bg-warning mr-1 inline-block h-1.5 w-1.5 animate-pulse rounded-full" />
                            )}
                            {statusName}
                          </Badge>
                        </TableCell>
                        <TableCell numeric className="px-4 py-4">
                          <div className="inline-flex items-center justify-end gap-2">
                            {ful.status === FulfillmentStatus.PendingPack && (
                              <button
                                type="button"
                                onClick={() => void handleQuickPack(ful.id)}
                                disabled={packMutation.isPending}
                                className="border-warning/40 bg-warning/10 text-2xs text-warning hover:bg-warning hover:text-primary-foreground min-h-7 rounded-full border px-3 py-1.5 font-mono font-semibold transition-colors"
                              >
                                Empacar
                              </button>
                            )}
                            {ful.status === FulfillmentStatus.Packed && (
                              <button
                                type="button"
                                onClick={() => void handleQuickDispatch(ful.id)}
                                disabled={dispatchMutation.isPending}
                                className="border-brand/40 bg-brand/10 text-2xs text-brand hover:bg-brand hover:text-primary-foreground min-h-7 rounded-full border px-3 py-1.5 font-mono font-semibold transition-colors"
                              >
                                Despachar
                              </button>
                            )}
                            {ful.status === FulfillmentStatus.Dispatched && (
                              <button
                                type="button"
                                onClick={() => void handleQuickDeliver(ful.id)}
                                disabled={deliverMutation.isPending}
                                className="border-success/40 bg-success/10 text-2xs text-success hover:bg-success hover:text-primary-foreground min-h-7 rounded-full border px-3 py-1.5 font-mono font-semibold transition-colors"
                              >
                                Certificar Entrega
                              </button>
                            )}
                            <Link
                              to="/logistics/fulfillments/$id"
                              params={{ id: ful.id }}
                              className="text-brand hover:text-brand/80 inline-flex items-center gap-1 font-semibold"
                            >
                              Operar <ArrowUpRight className="h-3.5 w-3.5" />
                            </Link>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}

          {totalPages > 1 && (
            <Pagination
              currentPage={page}
              totalPages={totalPages}
              totalItems={totalItems}
              onPageChange={setPage}
              className="mt-6"
            />
          )}
        </section>

        {/* Lado Derecho (30%): Alta Manual de Despacho ──────────────────── */}
        <section className="space-y-6 lg:col-span-4">
          <div className="border-border bg-surface space-y-4 rounded-none border p-6">
            <h3 className="text-foreground flex items-center gap-2 font-sans text-xs font-bold tracking-wider uppercase">
              <Plus className="text-brand h-4 w-4" />
              Crear Orden de Despacho
            </h3>

            {createSuccess && (
              <Alert className="border-brand/40 bg-brand/10 text-brand rounded-none">
                <CheckCircle className="text-brand h-4 w-4" />
                <AlertDescription className="text-xs">{createSuccess}</AlertDescription>
              </Alert>
            )}

            {createError && (
              <Alert
                variant="destructive"
                className="border-destructive bg-destructive/10 text-destructive rounded-none"
              >
                <AlertCircle className="text-destructive h-4 w-4" />
                <AlertDescription className="text-xs">{createError}</AlertDescription>
              </Alert>
            )}

            <form onSubmit={handleCreateSubmit} className="space-y-3 text-xs">
              <div>
                <label
                  htmlFor="customer-order-id"
                  className="text-foreground-muted mb-1 block"
                >
                  ID del Pedido Pagado (UUID)
                </label>
                <Input
                  id="customer-order-id"
                  type="text"
                  placeholder="UUID del pedido a despachar"
                  value={formData.customerOrderId}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, customerOrderId: e.target.value }))
                  }
                  aria-invalid={Boolean(formErrors.customerOrderId)}
                  aria-describedby={
                    formErrors.customerOrderId ? 'customer-order-id-error' : undefined
                  }
                  className="bg-surface-muted border-border text-foreground focus:border-brand rounded-none font-mono text-xs"
                />
                {formErrors.customerOrderId && (
                  <p
                    id="customer-order-id-error"
                    className="text-caption text-destructive mt-1"
                  >
                    {formErrors.customerOrderId}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="vendor-id" className="text-foreground-muted mb-1 block">
                  ID del Vendedor Titular (UUID)
                </label>
                <Input
                  id="vendor-id"
                  type="text"
                  placeholder="UUID del vendedor dueño del stock"
                  value={formData.vendorId}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, vendorId: e.target.value }))
                  }
                  aria-invalid={Boolean(formErrors.vendorId)}
                  aria-describedby={formErrors.vendorId ? 'vendor-id-error' : undefined}
                  className="bg-surface-muted border-border text-foreground focus:border-brand rounded-none font-mono text-xs"
                />
                {formErrors.vendorId && (
                  <p id="vendor-id-error" className="text-caption text-destructive mt-1">
                    {formErrors.vendorId}
                  </p>
                )}
              </div>

              <Button
                type="submit"
                pill={true}
                fillOnHover={true}
                disabled={createMutation.isPending}
                className="bg-brand text-primary-foreground hover:bg-brand/90 mt-2 w-full text-xs font-semibold"
              >
                {createMutation.isPending ? 'Creando...' : 'Crear Despacho'}
              </Button>
            </form>
          </div>

          <div className="border-border bg-surface space-y-2 rounded-none border p-5">
            <div className="text-brand flex items-center gap-2 text-xs font-semibold">
              <PackageCheck className="h-4 w-4" />
              <span>Flujo Logístico Canónico</span>
            </div>
            <p className="text-foreground-muted text-[11px] leading-relaxed">
              Las órdenes de despacho avanzan en orden: por empacar, en muelle, en
              tránsito y entregado. La certificación de entrega es potestad exclusiva del
              Operador Logístico.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
