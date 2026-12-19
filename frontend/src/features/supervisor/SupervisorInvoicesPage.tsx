import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Input,
  Pagination,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@zentric/ui';
import {
  AlertCircle,
  Layers,
  Receipt,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';
import type { Invoice, ListInvoicesPagedParams } from '../../core';
import {
  InvoiceType,
  NOMBRES_DE_TIPO_DE_FACTURA,
  useInvoicesPagedQuery,
} from '../../core';

/**
 * Libro Mayor Tributario del Supervisor (/supervisor/invoices).
 *
 * Frontend-Role-Modules.md sección 2.6:
 * Consume `GET /api/billing/invoices` en modo estricto de sólo lectura.
 * Desglosa Facturas Maestras (`Master`), comisiones de plataforma (`ZentricDetail` 5%)
 * y liquidaciones a vendedores (`VendorDetail` 95%). Cero botones de emisión o anulación.
 * Paginación server-side: el backend filtra, pagina y ordena; el frontend solo renderiza.
 */
export function SupervisorInvoicesPage() {
  const [typeFilter, setTypeFilter] = useState<string>('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  // Pagination params for server-side pagination
  const params: ListInvoicesPagedParams = {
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
  } = useInvoicesPagedQuery(params);
  const invoices = pagedResult?.items ?? [];
  const totalItems = pagedResult?.totalItems ?? 0;
  const totalPages = pagedResult?.totalPages ?? 0;

  const filteredInvoices = invoices.filter((inv: Invoice) => {
    const matchesSearch =
      !searchTerm.trim() ||
      inv.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
      inv.customerOrderId.toLowerCase().includes(searchTerm.toLowerCase()) ||
      inv.vendorId?.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesType = typeFilter === 'All' || inv.type === typeFilter;

    return matchesSearch && matchesType;
  });

  const selectedInvoice =
    invoices.find((inv: Invoice) => inv.id === selectedInvoiceId) ??
    filteredInvoices[0] ??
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
          className="border-destructive bg-destructive/10 text-destructive rounded-none border"
        >
          <AlertCircle className="text-destructive h-5 w-5" />
          <AlertTitle>Error al cargar el libro mayor tributario</AlertTitle>
          <AlertDescription>
            {error instanceof Error
              ? error.message
              : 'Ocurrió un error inesperado al consultar las facturas.'}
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

  const totalMaster = invoices
    .filter((i: Invoice) => i.type === InvoiceType.Master)
    .reduce((acc, i) => acc + i.totalAmount, 0);

  const totalCommission = invoices
    .filter((i: Invoice) => i.type === InvoiceType.ZentricDetail)
    .reduce((acc, i) => acc + i.totalAmount, 0);

  const totalVendors = invoices
    .filter((i: Invoice) => i.type === InvoiceType.VendorDetail)
    .reduce((acc, i) => acc + i.totalAmount, 0);

  return (
    <div className="w-full max-w-full space-y-8">
      {/* ── Encabezado ─────────────────────────────────────────────────── */}
      <div className="border-border flex flex-col justify-between gap-4 border-b pb-6 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-foreground font-sans text-2xl font-bold tracking-tight sm:text-3xl">
              Libro Mayor Tributario y Comisiones Split
            </h1>
            <Badge
              variant="outline"
              pill
              className="border-border text-brand font-mono text-xs"
            >
              {invoices.length} Comprobantes
            </Badge>
            <Badge
              variant="outline"
              pill
              className="border-border text-warning font-mono text-xs"
            >
              Sólo Lectura
            </Badge>
          </div>
          <p className="text-foreground-muted text-sm">
            Auditoría contable de Facturas Maestras, comisiones de plataforma (5%) y
            liquidaciones a vendedores (95%).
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
        {/* Lado Izquierdo (65%): Tabla de Facturas ──────────────────────── */}
        <section className="space-y-6 lg:col-span-8">
          <div className="flex flex-col gap-4 sm:flex-row">
            <div className="relative flex-1">
              <Search className="text-foreground-muted absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2" />
              <Input
                type="text"
                placeholder="Buscar por ID factura, pedido o vendedor..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="bg-surface border-border text-foreground placeholder:text-foreground-muted focus:border-brand rounded-none pl-10"
              />
            </div>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="Filtrar por tipo de factura"
              className="bg-surface border-border text-foreground focus-visible:border-ring focus-visible:ring-ring focus-visible:ring-offset-background rounded-none border px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
            >
              <option value="All">Todos los Comprobantes</option>
              <option value={InvoiceType.Master}>Factura Maestra (Comprador)</option>
              <option value={InvoiceType.ZentricDetail}>
                Detalle Comisión Zentric (5%)
              </option>
              <option value={InvoiceType.VendorDetail}>
                Detalle Liquidación Vendedor (95%)
              </option>
            </select>
          </div>

          {filteredInvoices.length === 0 ? (
            <div className="border-border bg-surface rounded-none border p-12 text-center">
              <Receipt className="text-foreground-muted mx-auto mb-3 h-10 w-10" />
              <h3 className="text-foreground text-sm font-semibold">
                No se encontraron facturas
              </h3>
              <p className="text-foreground-muted mt-1 text-xs">
                No existen comprobantes tributarios que coincidan con los criterios de
                auditoría.
              </p>
            </div>
          ) : (
            <div className="border-border bg-surface overflow-hidden rounded-none border">
              <Table density="comfortable">
                <TableHeader>
                  <TableRow className="border-border text-foreground-muted bg-surface-muted/40 border-b font-sans tracking-wider uppercase">
                    <TableHead className="px-4 py-3">Comprobante</TableHead>
                    <TableHead className="px-4 py-3">Pedido Original</TableHead>
                    <TableHead className="px-4 py-3">Tipo</TableHead>
                    <TableHead numeric className="px-4 py-3 text-right">
                      Importe
                    </TableHead>
                    <TableHead className="px-4 py-3">Emisión</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-border/60 divide-y">
                  {filteredInvoices.map((inv: Invoice) => {
                    const isSelected = selectedInvoice?.id === inv.id;
                    return (
                      <TableRow
                        key={inv.id}
                        onClick={() => setSelectedInvoiceId(inv.id)}
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedInvoiceId(inv.id);
                          }
                        }}
                        aria-selected={isSelected}
                        className={`focus-visible:outline-ring cursor-pointer transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 ${
                          isSelected ? 'bg-surface-muted' : 'hover:bg-surface-muted/40'
                        }`}
                      >
                        <TableCell className="text-foreground px-4 py-4 font-mono font-semibold">
                          #{inv.id.substring(0, 8)}
                        </TableCell>
                        <TableCell className="text-foreground-muted px-4 py-4 font-mono">
                          #{inv.customerOrderId.substring(0, 8)}
                        </TableCell>
                        <TableCell className="px-4 py-4">
                          {inv.type === InvoiceType.Master ? (
                            <Badge
                              variant="outline"
                              pill
                              className="border-brand/40 text-brand font-mono text-xs"
                            >
                              Maestra
                            </Badge>
                          ) : inv.type === InvoiceType.ZentricDetail ? (
                            <Badge
                              variant="outline"
                              pill
                              className="border-warning/40 text-warning font-mono text-xs"
                            >
                              Comisión 5%
                            </Badge>
                          ) : (
                            <div className="space-y-0.5">
                              <Badge
                                variant="outline"
                                pill
                                className="border-foreground-muted/40 text-foreground-muted font-mono text-xs"
                              >
                                Vendedor 95%
                              </Badge>
                              {inv.vendorId && (
                                <div className="text-foreground-muted font-mono text-xs">
                                  Vend: #{inv.vendorId.substring(0, 6)}
                                </div>
                              )}
                            </div>
                          )}
                        </TableCell>
                        <TableCell
                          numeric
                          className="text-foreground px-4 py-4 text-right font-mono font-bold tabular-nums"
                        >
                          ${inv.totalAmount.toLocaleString('es-CO')}{' '}
                          <span className="text-foreground-muted text-xs">
                            {inv.currency}
                          </span>
                        </TableCell>
                        <TableCell className="text-foreground-muted px-4 py-4 font-mono text-xs">
                          {inv.issuedAt ? inv.issuedAt.substring(0, 10) : '—'}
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

        {/* Lado Derecho (35%): Resumen Contable Split y Ficha de Factura ── */}
        <section className="space-y-6 lg:col-span-4">
          <div className="border-border bg-surface space-y-4 rounded-none border p-6">
            <h3 className="text-foreground flex items-center gap-2 font-sans text-xs font-bold tracking-wider uppercase">
              <Layers className="text-brand h-4 w-4" />
              Balance Consolidado Split
            </h3>

            <div className="space-y-2.5 font-mono text-xs">
              <div className="bg-surface-muted/50 border-border flex justify-between rounded-none border p-2.5">
                <span className="text-foreground-muted">Facturas Maestras (100%):</span>
                <span className="text-foreground font-bold tabular-nums">
                  ${totalMaster.toLocaleString('es-CO')}
                </span>
              </div>
              <div className="bg-surface-muted/50 border-border flex justify-between rounded-none border p-2.5">
                <span className="text-foreground-muted">Comisiones Zentric (5%):</span>
                <span className="text-warning font-bold tabular-nums">
                  ${totalCommission.toLocaleString('es-CO')}
                </span>
              </div>
              <div className="bg-surface-muted/50 border-border flex justify-between rounded-none border p-2.5">
                <span className="text-foreground-muted">
                  Liquidación Vendedores (95%):
                </span>
                <span className="text-brand font-bold tabular-nums">
                  ${totalVendors.toLocaleString('es-CO')}
                </span>
              </div>
            </div>
          </div>

          {selectedInvoice && (
            <div className="border-border bg-surface space-y-4 rounded-none border p-6">
              <div className="border-border border-b pb-3">
                <span className="text-foreground-muted block font-mono text-xs uppercase">
                  Comprobante Seleccionado
                </span>
                <h4 className="text-foreground mt-1 font-mono text-base font-bold">
                  #{selectedInvoice.id}
                </h4>
              </div>

              <div className="space-y-2 font-mono text-xs">
                <div className="flex justify-between">
                  <span className="text-foreground-muted font-sans">
                    Pedido Asociado:
                  </span>
                  <span className="text-foreground">
                    #{selectedInvoice.customerOrderId}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-foreground-muted font-sans">
                    Tipo de Comprobante:
                  </span>
                  <span className="text-brand">
                    {NOMBRES_DE_TIPO_DE_FACTURA[selectedInvoice.type]}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-foreground-muted font-sans">
                    Vendedor Titular:
                  </span>
                  <span className="text-foreground">
                    {selectedInvoice.vendorId ?? 'Plataforma Zentric'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-foreground-muted font-sans">Importe Total:</span>
                  <span className="text-foreground font-bold tabular-nums">
                    ${selectedInvoice.totalAmount.toLocaleString('es-CO')}{' '}
                    {selectedInvoice.currency}
                  </span>
                </div>
              </div>
            </div>
          )}

          <div className="border-border bg-surface space-y-2 rounded-none border p-5">
            <div className="text-brand flex items-center gap-2 text-xs font-semibold">
              <ShieldCheck className="h-4 w-4" />
              <span>Política BillingRead (Sólo Lectura)</span>
            </div>
            <p className="text-foreground-muted text-xs leading-relaxed">
              La emisión y la anulación legal de comprobantes tributarios están reservadas
              exclusivamente al rol Administrador bajo la política{' '}
              <code className="text-foreground font-mono">BillingGenerate</code>.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
