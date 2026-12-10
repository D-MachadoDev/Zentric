import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Input,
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
  DollarSign,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';
import type { ReturnRequest } from '../../core';
import {
  NOMBRES_DE_ESTADO_DE_DEVOLUCION,
  ReturnStatus,
  TONOS_DE_ESTADO_DE_DEVOLUCION,
  useRefundReturnMutation,
  useReturnsQuery,
} from '../../core';

export function RefundListPage() {
  const [statusFilter, setStatusFilter] = useState<string>(ReturnStatus.Approved);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedReturnId, setSelectedReturnId] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const parsedStatus =
    statusFilter === 'All' ? undefined : (statusFilter as ReturnStatus);

  const {
    data: returns = [],
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useReturnsQuery(parsedStatus);

  const refundMutation = useRefundReturnMutation();

  const filteredReturns = returns.filter((ret: ReturnRequest) => {
    const matchesSearch =
      !searchTerm.trim() ||
      ret.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
      ret.customerOrderId.toLowerCase().includes(searchTerm.toLowerCase()) ||
      ret.variantId.toLowerCase().includes(searchTerm.toLowerCase());

    return matchesSearch;
  });

  const selectedReturn =
    returns.find((r: ReturnRequest) => r.id === selectedReturnId) ??
    filteredReturns[0] ??
    null;

  const handleRefund = async (id: string) => {
    setActionError(null);
    setActionSuccess(null);

    try {
      await refundMutation.mutateAsync(id);
      setActionSuccess('Reembolso financiero acreditado exitosamente al comprador.');
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Error al procesar el desembolso de reembolso.',
      );
    }
  };

  if (isLoading) {
    return (
      <div className="w-full max-w-full space-y-8">
        <Skeleton className="bg-surface h-10 w-64 rounded-none" />
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <Skeleton className="bg-surface h-96 rounded-none lg:col-span-8" />
          <Skeleton className="bg-surface h-96 rounded-none lg:col-span-4" />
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
          <AlertTitle>Error al cargar devoluciones</AlertTitle>
          <AlertDescription>
            {error instanceof Error ? error.message : 'Ocurrió un error inesperado.'}
          </AlertDescription>
        </Alert>
        <Button
          onClick={() => refetch()}
          variant="outline"
          pill={true}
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
              Reembolsos y Liquidación de Devoluciones
            </h1>
            <Badge
              variant="outline"
              className="border-border text-brand font-mono text-xs"
            >
              {returns.length} Casos
            </Badge>
          </div>
          <p className="text-foreground-muted text-sm">
            Acreditación financiera de fondos al comprador tras la aprobación comercial
            del vendedor titular.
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

      {/* ── Feedback ────────────────────────────────────────────────────── */}
      {actionSuccess && (
        <Alert className="border-brand/40 bg-brand/10 text-brand">
          <CheckCircle className="text-brand h-4 w-4" />
          <AlertTitle>Reembolso Liquidado</AlertTitle>
          <AlertDescription className="text-xs">{actionSuccess}</AlertDescription>
        </Alert>
      )}

      {actionError && (
        <Alert
          variant="destructive"
          className="border-destructive bg-destructive/10 text-destructive"
        >
          <AlertCircle className="text-destructive h-4 w-4" />
          <AlertTitle>Error en Liquidación</AlertTitle>
          <AlertDescription className="text-xs">{actionError}</AlertDescription>
        </Alert>
      )}

      {/* ── Split-Frame (65% / 35%) ─────────────────────────────────────── */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* Lado Izquierdo (65%): Bandeja de Devoluciones ────────────────── */}
        <section className="space-y-6 lg:col-span-8">
          {/* Controles de Búsqueda y Pestañas de Estado */}
          <div className="flex flex-col gap-4 sm:flex-row">
            <div className="relative flex-1">
              <Search className="text-foreground-muted absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2" />
              <Input
                type="text"
                placeholder="Buscar por ID de devolución, pedido o variante..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="bg-surface border-border text-foreground placeholder:text-foreground-muted focus:border-brand pl-10"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filtrar por estado de devolución"
              className="bg-surface border-border text-foreground focus-visible:border-ring focus-visible:ring-ring focus-visible:ring-offset-background rounded-none border px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
            >
              <option value={ReturnStatus.Approved}>
                Pendientes de Reembolso (Aprobadas)
              </option>
              <option value={ReturnStatus.Refunded}>Reembolsadas</option>
              <option value={ReturnStatus.Requested}>En Inspección</option>
              <option value={ReturnStatus.Rejected}>Rechazadas</option>
              <option value="All">Todas las Devoluciones</option>
            </select>
          </div>

          {filteredReturns.length === 0 ? (
            <div className="border-border bg-surface rounded-none border p-12 text-center">
              <RotateCcw className="text-foreground-muted mx-auto mb-3 h-10 w-10" />
              <h3 className="text-foreground text-sm font-semibold">
                No hay devoluciones en este estado
              </h3>
              <p className="text-foreground-muted mt-1 text-xs">
                Todas las solicitudes aprobadas han sido reembolsadas o no coinciden con
                los filtros.
              </p>
            </div>
          ) : (
            <div className="border-border bg-surface overflow-hidden rounded-none border">
              <Table density="compact" aria-label="Devoluciones para reembolso">
                <TableHeader>
                  <TableRow>
                    <TableHead className="px-4 py-3">Devolución</TableHead>
                    <TableHead className="px-4 py-3">Pedido Original</TableHead>
                    <TableHead numeric className="px-4 py-3">
                      Cantidad
                    </TableHead>
                    <TableHead className="px-4 py-3">Dictamen Físico</TableHead>
                    <TableHead className="px-4 py-3">Estado</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredReturns.map((ret: ReturnRequest) => {
                    const isSelected = selectedReturn?.id === ret.id;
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
                          isSelected
                            ? 'bg-surface-muted border-l-brand border-l-2'
                            : 'hover:bg-surface-muted/40'
                        }`}
                      >
                        <TableCell className="text-foreground px-4 py-4 font-mono">
                          #{ret.id.substring(0, 8)}
                        </TableCell>
                        <TableCell className="text-foreground-muted px-4 py-4 font-mono">
                          #{ret.customerOrderId.substring(0, 8)}
                        </TableCell>
                        <TableCell
                          numeric
                          className="text-foreground px-4 py-4 font-mono font-semibold tabular-nums"
                        >
                          {ret.quantity}
                        </TableCell>
                        <TableCell className="px-4 py-4">
                          {ret.isGoodCondition === true ? (
                            <Badge
                              variant="outline"
                              className="border-brand/40 text-brand text-2xs"
                            >
                              Intacto
                            </Badge>
                          ) : ret.isGoodCondition === false ? (
                            <Badge
                              variant="outline"
                              className="border-destructive/30 text-destructive text-[10px]"
                            >
                              Dañado
                            </Badge>
                          ) : (
                            <span className="text-foreground-muted text-[11px]">
                              Pendiente
                            </span>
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

        {/* Lado Derecho (35%): Panel de Liquidación y Desembolso ────────── */}
        <section className="space-y-6 lg:col-span-4">
          {selectedReturn ? (
            <div className="border-border bg-surface space-y-6 rounded-none border p-6">
              <div className="border-border border-b pb-4">
                <span className="text-foreground-muted block font-mono text-[11px]">
                  EXPEDIENTE DE REEMBOLSO
                </span>
                <h3 className="text-foreground mt-1 text-lg font-bold">
                  Devolución #{selectedReturn.id.substring(0, 8)}
                </h3>
                <span className="text-brand font-mono text-xs">
                  Estado: {NOMBRES_DE_ESTADO_DE_DEVOLUCION[selectedReturn.status]}
                </span>
              </div>

              <div className="space-y-3 font-mono text-xs">
                <div>
                  <span className="text-foreground-muted block font-sans text-[11px]">
                    Pedido Asociado
                  </span>
                  <span className="text-foreground">
                    #{selectedReturn.customerOrderId}
                  </span>
                </div>

                <div>
                  <span className="text-foreground-muted block font-sans text-[11px]">
                    Variante / SKU
                  </span>
                  <span className="text-brand">#{selectedReturn.variantId}</span>
                </div>

                <div>
                  <span className="text-foreground-muted block font-sans text-[11px]">
                    Cantidad a Reembolsar
                  </span>
                  <span className="text-foreground font-bold tabular-nums">
                    {selectedReturn.quantity} unidades
                  </span>
                </div>

                <div>
                  <span className="text-foreground-muted block font-sans text-[11px]">
                    Veredicto Físico de Recepción
                  </span>
                  <span className="text-foreground font-sans">
                    {selectedReturn.isGoodCondition
                      ? 'Aceptado en buen estado'
                      : 'Dañado / No conforme'}
                  </span>
                </div>

                <div>
                  <span className="text-foreground-muted block font-sans text-[11px]">
                    Aprobación Comercial del Vendedor
                  </span>
                  <span className="text-foreground font-sans">
                    {selectedReturn.vendorApproved
                      ? 'Aprobado por el dueño'
                      : 'Pendiente / Rechazado'}
                  </span>
                </div>
              </div>

              {/* Botón Destructivo de Reembolso */}
              <div className="border-border border-t pt-2">
                {selectedReturn.status === ReturnStatus.Approved ? (
                  <Button
                    onClick={() => handleRefund(selectedReturn.id)}
                    disabled={refundMutation.isPending}
                    pill={true}
                    fillOnHover={true}
                    className="bg-brand text-primary-foreground hover:bg-brand/90 w-full text-xs font-bold"
                  >
                    <DollarSign className="mr-1.5 h-4 w-4" />
                    {refundMutation.isPending
                      ? 'Liquidando Reembolso...'
                      : 'Acreditar Reembolso'}
                  </Button>
                ) : selectedReturn.status === ReturnStatus.Refunded ? (
                  <div className="bg-brand/10 border-brand/30 text-brand flex items-center justify-center gap-2 rounded-none border p-3 text-center text-xs font-semibold">
                    <CheckCircle className="h-4 w-4" />
                    Reembolso Acreditado al Comprador
                  </div>
                ) : (
                  <div className="bg-surface-muted border-border text-foreground-muted rounded-none border p-3 text-center text-xs">
                    No elegible para desembolso directo. Requiere aprobación comercial
                    previa.
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="border-border bg-surface text-foreground-muted rounded-none border p-8 text-center text-xs">
              Seleccione una devolución de la lista para gestionar su reembolso.
            </div>
          )}

          <div className="border-border bg-surface space-y-2 rounded-none border p-5">
            <div className="text-brand flex items-center gap-2 text-xs font-semibold">
              <ShieldCheck className="h-4 w-4" />
              <span>Gobernanza Financiera (ADR-0006)</span>
            </div>
            <p className="text-foreground-muted text-[11px] leading-relaxed">
              El desembolso financiero sólo puede ser ejecutado por el Administrador una
              vez que el vendedor titular emitió su aprobación formal, protegiendo los
              balances de liquidación comercial.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
