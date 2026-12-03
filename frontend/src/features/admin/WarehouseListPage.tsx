import { useState } from 'react';
import {
  Warehouse as WarehouseIcon,
  Plus,
  Search,
  RefreshCw,
  AlertCircle,
  CheckCircle,
  Layers,
  MapPin,
  Building2,
  Edit2,
  X,
  User as UserIcon,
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
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@zentric/ui';
import {
  useWarehousesPagedQuery,
  useCreateWarehouseMutation,
  useUpdateWarehouseMutation,
  useUsersQuery,
  getDefaultSession,
} from '../../core';
import { CreateWarehouseSchema, UpdateWarehouseSchema } from '../../core';
import type {
  CreateWarehouseInput,
  ListWarehousesPagedParams,
  UpdateWarehouseInput,
  Warehouse,
  User,
} from '../../core';
import { WarehouseType, UserRole } from '../../core';

export function WarehouseListPage() {
  const session = getDefaultSession();
  const currentRole = session?.getRole() ?? null;
  const currentUserId = session?.getUserId() ?? '00000000-0000-0000-0000-000000000001';
  const isSellerMode = currentRole === UserRole.Seller;

  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('All');
  const [page, setPage] = useState(1);

  // Pagination params for server-side pagination
  const params: ListWarehousesPagedParams = {
    vendorId: isSellerMode ? currentUserId : undefined,
    page: page - 1, // backend uses 0-based
    size: 20,
  };

  const [formData, setFormData] = useState<CreateWarehouseInput>({
    name: '',
    location: '',
    capacity: 1000,
    type: isSellerMode ? WarehouseType.Vendor : WarehouseType.Marketplace,
    vendorId: isSellerMode ? currentUserId : null,
  });

  const [editingWarehouse, setEditingWarehouse] = useState<Warehouse | null>(null);
  const [editFormData, setEditFormData] = useState<UpdateWarehouseInput>({
    name: '',
    location: '',
    capacity: 1000,
    isActive: true,
  });
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});
  const [editError, setEditError] = useState<string | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const {
    data: pagedResult,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useWarehousesPagedQuery(params);
  const warehouses = pagedResult?.items ?? [];
  const totalItems = pagedResult?.totalItems ?? 0;
  const totalPages = pagedResult?.totalPages ?? 0;

  const { data: usersRaw } = useUsersQuery(undefined, undefined, {
    enabled: !isSellerMode,
  });
  const users = Array.isArray(usersRaw)
    ? usersRaw
    : ((usersRaw as { items?: User[] } | null | undefined)?.items ?? []);
  const sellerUsers = users.filter((u: User) => u.role === UserRole.Seller);

  const createMutation = useCreateWarehouseMutation();
  const updateMutation = useUpdateWarehouseMutation();

  const filteredWarehouses = warehouses.filter((w: Warehouse) => {
    const matchesSearch =
      !searchTerm.trim() ||
      w.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      w.location.toLowerCase().includes(searchTerm.toLowerCase()) ||
      w.id.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesType = typeFilter === 'All' || w.type === typeFilter;

    return matchesSearch && matchesType;
  });

  const handleFieldChange = (
    field: keyof CreateWarehouseInput,
    value: string | number | null,
  ) => {
    setFormData((prev) => {
      const next = { ...prev, [field]: value };
      if (field === 'type' && value === WarehouseType.Marketplace) {
        next.vendorId = null;
      }
      return next;
    });

    setFormErrors((prev) => {
      const copy = { ...prev };
      delete copy[field];
      return copy;
    });
  };

  const handleCreateWarehouse = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    setActionSuccess(null);
    setFormErrors({});

    const normalizedInput: CreateWarehouseInput = isSellerMode
      ? {
          ...formData,
          type: WarehouseType.Vendor,
          vendorId: formData.vendorId || currentUserId,
        }
      : formData;

    const validation = CreateWarehouseSchema.safeParse(normalizedInput);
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
      setActionSuccess(`Bodega creada exitosamente con ID: ${newId.substring(0, 8)}...`);
      setFormData({
        name: '',
        location: '',
        capacity: 1000,
        type: isSellerMode ? WarehouseType.Vendor : WarehouseType.Marketplace,
        vendorId: isSellerMode ? currentUserId : null,
      });
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Error al crear la bodega física.',
      );
    }
  };

  const handleStartEdit = (w: Warehouse) => {
    setEditingWarehouse(w);
    setEditFormData({
      name: w.name,
      location: w.location,
      capacity: w.capacity,
      isActive: w.isActive,
    });
    setEditErrors({});
    setEditError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingWarehouse) return;
    setEditError(null);
    setEditErrors({});

    const validation = UpdateWarehouseSchema.safeParse(editFormData);
    if (!validation.success) {
      const errMap: Record<string, string> = {};
      for (const err of validation.error.issues) {
        if (err.path[0]) {
          errMap[err.path[0] as string] = err.message;
        }
      }
      setEditErrors(errMap);
      return;
    }

    try {
      await updateMutation.mutateAsync({
        id: editingWarehouse.id,
        input: validation.data,
      });
      setActionSuccess(`Bodega "${validation.data.name}" actualizada con éxito.`);
      setEditingWarehouse(null);
    } catch (err) {
      setEditError(
        err instanceof Error ? err.message : 'Error al actualizar la bodega física.',
      );
    }
  };

  const getWarehouseOwnerLabel = (w: Warehouse) => {
    if (w.type === WarehouseType.Marketplace) {
      return {
        title: 'Zentric Marketplace',
        subtitle: 'Fulfillment Central',
        isCentral: true,
      };
    }
    const owner = users.find((u: User) => u.id === w.vendorId);
    if (owner) {
      return {
        title: owner.name,
        subtitle: owner.email,
        isCentral: false,
      };
    }
    return {
      title: 'Vendedor Titular',
      subtitle: w.vendorId ? `ID: ${w.vendorId.substring(0, 8)}...` : 'Sin asignar',
      isCentral: false,
    };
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
          <AlertTitle>Error al cargar la red de bodegas</AlertTitle>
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
              Red de Bodegas Físicas
            </h1>
            <Badge
              variant="outline"
              className="border-border text-brand font-mono text-xs"
            >
              {warehouses.length} Nodos
            </Badge>
          </div>
          <p className="text-foreground-muted text-sm">
            Supervisión y aprovisionamiento de centros de distribución Centrales Zentric y
            bodegas propias de vendedores.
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
        {/* Lado Izquierdo (65%): Tabla de Bodegas ───────────────────────── */}
        <section className="space-y-6 lg:col-span-8">
          {/* Controles de Búsqueda y Filtro */}
          <div className="flex flex-col gap-4 sm:flex-row">
            <div className="relative flex-1">
              <Search className="text-foreground-muted absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2" />
              <Input
                type="text"
                placeholder="Buscar por nombre, ubicación o ID..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="bg-surface border-border text-foreground placeholder:text-foreground-muted focus:border-brand pl-10"
              />
            </div>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="Filtrar por tipo de bodega"
              className="bg-surface border-border text-foreground focus-visible:border-ring focus-visible:ring-ring focus-visible:ring-offset-background rounded-none border px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
            >
              <option value="All">Todos los Tipos</option>
              <option value={WarehouseType.Marketplace}>Central Marketplace</option>
              <option value={WarehouseType.Vendor}>Bodega de Vendedor</option>
            </select>
          </div>

          {filteredWarehouses.length === 0 ? (
            <div className="border-border bg-surface rounded-none border p-12 text-center">
              <WarehouseIcon className="text-foreground-muted mx-auto mb-3 h-10 w-10" />
              <h3 className="text-foreground text-sm font-semibold">
                No se encontraron bodegas
              </h3>
              <p className="text-foreground-muted mt-1 text-xs">
                Ajuste los criterios de búsqueda o registre una nueva bodega física.
              </p>
            </div>
          ) : (
            <div className="border-border bg-surface overflow-hidden rounded-none border">
              <Table density="compact" aria-label="Red de bodegas físicas">
                <TableHeader>
                  <TableRow>
                    <TableHead className="px-4 py-3">Bodega</TableHead>
                    <TableHead className="px-4 py-3">Ubicación</TableHead>
                    <TableHead numeric className="px-4 py-3">
                      Capacidad
                    </TableHead>
                    <TableHead className="px-4 py-3">Titular / Propietario</TableHead>
                    <TableHead className="px-4 py-3">Tipo</TableHead>
                    <TableHead className="px-4 py-3">Estado</TableHead>
                    <TableHead numeric className="px-4 py-3">
                      Acciones
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredWarehouses.map((w: Warehouse) => {
                    const owner = getWarehouseOwnerLabel(w);
                    return (
                      <TableRow
                        key={w.id}
                        className="hover:bg-surface-muted/40 transition-colors"
                      >
                        <TableCell className="px-4 py-4">
                          <div className="text-foreground flex items-center gap-2 font-semibold">
                            <Building2 className="text-brand h-4 w-4" />
                            {w.name}
                          </div>
                          <div className="text-foreground-muted mt-0.5 font-mono text-[11px]">
                            ID: {w.id}
                          </div>
                        </TableCell>
                        <TableCell className="text-foreground-muted px-4 py-4 font-mono text-xs">
                          <div className="flex items-center gap-1.5">
                            <MapPin className="text-foreground-muted h-3.5 w-3.5" />
                            {w.location}
                          </div>
                        </TableCell>
                        <TableCell
                          numeric
                          className="text-foreground px-4 py-4 font-mono font-semibold tabular-nums"
                        >
                          {w.capacity.toLocaleString('es-CO')}{' '}
                          <span className="text-foreground-muted text-[10px] uppercase">
                            m³
                          </span>
                        </TableCell>
                        <TableCell className="px-4 py-4">
                          <div className="space-y-0.5">
                            <div className="text-foreground flex items-center gap-1.5 font-semibold">
                              <UserIcon
                                className={`h-3.5 w-3.5 ${
                                  owner.isCentral ? 'text-brand' : 'text-warning'
                                }`}
                              />
                              <span>{owner.title}</span>
                            </div>
                            <div className="text-foreground-muted font-mono text-[11px]">
                              {owner.subtitle}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="px-4 py-4">
                          {w.type === WarehouseType.Marketplace ? (
                            <Badge
                              variant="outline"
                              className="border-brand/40 text-brand font-mono text-[11px]"
                            >
                              Central Marketplace
                            </Badge>
                          ) : (
                            <Badge
                              variant="outline"
                              className="border-warning/40 text-warning font-mono text-[11px]"
                            >
                              Vendedor
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="px-4 py-4">
                          {w.isActive ? (
                            <span className="text-brand inline-flex items-center gap-1.5 text-xs">
                              <span className="bg-brand h-1.5 w-1.5 rounded-full" />
                              Activa
                            </span>
                          ) : (
                            <span className="text-foreground-muted inline-flex items-center gap-1.5 text-xs">
                              <span className="bg-foreground-muted h-1.5 w-1.5 rounded-full" />
                              Inactiva
                            </span>
                          )}
                        </TableCell>
                        <TableCell numeric className="px-4 py-4">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            pill={true}
                            onClick={() => handleStartEdit(w)}
                            className="border-border hover:border-brand text-foreground-muted hover:text-brand h-7 px-2.5 text-xs transition-colors active:scale-[0.98]"
                          >
                            <Edit2 className="mr-1 h-3 w-3" /> Editar
                          </Button>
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

        {/* Lado Derecho (35%): Formulario de Registro de Bodega ─────────── */}
        <section className="space-y-6 lg:col-span-4">
          <div className="border-border bg-surface space-y-5 rounded-none border p-6">
            <div className="border-border border-b pb-3">
              <h3 className="text-foreground flex items-center gap-2 text-sm font-bold tracking-wider uppercase">
                <Plus className="text-brand h-4 w-4" />
                Registrar Bodega Física
              </h3>
              <p className="text-foreground-muted mt-1 text-[11px]">
                Alta de nuevo nodo logístico central o delegado.
              </p>
            </div>

            {actionSuccess && (
              <Alert className="border-brand/40 bg-brand/10 text-brand">
                <CheckCircle className="text-brand h-4 w-4" />
                <AlertTitle>Operación Exitosa</AlertTitle>
                <AlertDescription className="text-xs">{actionSuccess}</AlertDescription>
              </Alert>
            )}

            {actionError && (
              <Alert
                variant="destructive"
                className="border-destructive bg-destructive/10 text-destructive"
              >
                <AlertCircle className="text-destructive h-4 w-4" />
                <AlertTitle>Error al crear</AlertTitle>
                <AlertDescription className="text-xs">{actionError}</AlertDescription>
              </Alert>
            )}

            <form onSubmit={handleCreateWarehouse} className="space-y-4 text-xs">
              {/* Nombre */}
              <div className="space-y-1">
                <label
                  htmlFor="warehouse-name"
                  className="text-foreground-muted font-semibold"
                >
                  Nombre de la Bodega
                </label>
                <Input
                  id="warehouse-name"
                  type="text"
                  placeholder="Ej. Bodega Central Fontibón"
                  value={formData.name}
                  onChange={(e) => handleFieldChange('name', e.target.value)}
                  aria-invalid={Boolean(formErrors.name)}
                  aria-describedby={formErrors.name ? 'warehouse-name-error' : undefined}
                  className="bg-surface-muted border-border text-foreground focus:border-brand rounded-none text-xs"
                />
                {formErrors.name && (
                  <p id="warehouse-name-error" className="text-caption text-destructive">
                    {formErrors.name}
                  </p>
                )}
              </div>

              {/* Ubicación */}
              <div className="space-y-1">
                <label
                  htmlFor="warehouse-location"
                  className="text-foreground-muted font-semibold"
                >
                  Ubicación / Dirección
                </label>
                <Input
                  id="warehouse-location"
                  type="text"
                  placeholder="Ej. Calle 26 # 92-32, Bogotá"
                  value={formData.location}
                  onChange={(e) => handleFieldChange('location', e.target.value)}
                  aria-invalid={Boolean(formErrors.location)}
                  aria-describedby={
                    formErrors.location ? 'warehouse-location-error' : undefined
                  }
                  className="bg-surface-muted border-border text-foreground focus:border-brand rounded-none text-xs"
                />
                {formErrors.location && (
                  <p
                    id="warehouse-location-error"
                    className="text-caption text-destructive"
                  >
                    {formErrors.location}
                  </p>
                )}
              </div>

              {/* Capacidad */}
              <div className="space-y-1">
                <label
                  htmlFor="warehouse-capacity"
                  className="text-foreground-muted font-semibold"
                >
                  Capacidad Volumétrica (m³)
                </label>
                <Input
                  id="warehouse-capacity"
                  type="number"
                  min={0}
                  value={formData.capacity}
                  onChange={(e) =>
                    handleFieldChange(
                      'capacity',
                      Number.parseInt(e.target.value, 10) || 0,
                    )
                  }
                  aria-invalid={Boolean(formErrors.capacity)}
                  aria-describedby={
                    formErrors.capacity ? 'warehouse-capacity-error' : undefined
                  }
                  className="bg-surface-muted border-border text-foreground focus:border-brand rounded-none font-mono text-xs"
                />
                {formErrors.capacity && (
                  <p
                    id="warehouse-capacity-error"
                    className="text-caption text-destructive"
                  >
                    {formErrors.capacity}
                  </p>
                )}
              </div>

              {/* Tipo */}
              {isSellerMode ? (
                <div className="border-brand/30 bg-brand/10 space-y-1 rounded-none border p-3">
                  <span className="text-brand block font-mono text-[10px] font-semibold tracking-wider uppercase">
                    Titularidad Automática de Vendedor
                  </span>
                  <p className="text-caption text-foreground-muted">
                    Esta bodega se registrará como{' '}
                    <strong className="text-foreground">
                      Bodega Propia del Vendedor
                    </strong>{' '}
                    asociada automáticamente a tu cuenta comercial.
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
                  <label
                    htmlFor="warehouse-type"
                    className="text-foreground-muted font-semibold"
                  >
                    Tipo Canónico de Bodega
                  </label>
                  <select
                    id="warehouse-type"
                    value={formData.type}
                    onChange={(e) =>
                      handleFieldChange('type', e.target.value as WarehouseType)
                    }
                    aria-label="Seleccionar tipo de bodega"
                    className="bg-surface-muted border-border text-foreground focus-visible:border-ring focus-visible:ring-ring focus-visible:ring-offset-background w-full rounded-none border px-3 py-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
                  >
                    <option value={WarehouseType.Marketplace}>Central Zentric</option>
                    <option value={WarehouseType.Vendor}>
                      Bodega Propia de Vendedor
                    </option>
                  </select>
                </div>
              )}

              {/* Vendedor Dueño (sólo si Vendor en modo Admin) */}
              {!isSellerMode && formData.type === WarehouseType.Vendor && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="warehouse-vendor-id"
                    className="text-foreground-muted font-semibold"
                  >
                    ID del Vendedor Dueño (UUID)
                  </label>
                  {sellerUsers.length > 0 && (
                    <select
                      value={formData.vendorId ?? ''}
                      onChange={(e) => handleFieldChange('vendorId', e.target.value)}
                      aria-label="Seleccionar vendedor registrado"
                      className="bg-surface-muted border-border text-foreground focus-visible:border-ring focus-visible:ring-ring focus-visible:ring-offset-background w-full rounded-none border px-3 py-1.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
                    >
                      <option value="">
                        -- Seleccionar vendedor del directorio o ingresar UUID --
                      </option>
                      {sellerUsers.map((seller) => (
                        <option key={seller.id} value={seller.id}>
                          {seller.name} ({seller.email})
                        </option>
                      ))}
                    </select>
                  )}
                  <Input
                    id="warehouse-vendor-id"
                    type="text"
                    placeholder="UUID del vendedor titular"
                    value={formData.vendorId ?? ''}
                    onChange={(e) => handleFieldChange('vendorId', e.target.value)}
                    aria-invalid={Boolean(formErrors.vendorId)}
                    aria-describedby={
                      formErrors.vendorId ? 'warehouse-vendor-id-error' : undefined
                    }
                    className="bg-surface-muted border-border text-foreground focus:border-brand rounded-none font-mono text-xs"
                  />
                  {formErrors.vendorId && (
                    <p
                      id="warehouse-vendor-id-error"
                      className="text-caption text-destructive"
                    >
                      {formErrors.vendorId}
                    </p>
                  )}
                </div>
              )}

              <Button
                type="submit"
                disabled={createMutation.isPending}
                pill={true}
                fillOnHover={true}
                className="bg-brand text-primary-foreground hover:bg-brand/90 mt-2 w-full text-xs font-semibold"
              >
                {createMutation.isPending ? (
                  <>
                    <RefreshCw className="mr-2 h-3.5 w-3.5 animate-spin" /> Registrando
                    Bodega...
                  </>
                ) : (
                  <>
                    <WarehouseIcon className="mr-2 h-3.5 w-3.5" /> Guardar Bodega
                  </>
                )}
              </Button>
            </form>
          </div>

          <div className="border-border bg-surface space-y-2 rounded-none border p-5">
            <div className="text-brand flex items-center gap-2 text-xs font-semibold">
              <Layers className="h-4 w-4" />
              <span>Regla Canónica de Bodegas</span>
            </div>
            <p className="text-foreground-muted text-[11px] leading-relaxed">
              Las bodegas centrales pertenecen a la infraestructura de Zentric y no tienen
              dueño asignado. Las bodegas propias pertenecen a un vendedor específico para
              su almacenamiento.
            </p>
          </div>
        </section>
      </div>

      {/* ── Modal de Edición de Bodega ───────────────────────────────────── */}
      {editingWarehouse && (
        <div className="animate-in fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm duration-200">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-warehouse-title"
            className="bg-surface border-border w-full max-w-lg space-y-5 rounded-none border p-6 shadow-2xl"
          >
            <div className="border-border flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <div className="bg-brand/10 text-brand rounded-none p-2">
                  <Edit2 className="h-4 w-4" />
                </div>
                <div>
                  <h3
                    id="edit-warehouse-title"
                    className="text-foreground text-sm font-bold"
                  >
                    Editar Bodega Física
                  </h3>
                  <p className="text-foreground-muted font-mono text-[11px]">
                    ID: {editingWarehouse.id}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingWarehouse(null)}
                className="text-foreground-muted hover:text-foreground hover:bg-surface-muted rounded-full p-1 transition-colors"
                aria-label="Cerrar modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {editError && (
              <Alert
                variant="destructive"
                className="border-destructive bg-destructive/10 text-destructive"
              >
                <AlertCircle className="text-destructive h-4 w-4" />
                <AlertTitle>Error al actualizar</AlertTitle>
                <AlertDescription className="text-xs">{editError}</AlertDescription>
              </Alert>
            )}

            <form onSubmit={handleSaveEdit} className="space-y-4 text-xs">
              <div className="space-y-1">
                <label
                  htmlFor="edit-warehouse-name"
                  className="text-foreground-muted font-semibold"
                >
                  Nombre de la Bodega
                </label>
                <Input
                  id="edit-warehouse-name"
                  type="text"
                  value={editFormData.name}
                  onChange={(e) =>
                    setEditFormData((prev) => ({ ...prev, name: e.target.value }))
                  }
                  className="bg-surface-muted border-border text-foreground focus:border-brand rounded-none text-xs"
                />
                {editErrors.name && (
                  <p className="text-destructive text-[11px]">{editErrors.name}</p>
                )}
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="edit-warehouse-location"
                  className="text-foreground-muted font-semibold"
                >
                  Ubicación
                </label>
                <Input
                  id="edit-warehouse-location"
                  type="text"
                  value={editFormData.location}
                  onChange={(e) =>
                    setEditFormData((prev) => ({ ...prev, location: e.target.value }))
                  }
                  className="bg-surface-muted border-border text-foreground focus:border-brand rounded-none text-xs"
                />
                {editErrors.location && (
                  <p className="text-destructive text-[11px]">{editErrors.location}</p>
                )}
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="edit-warehouse-capacity"
                  className="text-foreground-muted font-semibold"
                >
                  Capacidad de Almacenamiento (m³)
                </label>
                <Input
                  id="edit-warehouse-capacity"
                  type="number"
                  min={0}
                  value={editFormData.capacity}
                  onChange={(e) =>
                    setEditFormData((prev) => ({
                      ...prev,
                      capacity: Number(e.target.value),
                    }))
                  }
                  className="bg-surface-muted border-border text-foreground focus:border-brand rounded-none font-mono text-xs"
                />
                {editErrors.capacity && (
                  <p className="text-destructive text-[11px]">{editErrors.capacity}</p>
                )}
              </div>

              <div className="bg-surface-muted border-border flex items-center justify-between rounded-none border p-3.5">
                <div>
                  <div className="text-foreground-muted text-xs font-semibold">
                    Estado Operativo
                  </div>
                  <div className="text-foreground-muted text-[11px]">
                    {editFormData.isActive
                      ? 'Bodega activa para recepción de stock y despachos'
                      : 'Bodega inactiva temporalmente'}
                  </div>
                </div>
                <input
                  type="checkbox"
                  id="warehouse-active-toggle"
                  checked={editFormData.isActive}
                  onChange={(e) =>
                    setEditFormData((prev) => ({ ...prev, isActive: e.target.checked }))
                  }
                  className="border-border text-brand focus:ring-brand bg-surface h-4 w-4 cursor-pointer rounded focus:ring-offset-0"
                />
              </div>

              <div className="border-border flex items-center justify-end gap-3 border-t pt-3">
                <Button
                  type="button"
                  variant="outline"
                  pill={true}
                  onClick={() => setEditingWarehouse(null)}
                  className="border-border text-foreground hover:bg-surface-muted text-xs"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={updateMutation.isPending}
                  pill={true}
                  fillOnHover={true}
                  className="bg-brand text-primary-foreground hover:bg-brand/90 text-xs font-semibold"
                >
                  {updateMutation.isPending ? (
                    <>
                      <RefreshCw className="mr-1.5 h-3 w-3 animate-spin" /> Guardando...
                    </>
                  ) : (
                    'Guardar Cambios'
                  )}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
