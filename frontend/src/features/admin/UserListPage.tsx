import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import {
  Users,
  Search,
  UserPlus,
  ShieldAlert,
  ShieldCheck,
  RefreshCw,
  AlertCircle,
  CheckCircle,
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
  useUsersPagedQuery,
  useBlockUserMutation,
  useActivateUserMutation,
} from '../../core';
import type { ListUsersPagedParams, User } from '../../core';
import { UserRole } from '../../core';
import { NOMBRES_DE_ROL } from '../../core';

export function UserListPage() {
  const [roleFilter, setRoleFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  const parsedRole = roleFilter === 'All' ? undefined : (roleFilter as UserRole);

  // Pagination params for server-side pagination
  const params: ListUsersPagedParams = {
    role: parsedRole,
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
  } = useUsersPagedQuery(params);
  const users = pagedResult?.items ?? [];
  const totalItems = pagedResult?.totalItems ?? 0;
  const totalPages = pagedResult?.totalPages ?? 0;

  const blockMutation = useBlockUserMutation();
  const activateMutation = useActivateUserMutation();

  const filteredUsers = users.filter((u: User) => {
    const matchesSearch =
      !searchTerm.trim() ||
      u.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.identityDocument.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesStatus =
      statusFilter === 'All' ||
      (statusFilter === 'Active' && u.isActive) ||
      (statusFilter === 'Blocked' && !u.isActive);

    return matchesSearch && matchesStatus;
  });

  const selectedUser =
    users.find((u: User) => u.id === selectedUserId) ?? filteredUsers[0] ?? null;

  const handleBlock = async (id: string) => {
    setActionError(null);
    setActionSuccess(null);
    try {
      await blockMutation.mutateAsync(id);
      setActionSuccess('Usuario bloqueado exitosamente.');
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Error al bloquear el usuario.',
      );
    }
  };

  const handleActivate = async (id: string) => {
    setActionError(null);
    setActionSuccess(null);
    try {
      await activateMutation.mutateAsync(id);
      setActionSuccess('Usuario reactivado exitosamente.');
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Error al reactivar el usuario.',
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
          <AlertTitle>Error al consultar el directorio</AlertTitle>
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
              Directorio de Usuarios y Acceso RBAC
            </h1>
            <Badge
              variant="outline"
              className="border-border text-brand font-mono text-xs"
            >
              {users.length} Registros
            </Badge>
          </div>
          <p className="text-foreground-muted text-sm">
            Administración centralizada de cuentas de Compradores, Vendedores, Operadores
            Logísticos y Supervisores.
          </p>
        </div>

        <div className="flex items-center gap-3">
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
          <Link to="/admin/users/new">
            <Button
              size="sm"
              pill={true}
              className="bg-brand text-primary-foreground hover:bg-brand/90 font-semibold"
            >
              <UserPlus className="mr-2 h-4 w-4" />
              Alta de Usuario
            </Button>
          </Link>
        </div>
      </div>

      {/* ── Feedback de Acciones ────────────────────────────────────────── */}
      {actionSuccess && (
        <Alert className="border-brand/40 bg-brand/10 text-brand">
          <CheckCircle className="text-brand h-4 w-4" />
          <AlertTitle>Operación Exitosa</AlertTitle>
          <AlertDescription>{actionSuccess}</AlertDescription>
        </Alert>
      )}

      {actionError && (
        <Alert
          variant="destructive"
          className="border-destructive bg-destructive/10 text-destructive"
        >
          <AlertCircle className="text-destructive h-4 w-4" />
          <AlertTitle>Error Operativo</AlertTitle>
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      )}

      {/* ── Split-Frame (70% / 30%) ─────────────────────────────────────── */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* Lado Izquierdo (70%): Tabla de Usuarios y Filtros ────────────── */}
        <section className="space-y-6 lg:col-span-8">
          {/* Barra de Filtros */}
          <div className="flex flex-col gap-4 sm:flex-row">
            <div className="relative flex-1">
              <Search className="text-foreground-muted absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2" />
              <Input
                type="text"
                placeholder="Buscar por nombre, correo o documento..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="bg-surface border-border text-foreground placeholder:text-foreground-muted focus:border-brand pl-10"
              />
            </div>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              aria-label="Filtrar por rol de usuario"
              className="bg-surface border-border text-foreground focus-visible:border-ring focus-visible:ring-ring focus-visible:ring-offset-background rounded-none border px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
            >
              <option value="All">Todos los Roles</option>
              <option value={UserRole.Buyer}>Comprador</option>
              <option value={UserRole.Seller}>Vendedor</option>
              <option value={UserRole.LogisticsOperator}>Operador Logístico</option>
              <option value={UserRole.Supervisor}>Supervisor</option>
              <option value={UserRole.Administrator}>Administrador</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filtrar por estado de usuario"
              className="bg-surface border-border text-foreground focus-visible:border-ring focus-visible:ring-ring focus-visible:ring-offset-background rounded-none border px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
            >
              <option value="All">Todos los Estados</option>
              <option value="Active">Activos</option>
              <option value="Blocked">Bloqueados</option>
            </select>
          </div>

          {/* Tabla de Usuarios */}
          {filteredUsers.length === 0 ? (
            <div className="border-border bg-surface rounded-none border p-12 text-center">
              <Users className="text-foreground-muted mx-auto mb-3 h-10 w-10" />
              <h3 className="text-foreground text-sm font-semibold">
                No se encontraron usuarios
              </h3>
              <p className="text-foreground-muted mt-1 text-xs">
                No hay cuentas que coincidan con los filtros aplicados.
              </p>
            </div>
          ) : (
            <div className="border-border bg-surface overflow-hidden rounded-none border">
              <Table density="compact" aria-label="Directorio de usuarios">
                <TableHeader>
                  <TableRow>
                    <TableHead className="px-4 py-3">Usuario</TableHead>
                    <TableHead className="px-4 py-3">Documento</TableHead>
                    <TableHead className="px-4 py-3">Rol</TableHead>
                    <TableHead className="px-4 py-3">Estado</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredUsers.map((u: User) => {
                    const isSelected = selectedUser?.id === u.id;
                    return (
                      <TableRow
                        key={u.id}
                        onClick={() => setSelectedUserId(u.id)}
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedUserId(u.id);
                          }
                        }}
                        aria-selected={isSelected}
                        className={`focus-visible:outline-ring cursor-pointer transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 ${
                          isSelected
                            ? 'bg-surface-muted border-l-brand border-l-2'
                            : 'hover:bg-surface-muted/40'
                        }`}
                      >
                        <TableCell className="px-4 py-4">
                          <div className="text-foreground font-medium">{u.name}</div>
                          <div className="text-foreground-muted font-mono text-[11px]">
                            {u.email}
                          </div>
                        </TableCell>
                        <TableCell className="text-foreground-muted px-4 py-4 font-mono">
                          {u.identityDocument}
                        </TableCell>
                        <TableCell className="px-4 py-4">
                          <Badge
                            variant="outline"
                            className="text-caption border-border text-brand font-mono"
                          >
                            {NOMBRES_DE_ROL[u.role]}
                          </Badge>
                        </TableCell>
                        <TableCell className="px-4 py-4">
                          {u.isActive ? (
                            <span className="text-brand inline-flex items-center gap-1.5 text-xs">
                              <span className="bg-brand h-1.5 w-1.5 rounded-full" />
                              Activo
                            </span>
                          ) : (
                            <span className="text-destructive inline-flex items-center gap-1.5 text-xs">
                              <span className="bg-destructive h-1.5 w-1.5 rounded-full" />
                              Bloqueado
                            </span>
                          )}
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

        {/* Lado Derecho (30%): Ficha Lateral y Acciones ───────────────────── */}
        <section className="space-y-6 lg:col-span-4">
          {selectedUser ? (
            <div className="border-border bg-surface space-y-6 rounded-none border p-6">
              <div className="border-border border-b pb-4">
                <span className="text-foreground-muted block font-mono text-[11px]">
                  EXPEDIENTE DE IDENTIDAD
                </span>
                <h3 className="text-foreground mt-1 text-lg font-bold">
                  {selectedUser.name}
                </h3>
                <span className="text-brand font-mono text-xs">
                  {NOMBRES_DE_ROL[selectedUser.role]}
                </span>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <span className="text-foreground-muted block text-[11px]">
                    Correo Electrónico
                  </span>
                  <p className="text-foreground mt-0.5 font-mono">{selectedUser.email}</p>
                </div>

                <div>
                  <span className="text-foreground-muted block text-[11px]">
                    Documento de Identidad
                  </span>
                  <p className="text-foreground mt-0.5 font-mono">
                    {selectedUser.identityDocument}
                  </p>
                </div>

                <div>
                  <span className="text-foreground-muted block text-[11px]">
                    Identificador Único (UUID)
                  </span>
                  <p className="text-foreground-muted mt-0.5 font-mono text-[11px] break-all">
                    {selectedUser.id}
                  </p>
                </div>

                <div>
                  <span className="text-foreground-muted block text-[11px]">
                    Estado de la Cuenta
                  </span>
                  <p className="mt-0.5 font-semibold">
                    {selectedUser.isActive ? (
                      <span className="text-brand">Habilitado para operar</span>
                    ) : (
                      <span className="text-destructive">
                        Acceso bloqueado en plataforma
                      </span>
                    )}
                  </p>
                </div>
              </div>

              {/* Botón de Acción Bloquear / Reactivar */}
              <div className="border-border border-t pt-2">
                {selectedUser.isActive ? (
                  <Button
                    variant="outline"
                    pill={true}
                    onClick={() => handleBlock(selectedUser.id)}
                    disabled={blockMutation.isPending}
                    className="border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive w-full text-xs"
                  >
                    <ShieldAlert className="mr-2 h-4 w-4" />
                    {blockMutation.isPending ? 'Bloqueando...' : 'Bloquear Acceso'}
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    pill={true}
                    onClick={() => handleActivate(selectedUser.id)}
                    disabled={activateMutation.isPending}
                    className="border-brand/60 text-brand hover:bg-brand/10 w-full text-xs"
                  >
                    <ShieldCheck className="mr-2 h-4 w-4" />
                    {activateMutation.isPending ? 'Reactivando...' : 'Reactivar Acceso'}
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div className="border-border bg-surface text-foreground-muted rounded-none border p-8 text-center text-xs">
              Seleccione un usuario de la lista para ver su expediente y gestionar
              permisos.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
