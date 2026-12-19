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
  CheckCircle,
  Clock,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import type { ListReturnsPagedParams, ReturnRequest } from '../../core';
import {
  NOMBRES_DE_ESTADO_DE_DEVOLUCION,
  ReturnStatus,
  TONOS_DE_ESTADO_DE_DEVOLUCION,
  useReturnQuery,
  useReturnsPagedQuery,
} from '../../core';

/**
 * Fiscalización de Solicitudes de Devolución (/supervisor/returns).
 *
 * Frontend-Role-Modules.md sección 2.6:
 * Consume `GET /api/returns` y `GET /api/returns/{id}` en modo de sólo lectura.
 * Audita dictámenes técnicos de inspección física (`isGoodCondition`) y
 * resoluciones comerciales/financieras (`Approved`, `Rejected`, `Refunded`).
 * Cero botones de inspección, aprobación, rechazo o reembolso.
 * Paginación server-side: el backend filtra, pagina y ordena; el frontend solo renderiza.
 */
export function SupervisorReturnsPage() {
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedReturnId, setSelectedReturnId] = useState<string>('');
  const [page, setPage] = useState(1);

  const parsedStatus =
    statusFilter === 'All' ? undefined : (statusFilter as ReturnStatus);

  // Pagination params for server-side pagination
  const params: ListReturnsPagedParams = {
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
  } = useReturnsPagedQuery(params);
  const returns = pagedResult?.items ?? [];
  const totalItems = pagedResult?.totalItems ?? 0;
  const totalPages = pagedResult?.totalPages ?? 0;

  const { data: detailedReturn } = useReturnQuery(selectedReturnId);

  const filteredReturns = returns.filter((ret: ReturnRequest) => {
    const matchesSearch =
      !searchTerm.trim() ||
      ret.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
      ret.customerOrderId.toLowerCase().includes(searchTerm.toLowerCase()) ||
      ret.variantId.toLowerCase().includes(searchTerm.toLowerCase()) ||
      ret.warehouseId.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesStatus = statusFilter === 'All' || ret.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  const activeReturn: ReturnRequest | null =
    detailedReturn ??
    returns.find((r: ReturnRequest) => r.id === selectedReturnId) ??
    filteredReturns[0] ??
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
          <AlertTitle>Error al cargar expedientes de devolución</AlertTitle>
          <AlertDescription>
            {error instanceof Error
              ? error.message
              : 'Ocurrió un error inesperado al consultar las devoluciones.'}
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
              Fiscalización de Devoluciones e Inspecciones
            </h1>
            <Badge
              variant="outline"
              pill={true}
              className="border-border text-brand font-mono text-xs"
            >
              {returns.length} Solicitudes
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
            Auditoría de solicitudes de devolución física, dictámenes de recepción en
            bodega y resoluciones comerciales.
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
        {/* Lado Izquierdo (65%): Bandeja de Devoluciones ────────────────── */}
        <section className="space-y-6 lg:col-span-8">
          <div className="flex flex-col gap-4 sm:flex-row">
            <div className="relative flex-1">
              <Search className="text-foreground-muted absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2" />
              <Input
                type="text"
                placeholder="Buscar por ID de devolución, pedido, variante o bodega..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="bg-surface border-border text-foreground placeholder:text-foreground-muted focus:border-brand rounded-none pl-10"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filtrar por estado de devolución"
              className="bg-surface border-border text-foreground focus-visible:border-ring focus-visible:ring-ring focus-visible:ring-offset-background rounded-none border px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
            >
              <option value="All">Todas las Devoluciones</option>
              <option value={ReturnStatus.Requested}>Solicitadas / En Inspección</option>
              <option value={ReturnStatus.Approved}>Aprobadas por Vendedor</option>
              <option value={ReturnStatus.Rejected}>Rechazadas</option>
              <option value={ReturnStatus.Refunded}>Reembolsadas</option>
            </select>
          </div>

          {filteredReturns.length === 0 ? (
            <div className="border-border bg-surface rounded-none border p-12 text-center">
              <RotateCcw className="text-foreground-muted mx-auto mb-3 h-10 w-10" />
              <h3 className="text-foreground text-sm font-semibold">
                No se encontraron devoluciones
              </h3>
              <p className="text-foreground-muted mt-1 text-xs">
                No existen expedientes de devolución para el filtro o búsqueda
                seleccionados.
              </p>
            </div>
          ) : (
            <div className="border-border bg-surface overflow-hidden rounded-none border">
              <Table density="comfortable">
                <TableHeader>
                  <TableRow className="border-border text-foreground-muted bg-surface-muted/40 border-b font-sans tracking-wider uppercase">
                    <TableHead className="px-4 py-3">Devolución</TableHead>
                    <TableHead className="px-4 py-3">Pedido</TableHead>
                    <TableHead numeric className="px-4 py-3 text-right">
                      Cantidad
                    </TableHead>
                    <TableHead className="px-4 py-3">Dictamen Físico</TableHead>
                    <TableHead className="px-4 py-3">Resolución</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-border/60 divide-y">
                  {filteredReturns.map((ret: ReturnRequest) => {
                    const isSelected = activeReturn?.id === ret.id;
                    return (
                      <TableRow
                        key={ret.id}
                        onClick={() => setSelectedReturnId(ret.id)}
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedReturnId(ret.id);
                          }
                        }}
                        aria-selected={isSelected}
                        className={`focus-visible:outline-ring cursor-pointer transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 ${
                          isSelected ? 'bg-surface-muted' : 'hover:bg-surface-muted/40'
                        }`}
                      >
                        <TableCell className="text-foreground px-4 py-4 font-mono font-semibold">
                          #{ret.id.substring(0, 8)}
                        </TableCell>
                        <TableCell className="text-foreground-muted px-4 py-4 font-mono">
                          #{ret.customerOrderId.substring(0, 8)}
                        </TableCell>
                        <TableCell
                          numeric
                          className="text-foreground px-4 py-4 text-right font-mono font-semibold tabular-nums"
                        >
                          {ret.quantity}
                        </TableCell>
                        <TableCell className="px-4 py-4">
                          {ret.isGoodCondition === true ? (
                            <Badge
                              variant="outline"
                              pill={true}
                              className="border-brand/40 text-brand text-2xs font-mono"
                            >
                              Intacto
                            </Badge>
                          ) : ret.isGoodCondition === false ? (
                            <Badge
                              variant="outline"
                              pill={true}
                              className="border-destructive/30 text-destructive font-mono text-xs"
                            >
                              Dañado / No Apto
                            </Badge>
                          ) : (
                            <Badge
                              variant="outline"
                              pill={true}
                              className="border-warning/40 text-warning font-mono text-xs"
                            >
                              Pendiente Inspección
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="px-4 py-4">
                          <StatusBadge tone={TONOS_DE_ESTADO_DE_DEVOLUCION[ret.status]}>
                            {NOMBRES_DE_ESTADO_DE_DEVOLUCION[ret.status]}
                          </StatusBadge>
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

        {/* Lado Derecho (35%): Expediente Técnico de Devolución ─────────── */}
        <section className="space-y-6 lg:col-span-4">
          {activeReturn ? (
            <div className="border-border bg-surface space-y-5 rounded-none border p-6">
              <div className="border-border border-b pb-4">
                <span className="text-foreground-muted block font-mono text-xs uppercase">
                  Expediente de Devolución
                </span>
                <h3 className="text-foreground mt-1 font-mono text-lg font-bold">
                  #{activeReturn.id.substring(0, 8)}
                </h3>
                <Badge
                  variant="outline"
                  pill={true}
                  className="border-brand/40 text-brand mt-2 font-mono text-xs"
                >
                  Estado: {NOMBRES_DE_ESTADO_DE_DEVOLUCION[activeReturn.status]}
                </Badge>
              </div>

              <div className="space-y-3 font-mono text-xs">
                <div className="flex justify-between">
                  <span className="text-foreground-muted font-sans">
                    Pedido Asociado:
                  </span>
                  <span className="text-foreground">#{activeReturn.customerOrderId}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-foreground-muted font-sans">Variante / SKU:</span>
                  <span className="text-brand">#{activeReturn.variantId}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-foreground-muted font-sans">
                    Bodega Receptora:
                  </span>
                  <span className="text-foreground">#{activeReturn.warehouseId}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-foreground-muted font-sans">
                    Unidades Devueltas:
                  </span>
                  <span className="text-foreground font-bold tabular-nums">
                    {activeReturn.quantity} unidades
                  </span>
                </div>
              </div>

              <div className="bg-surface-muted border-border space-y-2.5 rounded-none border p-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-foreground-muted">
                    Inspección Física (Bodega):
                  </span>
                  <span className="text-foreground flex items-center gap-1 font-mono font-semibold">
                    {activeReturn.isGoodCondition === true ? (
                      <>
                        <CheckCircle className="text-brand h-3.5 w-3.5" />
                        Apto (Reingreso Usado)
                      </>
                    ) : activeReturn.isGoodCondition === false ? (
                      <>
                        <XCircle className="text-destructive h-3.5 w-3.5" />
                        No Apto / Dañado
                      </>
                    ) : (
                      <>
                        <Clock className="text-warning h-3.5 w-3.5" />
                        Pendiente Inspección
                      </>
                    )}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-foreground-muted">Aprobación Vendedor:</span>
                  <span className="text-foreground font-mono">
                    {activeReturn.vendorApproved ? 'Aprobada' : 'Pendiente / Rechazada'}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="border-border bg-surface text-foreground-muted rounded-none border p-8 text-center text-xs">
              Seleccione una devolución de la tabla para auditar su dictamen técnico y
              estado de reembolso.
            </div>
          )}

          <div className="border-border bg-surface space-y-2 rounded-none border p-5">
            <div className="text-brand flex items-center gap-2 text-xs font-semibold">
              <ShieldCheck className="h-4 w-4" />
              <span>Política ReturnRead (ADR-0006 y ADR-0018)</span>
            </div>
            <p className="text-foreground-muted text-xs leading-relaxed">
              El Supervisor verifica la coherencia entre el dictamen físico del Operador
              Logístico, la decisión comercial del Vendedor y el desembolso final del
              Administrador sin alterar los estados.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
