import { Link } from '@tanstack/react-router';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Input,
  PasswordInput,
} from '@zentric/ui';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle,
  FileText,
  Lock,
  Mail,
  RefreshCw,
  Shield,
  User as UserIcon,
  UserPlus,
} from 'lucide-react';
import type React from 'react';
import { useState } from 'react';
import type { CreateUserInput } from '../../core';
import {
  CreateUserSchema,
  NOMBRES_DE_ROL,
  UserRole,
  useCreateUserMutation,
} from '../../core';

export function CreateUserPage() {
  const [formData, setFormData] = useState<CreateUserInput>({
    identityDocument: '',
    fullName: '',
    email: '',
    password: '',
    role: UserRole.Seller,
  });

  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [successUserId, setSuccessUserId] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const createMutation = useCreateUserMutation();

  const handleChange = (field: keyof CreateUserInput, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    setFormErrors((prev) => {
      const copy = { ...prev };
      delete copy[field];
      return copy;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setFormErrors({});

    const validation = CreateUserSchema.safeParse(formData);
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
      setSuccessUserId(newId);
    } catch (err) {
      setServerError(
        err instanceof Error ? err.message : 'Error al dar de alta el usuario.',
      );
    }
  };

  const handleReset = () => {
    setFormData({
      identityDocument: '',
      fullName: '',
      email: '',
      password: '',
      role: UserRole.Seller,
    });
    setSuccessUserId(null);
    setServerError(null);
    setFormErrors({});
  };

  return (
    <div className="space-y-8 w-full max-w-full">
      {/* ── Encabezado ─────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-border">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Link
              to="/admin/users"
              className="text-foreground-muted hover:text-foreground transition-colors mr-1"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground font-sans">
              Alta de Usuario en Plataforma
            </h1>
            <Badge
              variant="outline"
              className="border-border text-brand font-mono text-xs"
            >
              Autoridad Administrativa
            </Badge>
          </div>
          <p className="text-sm text-foreground-muted">
            Incorporación controlada de roles de negocio (Vendedor, Operador Logístico,
            Supervisor o Administrador).
          </p>
        </div>
      </div>

      {/* ── Split-Frame (60% / 40%) ─────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Lado Izquierdo (60%): Formulario ─────────────────────────────── */}
        <section className="lg:col-span-7 space-y-6">
          {successUserId ? (
            <div className="rounded-none border border-brand/40 bg-surface p-8 space-y-6">
              <div className="flex items-center gap-3 text-brand">
                <CheckCircle className="h-7 w-7" />
                <h3 className="text-lg font-bold text-foreground font-sans">
                  ¡Usuario Registrado Exitosamente!
                </h3>
              </div>

              <p className="text-xs text-foreground-muted leading-relaxed">
                El usuario ha sido aprovisionado en la base de datos central con el rol
                asignado. Puede iniciar sesión de inmediato con sus credenciales.
              </p>

              <div className="p-4 rounded-none bg-surface-muted border border-border space-y-2 text-xs font-mono">
                <div className="flex justify-between">
                  <span className="text-foreground-muted">UUID Asignado:</span>
                  <span className="text-foreground">{successUserId}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-foreground-muted">Nombre:</span>
                  <span className="text-foreground">{formData.fullName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-foreground-muted">Correo:</span>
                  <span className="text-foreground">{formData.email}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-foreground-muted">Rol:</span>
                  <span className="text-brand">{NOMBRES_DE_ROL[formData.role]}</span>
                </div>
              </div>

              <div className="flex gap-4">
                <Button
                  onClick={handleReset}
                  variant="outline"
                  pill={true}
                  className="flex-1 border-border text-foreground-muted hover:text-foreground"
                >
                  Registrar Otro Usuario
                </Button>
                <Link to="/admin/users" className="flex-1">
                  <Button
                    pill={true}
                    className="w-full bg-brand text-primary-foreground hover:bg-brand/90 font-semibold"
                  >
                    Ir al Directorio
                  </Button>
                </Link>
              </div>
            </div>
          ) : (
            <div className="rounded-none border border-border bg-surface p-6 sm:p-8 space-y-6">
              {serverError && (
                <Alert
                  variant="destructive"
                  className="border-destructive bg-destructive/10 text-destructive"
                >
                  <AlertCircle className="h-4 w-4 text-destructive" />
                  <AlertTitle>Error al registrar usuario</AlertTitle>
                  <AlertDescription>{serverError}</AlertDescription>
                </Alert>
              )}

              <form onSubmit={handleSubmit} className="space-y-5">
                {/* Documento de Identidad */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="identity-document"
                    className="text-xs font-semibold text-foreground-muted flex items-center gap-1.5"
                  >
                    <FileText className="h-3.5 w-3.5 text-brand" />
                    Documento de Identidad (Cédula / NIT / Pasaporte)
                  </label>
                  <Input
                    id="identity-document"
                    type="text"
                    placeholder="Ej. 1020304050"
                    value={formData.identityDocument}
                    onChange={(e) => handleChange('identityDocument', e.target.value)}
                    aria-invalid={Boolean(formErrors.identityDocument)}
                    aria-describedby={
                      formErrors.identityDocument ? 'identity-document-error' : undefined
                    }
                    className="rounded-none bg-surface-muted border-border text-foreground font-mono text-sm placeholder:text-foreground-muted focus:border-brand"
                  />
                  {formErrors.identityDocument && (
                    <p
                      id="identity-document-error"
                      className="text-caption text-destructive"
                    >
                      {formErrors.identityDocument}
                    </p>
                  )}
                </div>

                {/* Nombre Completo */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="full-name"
                    className="text-xs font-semibold text-foreground-muted flex items-center gap-1.5"
                  >
                    <UserIcon className="h-3.5 w-3.5 text-brand" />
                    Nombre Completo o Razón Social
                  </label>
                  <Input
                    id="full-name"
                    type="text"
                    placeholder="Ej. Carlos Vendedor o Distribuciones SAS"
                    value={formData.fullName}
                    onChange={(e) => handleChange('fullName', e.target.value)}
                    aria-invalid={Boolean(formErrors.fullName)}
                    aria-describedby={formErrors.fullName ? 'full-name-error' : undefined}
                    className="rounded-none bg-surface-muted border-border text-foreground text-sm placeholder:text-foreground-muted focus:border-brand"
                  />
                  {formErrors.fullName && (
                    <p id="full-name-error" className="text-caption text-destructive">
                      {formErrors.fullName}
                    </p>
                  )}
                </div>

                {/* Correo Electrónico */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="email"
                    className="text-xs font-semibold text-foreground-muted flex items-center gap-1.5"
                  >
                    <Mail className="h-3.5 w-3.5 text-brand" />
                    Correo Electrónico Institucional
                  </label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="usuario@empresa.com"
                    value={formData.email}
                    onChange={(e) => handleChange('email', e.target.value)}
                    aria-invalid={Boolean(formErrors.email)}
                    aria-describedby={formErrors.email ? 'email-error' : undefined}
                    className="rounded-none bg-surface-muted border-border text-foreground text-sm placeholder:text-foreground-muted focus:border-brand"
                  />
                  {formErrors.email && (
                    <p id="email-error" className="text-caption text-destructive">
                      {formErrors.email}
                    </p>
                  )}
                </div>

                {/* Contraseña */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="password"
                    className="text-xs font-semibold text-foreground-muted flex items-center gap-1.5"
                  >
                    <Lock className="h-3.5 w-3.5 text-brand" />
                    Contraseña Inicial
                  </label>
                  <PasswordInput
                    id="password"
                    placeholder="Mínimo 8 caracteres"
                    value={formData.password}
                    onChange={(e) => handleChange('password', e.target.value)}
                    aria-invalid={Boolean(formErrors.password)}
                    aria-describedby={formErrors.password ? 'password-error' : undefined}
                    className="rounded-none bg-surface-muted border-border text-foreground text-sm placeholder:text-foreground-muted focus:border-brand"
                  />
                  {formErrors.password && (
                    <p id="password-error" className="text-caption text-destructive">
                      {formErrors.password}
                    </p>
                  )}
                </div>

                {/* Rol de Usuario */}
                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-foreground-muted flex items-center gap-1.5">
                    <Shield className="h-3.5 w-3.5 text-brand" />
                    Rol en la Plataforma
                  </span>
                  <select
                    value={formData.role}
                    onChange={(e) => handleChange('role', e.target.value as UserRole)}
                    aria-label="Seleccionar rol de usuario"
                    className="w-full bg-surface-muted border border-border text-foreground text-sm rounded-none px-3 py-2.5 outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  >
                    <option value={UserRole.Seller}>Vendedor</option>
                    <option value={UserRole.LogisticsOperator}>Operador Logístico</option>
                    <option value={UserRole.Supervisor}>Supervisor de Auditoría</option>
                    <option value={UserRole.Administrator}>
                      Administrador de Plataforma
                    </option>
                    <option value={UserRole.Buyer}>Comprador</option>
                  </select>
                  {formErrors.role && (
                    <p className="text-[11px] text-destructive">{formErrors.role}</p>
                  )}
                </div>

                <Button
                  type="submit"
                  disabled={createMutation.isPending}
                  pill={true}
                  fillOnHover={true}
                  className="w-full bg-brand text-primary-foreground hover:bg-brand/90 font-semibold"
                >
                  {createMutation.isPending ? (
                    <>
                      <RefreshCw className="h-4 w-4 mr-2 animate-spin" /> Creando
                      Usuario...
                    </>
                  ) : (
                    <>
                      <UserPlus className="h-4 w-4 mr-2" /> Crear Usuario
                    </>
                  )}
                </Button>
              </form>
            </div>
          )}
        </section>

        {/* Lado Derecho (40%): Políticas RBAC y Garantías ──────────────── */}
        <section className="lg:col-span-5 space-y-6">
          <div className="rounded-none border border-border bg-surface p-6 space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-brand font-sans flex items-center gap-2">
              <Shield className="h-4 w-4" />
              Invariante de Sesión Activa (INV-APP-01)
            </h3>
            <p className="text-xs text-foreground-muted leading-relaxed">
              La creación de usuarios por parte de un Administrador NO altera ni reemplaza
              la sesión activa en memoria RAM del operador actual. Las credenciales
              registradas quedan listas para su uso independiente.
            </p>
          </div>

          <div className="rounded-none border border-border bg-surface p-6 space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-foreground font-sans">
              Matriz Canónica de Roles Zentric
            </h3>
            <div className="space-y-3 text-xs text-foreground-muted">
              <div>
                <span className="font-semibold text-foreground block">Vendedor:</span>
                Catálogo propio, variantes físicas, existencias por bodega y aprobación de
                devoluciones.
              </div>
              <div>
                <span className="font-semibold text-foreground block">
                  Operador Logístico:
                </span>
                Empaque, despacho y certificación exclusiva de entrega, más inspección
                física.
              </div>
              <div>
                <span className="font-semibold text-foreground block">Supervisor:</span>
                Auditoría transversal 360° en modo sólo lectura y ajuste por conteo físico
                (ADR-0021).
              </div>
              <div>
                <span className="font-semibold text-foreground block">
                  Administrador:
                </span>
                Control total RBAC, bodegas físicas, facturación split y acreditación de
                reembolsos.
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
