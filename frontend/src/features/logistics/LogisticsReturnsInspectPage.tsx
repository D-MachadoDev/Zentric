import { useState } from 'react';
import {
  ClipboardCheck,
  Search,
  RefreshCw,
  AlertCircle,
  CheckCircle,
  ShieldCheck,
  Check,
  X,
} from 'lucide-react';
import {
  Button,
  Badge,
  StatusBadge,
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
  NOMBRES_DE_ESTADO_DE_DEVOLUCION,
  TONOS_DE_ESTADO_DE_DEVOLUCION,
  useReturnsPagedQuery,
  useInspectReturnMutation,
} from '../../core';
import type { ListReturnsPagedParams, ReturnRequest } from '../../core';
import { ReturnStatus } from '../../core';

/**
 * Fiscalización de Solicitudes de Devolución (/logistics/returns/inspect).
 *
 * Frontend-Role-Modules.md sección 2.6:
 * Consume `GET /api/returns` y `GET /api/returns/{id}` en modo de sólo lectura.
 * Audita dictámenes técnicos de inspección física (`isGoodCondition`) y
 * resoluciones comerciales/financieras (`Approved`, `Rejected`, `Refunded`).
 * Cero botones de inspección, aprobación, rechazo o reembolso.
 * Paginación server-side: el backend filtra, pagina y ordena; el frontend solo renderiza.
 */
export function LogisticsReturnsInspectPage() {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>(ReturnStatus.Requested);
  const [selectedReturnId, setSelectedReturnId] = useState<string | null>(null);
  const [isGoodCondition, setIsGoodCondition] = useState<boolean>(true);
  const [page, setPage] = useState(1);

  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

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

  const inspectMutation = useInspectReturnMutation();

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

  const handleInspectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReturn) return;

    setActionError(null);
    setActionSuccess(null);

    try {
      await inspectMutation.mutateAsync({
        id: selectedReturn.id,
        input: { isGoodCondition },
      });
      setActionSuccess(
        `Dictamen técnico (${isGoodCondition ? 'Favorable' : 'Desfavorable'}) registrado exitosamente.`,
      );
      void refetch();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Error al registrar la inspección física.',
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
          className="border-destructive bg-destructive/10 text-destructive rounded-none"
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
          <div className="flex items-center gap-2">
            <h1 className="text-foreground font-sans text-2xl font-bold tracking-tight sm:text-3xl">
              Estación de Inspección Técnica de Devoluciones
            </h1>
            <Badge
              variant="outline"
              className="border-border text-brand font-mono text-xs"
            >
              ADR-0018
            </Badge>
          </div>
          <p className="text-foreground-muted text-sm">
            Verificación física del estado del producto devuelto en bodega antes de la
            resolución comercial del vendedor.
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
          <AlertTitle>Dictamen Registrado</AlertTitle>
          <AlertDescription className="text-xs">{actionSuccess}</AlertDescription>
        </Alert>
      )}

      {actionError && (
        <Alert
          variant="destructive"
          className="border-destructive bg-destructive/10 text-destructive"
        >
          <AlertCircle className="text-destructive h-4 w-4" />
          <AlertTitle>Error Operativo</AlertTitle>
          <AlertDescription className="text-xs">{actionError}</AlertDescription>
        </Alert>
      )}

      {/* ── Split-Frame (65% / 35%) ─────────────────────────────────────── */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* Lado Izquierdo (65%): Bandeja de Devoluciones a Inspeccionar ──── */}
        <section className="space-y-6 lg:col-span-8">
          {/* Controles de Búsqueda y Filtro de Estado */}
          <div className="flex flex-col gap-4 sm:flex-row">
            <div className="relative flex-1">
              <Search className="text-foreground-muted absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2" />
              <Input
                type="text"
                placeholder="Buscar por ID devolución, pedido o variante..."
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
              <option value={ReturnStatus.Requested}>Pendientes de Dictamen</option>
              <option value={ReturnStatus.Approved}>Aprobadas Comercial</option>
              <option value={ReturnStatus.Rejected}>Rechazadas</option>
              <option value={ReturnStatus.Refunded}>Reembolsadas</option>
              <option value="All">Todas las Devoluciones</option>
            </select>
          </div>

          {filteredReturns.length === 0 ? (
            <div className="border-border bg-surface rounded-none border p-12 text-center">
              <ClipboardCheck className="text-foreground-muted mx-auto mb-3 h-10 w-10" />
              <h3 className="text-foreground text-sm font-semibold">
                No hay devoluciones para inspeccionar
              </h3>
              <p className="text-foreground-muted mt-1 text-xs">
                Todas las devoluciones recibidas en bodega cuentan con dictamen técnico
                físico.
              </p>
            </div>
          ) : (
            <div className="border-border bg-surface overflow-hidden rounded-none border">
              <Table density="compact" aria-label="Devoluciones para inspección física">
                <TableHeader>
                  <TableRow>
                    <TableHead className="px-4 py-3">Devolución</TableHead>
                    <TableHead className="px-4 py-3">Pedido Original</TableHead>
                    <TableHead numeric className="px-4 py-3">
                      Cantidad
                    </TableHead>
                    <TableHead className="px-4 py-3">Dictamen Técnico</TableHead>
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
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-surface-muted border-l-brand border-l-2'
                            : 'hover:bg-surface-muted/40'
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
                            <span className="text-warning font-mono text-[11px]">
                              Por Inspeccionar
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

        {totalPages > 1 && (
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            totalItems={totalItems}
            onPageChange={setPage}
            className="mt-6"
          />
        )}

        {/* Lado Derecho (35%): Panel de Dictamen Físico ──────────────────── */}
        <section className="space-y-6 lg:col-span-4">
          {selectedReturn ? (
            <div className="border-border bg-surface space-y-5 rounded-none border p-6">
              <div className="border-border border-b pb-3">
                <span className="text-foreground-muted block font-mono text-[11px]">
                  EXPEDIENTE DE RECEPCIÓN
                </span>
                <h3 className="text-foreground mt-1 text-base font-bold">
                  Devolución #{selectedReturn.id.substring(0, 8)}
                </h3>
              </div>

              <div className="space-y-2.5 font-mono text-xs">
                <div>
                  <span className="text-foreground-muted block font-sans text-[11px]">
                    Pedido:
                  </span>
                  <span className="text-foreground">
                    #{selectedReturn.customerOrderId.slice(0, 8)}
                  </span>
                </div>
                <div>
                  <span className="text-foreground-muted block font-sans text-[11px]">
                    Producto:
                  </span>
                  <span className="text-foreground">
                    {selectedReturn.productName ?? 'Artículo'}
                  </span>
                </div>
                <div>
                  <span className="text-foreground-muted block font-sans text-[11px]">
                    Vendedor:
                  </span>
                  <span className="text-brand">
                    #{selectedReturn.vendorId?.slice(0, 8) ?? '—'}
                  </span>
                </div>
                <div>
                  <span className="text-foreground-muted block font-sans text-[11px]">
                    Unidades Recibidas:
                  </span>
                  <span className="text-foreground font-bold tabular-nums">
                    {selectedReturn.quantity} unidades
                  </span>
                </div>
              </div>

              {/* Formulario de Dictamen */}
              <form
                onSubmit={handleInspectSubmit}
                className="border-border space-y-4 border-t pt-2"
              >
                <span
                  id="inspect-verdict-label"
                  className="text-foreground-muted block text-xs font-semibold"
                >
                  Dictamen Físico de Recepción en Bodega
                </span>

                <div
                  className="grid grid-cols-2 gap-3"
                  role="group"
                  aria-labelledby="inspect-verdict-label"
                >
                  <button
                    type="button"
                    onClick={() => setIsGoodCondition(true)}
                    className={`flex flex-col items-center gap-1.5 rounded-none border p-3 text-xs font-semibold transition-all active:scale-[0.98] ${
                      isGoodCondition
                        ? 'border-brand bg-brand/10 text-brand'
                        : 'border-border bg-surface-muted/40 text-foreground-muted hover:border-foreground-muted'
                    }`}
                  >
                    <Check className="h-4 w-4" />
                    <span>Favorable (Intacto)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsGoodCondition(false)}
                    className={`flex flex-col items-center gap-1.5 rounded-none border p-3 text-xs font-semibold transition-all active:scale-[0.98] ${
                      !isGoodCondition
                        ? 'border-destructive bg-destructive/10 text-destructive'
                        : 'border-border bg-surface-muted/40 text-foreground-muted hover:border-foreground-muted'
                    }`}
                  >
                    <X className="h-4 w-4" />
                    <span>Desfavorable (Dañado)</span>
                  </button>
                </div>

                <Button
                  type="submit"
                  pill={true}
                  fillOnHover={true}
                  disabled={inspectMutation.isPending}
                  className="bg-brand text-primary-foreground hover:bg-brand/90 w-full text-xs font-semibold transition-all active:scale-[0.98]"
                >
                  {inspectMutation.isPending
                    ? 'Registrando...'
                    : 'Emitir Dictamen Físico'}
                </Button>
              </form>
            </div>
          ) : (
            <div className="border-border bg-surface text-foreground-muted rounded-none border p-8 text-center text-xs">
              Seleccione una devolución recibida en bodega para asentar el dictamen
              físico.
            </div>
          )}

          <div className="border-border bg-surface space-y-2 rounded-none border p-5">
            <div className="text-brand flex items-center gap-2 text-xs font-semibold">
              <ShieldCheck className="h-4 w-4" />
              <span>Separación de Competencias (ADR-0018)</span>
            </div>
            <p className="text-foreground-muted text-[11px] leading-relaxed">
              El Operador Logístico asienta únicamente la condición física del producto.
              La decisión de aceptar o rechazar comercialmente la devolución corresponde
              al vendedor dueño de la variante (ADR-0006).
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
