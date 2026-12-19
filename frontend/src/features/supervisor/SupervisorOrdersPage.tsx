import { Link } from '@tanstack/react-router';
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
  Eye,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
} from 'lucide-react';
import { useState } from 'react';
import type { ListOrdersPagedParams, OrderListItem } from '../../core';
import {
  NOMBRES_DE_ESTADO_DE_PEDIDO,
  OrderStatus,
  TONOS_DE_ESTADO_DE_PEDIDO,
  useOrdersPagedQuery,
} from '../../core';

/**
 * Vista global de pedidos para el Supervisor (/supervisor/orders).
 *
 * Frontend-Role-Modules.md sección 2.6:
 * DataTable global de pedidos con filtro por `OrderStatus` y búsqueda por texto
 * en modo estricto de sólo lectura (cero botones de mutación comercial).
 * Paginación server-side: el backend filtra, pagina y ordena; el frontend solo renderiza.
 */
export function SupervisorOrdersPage() {
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  const parsedStatus = statusFilter === 'All' ? undefined : (statusFilter as OrderStatus);

  // Pagination params for server-side pagination
  const params: ListOrdersPagedParams = {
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
  } = useOrdersPagedQuery(params);
  const orders = pagedResult?.items ?? [];
  const totalItems = pagedResult?.totalItems ?? 0;
  const totalPages = pagedResult?.totalPages ?? 0;

  const filteredOrders = orders.filter((ord: OrderListItem) => {
    const matchesSearch =
      !searchTerm.trim() ||
      ord.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
      ord.buyerId?.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesStatus = statusFilter === 'All' || ord.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  const selectedOrder =
    orders.find((o: OrderListItem) => o.id === selectedOrderId) ??
    filteredOrders[0] ??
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
          <AlertTitle>Error al cargar pedidos globales</AlertTitle>
          <AlertDescription>
            {error instanceof Error
              ? error.message
              : 'Ocurrió un error inesperado al consultar los pedidos.'}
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
              Auditoría Global de Pedidos
            </h1>
            <Badge
              variant="outline"
              pill={true}
              className="border-border text-brand font-mono text-xs"
            >
              {orders.length} Pedidos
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
            Inspección transversal de órdenes de compra en toda la plataforma sin acciones
            de alteración comercial.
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
        {/* Lado Izquierdo (65%): Tabla de Pedidos ───────────────────────── */}
        <section className="space-y-6 lg:col-span-8">
          <div className="flex flex-col gap-4 sm:flex-row">
            <div className="relative flex-1">
              <Search className="text-foreground-muted absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2" />
              <Input
                type="text"
                placeholder="Buscar por ID de pedido o identificador de comprador..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="bg-surface border-border text-foreground placeholder:text-foreground-muted focus:border-brand rounded-none pl-10"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filtrar por estado de pedido"
              className="bg-surface border-border text-foreground focus-visible:border-ring focus-visible:ring-ring focus-visible:ring-offset-background rounded-none border px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
            >
              <option value="All">Todos los Estados</option>
              <option value={OrderStatus.Cart}>En Carrito</option>
              <option value={OrderStatus.PendingPayment}>
                Pendiente de Pago (15 min)
              </option>
              <option value={OrderStatus.Paid}>Pagado</option>
              <option value={OrderStatus.Dispatched}>Despachado</option>
              <option value={OrderStatus.Delivered}>Entregado</option>
              <option value={OrderStatus.Cancelled}>Cancelado</option>
            </select>
          </div>

          {filteredOrders.length === 0 ? (
            <div className="border-border bg-surface rounded-none border p-12 text-center">
              <ShoppingBag className="text-foreground-muted mx-auto mb-3 h-10 w-10" />
              <h3 className="text-foreground text-sm font-semibold">
                No se encontraron pedidos
              </h3>
              <p className="text-foreground-muted mt-1 text-xs">
                No existen órdenes que coincidan con el estado o término de búsqueda
                indicado.
              </p>
            </div>
          ) : (
            <div className="border-border bg-surface overflow-hidden rounded-none border">
              <Table density="comfortable">
                <TableHeader>
                  <TableRow className="border-border text-foreground-muted bg-surface-muted/40 border-b font-sans tracking-wider uppercase">
                    <TableHead className="px-4 py-3">ID Pedido</TableHead>
                    <TableHead className="px-4 py-3">Comprador (Ref)</TableHead>
                    <TableHead className="px-4 py-3">Estado</TableHead>
                    <TableHead numeric className="px-4 py-3 text-right">
                      Líneas
                    </TableHead>
                    <TableHead numeric className="px-4 py-3 text-right">
                      Total
                    </TableHead>
                    <TableHead className="px-4 py-3 text-right">Auditoría</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-border/60 divide-y">
                  {filteredOrders.map((ord: OrderListItem) => {
                    const isSelected = selectedOrder?.id === ord.id;
                    return (
                      <TableRow
                        key={ord.id}
                        onClick={() => setSelectedOrderId(ord.id)}
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedOrderId(ord.id);
                          }
                        }}
                        aria-selected={isSelected}
                        className={`focus-visible:outline-ring cursor-pointer transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 ${
                          isSelected ? 'bg-surface-muted' : 'hover:bg-surface-muted/40'
                        }`}
                      >
                        <TableCell className="text-foreground px-4 py-4 font-mono font-semibold">
                          #{ord.id.substring(0, 8)}
                        </TableCell>
                        <TableCell className="text-foreground-muted px-4 py-4 font-mono">
                          {ord.buyerId ? `#${ord.buyerId.substring(0, 8)}` : 'Anónimo'}
                        </TableCell>
                        <TableCell className="px-4 py-4">
                          <StatusBadge tone={TONOS_DE_ESTADO_DE_PEDIDO[ord.status]}>
                            {NOMBRES_DE_ESTADO_DE_PEDIDO[ord.status]}
                          </StatusBadge>
                        </TableCell>
                        <TableCell
                          numeric
                          className="text-foreground-muted px-4 py-4 text-right font-mono tabular-nums"
                        >
                          {ord.itemCount}
                        </TableCell>
                        <TableCell
                          numeric
                          className="text-brand px-4 py-4 text-right font-mono font-bold tabular-nums"
                        >
                          ${ord.totalAmount.toLocaleString('es-CO')}{' '}
                          <span className="text-foreground-muted text-xs">
                            {ord.currency}
                          </span>
                        </TableCell>
                        <TableCell className="px-4 py-4 text-right">
                          <Link
                            to="/supervisor/orders/$orderId"
                            params={{ orderId: ord.id }}
                            className="text-brand inline-flex items-center gap-1 font-mono text-xs hover:underline"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Expediente 360°
                          </Link>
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

        {/* Lado Derecho (35%): Resumen de Orden Seleccionada ────────────── */}
        <section className="space-y-6 lg:col-span-4">
          {selectedOrder ? (
            <div className="border-border bg-surface space-y-5 rounded-none border p-6">
              <div className="border-border border-b pb-4">
                <span className="text-foreground-muted block font-mono text-xs uppercase">
                  Resumen de Pedido Seleccionado
                </span>
                <h3 className="text-foreground mt-1 font-mono text-lg font-bold">
                  #{selectedOrder.id}
                </h3>
                <Badge
                  variant="outline"
                  pill={true}
                  className="border-brand/40 text-brand mt-2 font-mono text-xs"
                >
                  Estado: {NOMBRES_DE_ESTADO_DE_PEDIDO[selectedOrder.status]}
                </Badge>
              </div>

              <div className="space-y-3 font-mono text-xs">
                <div className="flex justify-between">
                  <span className="text-foreground-muted font-sans">Ref. Comprador:</span>
                  <span className="text-foreground">
                    {selectedOrder.buyerId ?? 'N/A'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-foreground-muted font-sans">
                    Cantidad de Ítems:
                  </span>
                  <span className="text-foreground tabular-nums">
                    {selectedOrder.itemCount}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-foreground-muted font-sans">Importe Total:</span>
                  <span className="text-brand font-bold tabular-nums">
                    ${selectedOrder.totalAmount.toLocaleString('es-CO')}{' '}
                    {selectedOrder.currency}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-foreground-muted font-sans">Fecha Registro:</span>
                  <span className="text-foreground">
                    {selectedOrder.createdAt
                      ? selectedOrder.createdAt.substring(0, 10)
                      : '—'}
                  </span>
                </div>
              </div>

              <div className="border-border border-t pt-3">
                <Link
                  to="/supervisor/orders/$orderId"
                  params={{ orderId: selectedOrder.id }}
                  className="bg-surface-muted hover:bg-border border-brand/40 text-brand inline-flex w-full items-center justify-center gap-2 rounded-full border px-4 py-2.5 text-xs font-semibold transition-colors"
                >
                  <Eye className="h-4 w-4" />
                  Abrir Expediente 360° del Pedido
                </Link>
              </div>
            </div>
          ) : (
            <div className="border-border bg-surface text-foreground-muted rounded-none border p-8 text-center text-xs">
              Seleccione un pedido de la tabla para previsualizar su ficha de control.
            </div>
          )}

          <div className="border-border bg-surface space-y-2 rounded-none border p-5">
            <div className="text-brand flex items-center gap-2 text-xs font-semibold">
              <ShieldCheck className="h-4 w-4" />
              <span>Política OrderRead (Sólo Lectura)</span>
            </div>
            <p className="text-foreground-muted text-xs leading-relaxed">
              El Supervisor tiene visibilidad global sobre todos los estados del ciclo de
              compra sin permisos para cancelar órdenes, ejecutar pagos ni modificar
              direcciones de entrega.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
