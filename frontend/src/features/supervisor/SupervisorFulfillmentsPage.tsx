import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Input,
  Pagination,
  Skeleton,
  StatusBadge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@zentric/ui';
import {
  AlertCircle,
  AlertTriangle,
  PackageCheck,
  RefreshCw,
  Search,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { useState } from 'react';
import type { FulfillmentOrder, ListFulfillmentsPagedParams } from '../../core';
import {
  FulfillmentStatus,
  NOMBRES_DE_ESTADO_DE_DESPACHO,
  TONOS_DE_ESTADO_DE_DESPACHO,
  useFulfillmentsPagedQuery,
} from '../../core';

/**
 * Monitoreo de Despachos y Cancelaciones por Quiebre (/supervisor/fulfillments).
 *
 * Frontend-Role-Modules.md sección 2.6:
 * Supervisión en modo sólo lectura de todas las órdenes de fulfillment en la red
 * logística (`GET /api/logistics/fulfillments`), incluyendo guías y motivos de
 * cancelación por stock fantasma (AD/ AD). Cero botones de mutación.
 * Paginación server-side: el backend filtra, pagina y ordena; el frontend solo renderiza.
 */
export function SupervisorFulfillmentsPage() {
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedFulfillmentId, setSelectedFulfillmentId] = useState<string | null>(null);
  const [page, setPage] = useState(1);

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

  const filteredFulfillments = fulfillments.filter((ful: FulfillmentOrder) => {
    const matchesSearch =
      !searchTerm.trim() ||
      ful.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
      ful.customerOrderId.toLowerCase().includes(searchTerm.toLowerCase()) ||
      ful.vendorId.toLowerCase().includes(searchTerm.toLowerCase()) ||
      ful.cancellationReason?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      ful.shipments.some((s) =>
        s.trackingNumber.toLowerCase().includes(searchTerm.toLowerCase()),
      );

    const matchesStatus = statusFilter === 'All' || ful.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  const selectedFulfillment =
    fulfillments.find((f: FulfillmentOrder) => f.id === selectedFulfillmentId) ??
    filteredFulfillments[0] ??
    null;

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
          className="border-destructive bg-destructive/10 text-destructive rounded-none"
        >
          <AlertCircle className="text-destructive h-5 w-5" />
          <AlertTitle>Error al cargar órdenes de despacho</AlertTitle>
          <AlertDescription>
            {error instanceof Error
              ? error.message
              : 'Ocurrió un error inesperado al consultar la red logística.'}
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
              Monitoreo de Despachos y Quiebres de Stock
            </h1>
            <Badge
              variant="outline"
              pill={true}
              className="border-border text-brand font-mono text-xs"
            >
              {fulfillments.length} Despachos
            </Badge>
            <Badge
              variant="outline"
              pill={true}
              className="border-border text-warning font-mono text-xs"
            >
              Sólo Lectura
            </Badge>
          </div>
          <p className="text-foreground-muted text-sm">
            Trazabilidad de órdenes de empaque, guías transportadoras e incidentes de
            cancelación por stock fantasma.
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
          <RefreshCw
            className={`mr-2 h-4 w-4 ${isFetching ? 'motion-safe:animate-spin' : ''}`}
          />
          Refrescar
        </Button>
      </div>

      {/* ── Split-Frame (65% / 35%) ─────────────────────────────────────── */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* Lado Izquierdo (65%): Tabla de Despachos ─────────────────────── */}
        <section className="space-y-6 lg:col-span-8">
          <div className="flex flex-col gap-4 sm:flex-row">
            <div className="relative flex-1">
              <Search className="text-foreground-muted absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2" />
              <Input
                type="text"
                placeholder="Buscar por ID despacho, pedido, vendedor, guía o motivo..."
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
              <option value={FulfillmentStatus.PendingPack}>Pendiente de Empaque</option>
              <option value={FulfillmentStatus.Packed}>Empacado</option>
              <option value={FulfillmentStatus.Dispatched}>Despachado</option>
              <option value={FulfillmentStatus.Delivered}>Entregado</option>
              <option value={FulfillmentStatus.Cancelled}>Cancelado por Quiebre</option>
            </select>
          </div>

          {filteredFulfillments.length === 0 ? (
            <div className="border-border bg-surface rounded-none border p-12 text-center">
              <PackageCheck className="text-foreground-muted mx-auto mb-3 h-10 w-10" />
              <h3 className="text-foreground text-sm font-semibold">
                No se encontraron despachos
              </h3>
              <p className="text-foreground-muted mt-1 text-xs">
                Ninguna orden de despacho coincide con los criterios de auditoría
                seleccionados.
              </p>
            </div>
          ) : (
            <div className="border-border bg-surface overflow-hidden rounded-none border">
              <Table density="comfortable">
                <TableHeader>
                  <TableRow className="border-border text-foreground-muted bg-surface-muted/40 border-b font-sans tracking-wider uppercase">
                    <TableHead className="px-4 py-3">Despacho</TableHead>
                    <TableHead className="px-4 py-3">Pedido</TableHead>
                    <TableHead className="px-4 py-3">Vendedor</TableHead>
                    <TableHead className="px-4 py-3">Estado</TableHead>
                    <TableHead numeric className="px-4 py-3 text-right">
                      Guías
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-border/60 divide-y">
                  {filteredFulfillments.map((ful: FulfillmentOrder) => {
                    const isSelected = selectedFulfillment?.id === ful.id;
                    return (
                      <TableRow
                        key={ful.id}
                        onClick={() => setSelectedFulfillmentId(ful.id)}
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedFulfillmentId(ful.id);
                          }
                        }}
                        aria-selected={isSelected}
                        className={`focus-visible:outline-ring cursor-pointer transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 ${
                          isSelected ? 'bg-surface-muted' : 'hover:bg-surface-muted/40'
                        }`}
                      >
                        <TableCell className="text-foreground px-4 py-4 font-mono font-semibold">
                          #{ful.id.substring(0, 8)}
                        </TableCell>
                        <TableCell className="text-foreground-muted px-4 py-4 font-mono">
                          #{ful.customerOrderId.substring(0, 8)}
                        </TableCell>
                        <TableCell className="text-foreground-muted px-4 py-4 font-mono">
                          #{ful.vendorId.substring(0, 8)}
                        </TableCell>
                        <TableCell className="px-4 py-4">
                          <StatusBadge tone={TONOS_DE_ESTADO_DE_DESPACHO[ful.status]}>
                            {NOMBRES_DE_ESTADO_DE_DESPACHO[ful.status]}
                          </StatusBadge>
                        </TableCell>
                        <TableCell
                          numeric
                          className="text-foreground px-4 py-4 text-right font-mono tabular-nums"
                        >
                          {ful.shipments.length}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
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

        {/* Lado Derecho (35%): Expediente de Despacho Seleccionado ──────── */}
        <section className="space-y-6 lg:col-span-4">
          {selectedFulfillment ? (
            <div className="border-border bg-surface space-y-5 rounded-none border p-6">
              <div className="border-border border-b pb-4">
                <span className="text-foreground-muted block font-mono text-xs uppercase">
                  Expediente Logístico
                </span>
                <h3 className="text-foreground mt-1 font-mono text-lg font-bold">
                  #{selectedFulfillment.id.substring(0, 8)}
                </h3>
                <Badge
                  variant="outline"
                  pill={true}
                  className="border-border text-brand mt-2 font-mono text-xs"
                >
                  Estado: {NOMBRES_DE_ESTADO_DE_DESPACHO[selectedFulfillment.status]}
                </Badge>
              </div>

              <div className="space-y-2.5 font-mono text-xs">
                <div className="flex justify-between">
                  <span className="text-foreground-muted font-sans">
                    Pedido Asociado:
                  </span>
                  <span className="text-foreground">
                    #{selectedFulfillment.customerOrderId}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-foreground-muted font-sans">
                    Vendedor Titular:
                  </span>
                  <span className="text-foreground">#{selectedFulfillment.vendorId}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-foreground-muted font-sans">
                    Paquetes / Guías:
                  </span>
                  <span className="text-foreground tabular-nums">
                    {selectedFulfillment.shipments.length}
                  </span>
                </div>
              </div>

              {selectedFulfillment.cancellationReason && (
                <div className="bg-destructive/10 border-destructive/30 space-y-1 rounded-none border p-3.5">
                  <div className="text-destructive flex items-center gap-1.5 text-xs font-bold">
                    <AlertTriangle className="h-4 w-4" />
                    <span>Incidente de Stock Fantasma</span>
                  </div>
                  <p className="text-destructive font-mono text-xs">
                    {selectedFulfillment.cancellationReason}
                  </p>
                </div>
              )}

              <div className="border-border space-y-2 border-t pt-2">
                <h4 className="text-foreground-muted flex items-center gap-1.5 text-xs font-semibold tracking-wider uppercase">
                  <Truck className="text-brand h-3.5 w-3.5" />
                  Guías de Transporte Registradas
                </h4>
                {selectedFulfillment.shipments.length === 0 ? (
                  <p className="text-foreground-muted text-xs">
                    Sin guías de transporte emitidas todavía.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedFulfillment.shipments.map((ship) => (
                      <div
                        key={ship.id}
                        className="bg-surface-muted border-border space-y-1 rounded-none border p-3 font-mono text-xs"
                      >
                        <div className="flex justify-between">
                          <span className="text-foreground-muted">Guía:</span>
                          <span className="text-brand font-bold">
                            {ship.trackingNumber}
                          </span>
                        </div>
                        <div className="flex justify-between text-xs">
                          <span className="text-foreground-muted">Bodega Origen:</span>
                          <span className="text-foreground">
                            #{ship.warehouseId.substring(0, 8)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="border-border bg-surface text-foreground-muted rounded-none border p-8 text-center text-xs">
              Seleccione una orden de despacho para auditar sus paquetes y guías.
            </div>
          )}

          <div className="border-border bg-surface space-y-2 rounded-none border p-5">
            <div className="text-brand flex items-center gap-2 text-xs font-semibold">
              <ShieldCheck className="h-4 w-4" />
              <span>Política FulfillmentRead (Sólo Lectura)</span>
            </div>
            <p className="text-foreground-muted text-xs leading-relaxed">
              Las transiciones operativas de empaque, despacho, entrega y cancelación por
              quiebre están reservadas al Operador Logístico y al Vendedor.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
