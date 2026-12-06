import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import {
  BoundaryNoticeCard,
  type BrandRole,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  LogoMark,
  PasswordInput,
} from '@zentric/ui';
import { AlertCircle, ArrowRight, Lock } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { getRoleHomePath } from '../../app/guards/routeGuards';
import { LoginSchema, mensajeDeError, UserRole, useLoginMutation } from '../../core';
import { sanitizeRedirect } from './LoginPage';

interface CorporateRoleIdentity {
  role: Exclude<BrandRole, 'buyer'>;
  label: string;
  stationTitle: string;
  description: string;
  email: string;
  route: string;
  legalNotice: string;
}

const CORPORATE_ROLE_IDENTITIES: CorporateRoleIdentity[] = [
  {
    role: 'seller',
    label: 'Vendedor',
    stationTitle: 'Consola de Socios · Seller Central',
    description:
      'Estación de gestión de catálogo, órdenes de venta y liquidaciones comerciales.',
    email: 'seller@zentric.local',
    route: '/seller',
    legalNotice: 'Acuerdo de Operación Comercial y Nivel de Servicio',
  },
  {
    role: 'logistics',
    label: 'Logística',
    stationTitle: 'Muelle & Centro de Operaciones',
    description:
      'Control de recepción, trazabilidad de despachos e inspección física de retornos.',
    email: 'logistics@zentric.local',
    route: '/logistics/fulfillments',
    legalNotice: 'Protocolo de Custodia de Mercancía y Operación de Muelle',
  },
  {
    role: 'supervisor',
    label: 'Supervisión',
    stationTitle: 'Fiscalización & Auditoría 360°',
    description: 'Inspección operativa y conciliación tributaria sin exposición de PII.',
    email: 'supervisor@zentric.local',
    route: '/supervisor',
    legalNotice: 'Protocolo de Auditoría Interna y Protección de Datos',
  },
  {
    role: 'admin',
    label: 'Admin',
    stationTitle: 'Gobierno Corporativo & RBAC',
    description:
      'Administración global de políticas de acceso, infraestructura y tesorería.',
    email: 'admin@zentric.local',
    route: '/admin',
    legalNotice: 'Políticas de Gobierno Corporativo y Cumplimiento Financiero',
  },
];

export function CorporateLoginPage() {
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as {
    aviso?: string;
    redirect?: string;
  };

  const loginMutation = useLoginMutation();

  const [activeRole, setActiveRole] = useState<Exclude<BrandRole, 'buyer'>>('seller');
  const [email, setEmail] = useState(
    import.meta.env.DEV ? CORPORATE_ROLE_IDENTITIES[0]!.email : '',
  );
  const [password, setPassword] = useState('');
  const [interceptedBuyerNotice, setInterceptedBuyerNotice] = useState(false);
  const [acceptCorporateTerms, setAcceptCorporateTerms] = useState(true);
  const [acceptDataCompliance, setAcceptDataCompliance] = useState(true);
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string;
    password?: string;
    legal?: string;
  }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const selectedIdentity =
    CORPORATE_ROLE_IDENTITIES.find((item) => item.role === activeRole) ??
    CORPORATE_ROLE_IDENTITIES[0]!;

  const selectRoleStation = (identity: CorporateRoleIdentity) => {
    setActiveRole(identity.role);
    if (import.meta.env.DEV) {
      setEmail(identity.email);
    }
    setFieldErrors({});
    setSubmitError(null);
    setInterceptedBuyerNotice(false);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setInterceptedBuyerNotice(false);

    if (!acceptCorporateTerms || !acceptDataCompliance) {
      setFieldErrors((prev) => ({
        ...prev,
        legal:
          'Debe aceptar los Términos de Operación y la Política de Confidencialidad para acceder a la estación.',
      }));
      return;
    }

    const validation = LoginSchema.safeParse({ email, password });
    if (!validation.success) {
      const formatted = validation.error.format();
      setFieldErrors({
        email: formatted.email?._errors[0],
        password: formatted.password?._errors[0],
      });
      return;
    }

    setFieldErrors({});

    try {
      const result = await loginMutation.mutateAsync({
        email: validation.data.email,
        password: validation.data.password,
      });

      // Boundary Enforcement: Si la cuenta pertenece a un Comprador B2C, bloqueamos el acceso corporativo
      if (result.role === UserRole.Buyer) {
        setInterceptedBuyerNotice(true);
        return;
      }

      const safeRedirect = sanitizeRedirect(search.redirect);
      const targetPath = safeRedirect ?? getRoleHomePath(result.role);
      await navigate({ to: targetPath });
    } catch (err: unknown) {
      setSubmitError(mensajeDeError(err, { enAcceso: true }));
    }
  };

  return (
    <div data-role={activeRole} className="mx-auto w-full max-w-[460px] py-2 sm:py-3">
      <Card
        surface="secondary"
        className="gap-0 rounded-xl border border-zinc-200/80 p-6 shadow-xs sm:p-7 dark:border-zinc-800/80"
      >
        <CardHeader className="space-y-3 p-0 pb-4">
          {/* Selector segmentado superior de estaciones RBAC */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
              <span className="font-semibold tracking-wider uppercase">
                Estación Operativa
              </span>
              <span className="font-medium text-teal-600 dark:text-teal-400">
                RBAC: {selectedIdentity.label}
              </span>
            </div>
            <div
              className="grid grid-cols-4 gap-1 rounded-lg border border-zinc-200/60 bg-zinc-100 p-1 dark:border-zinc-700/60 dark:bg-zinc-800/80"
              role="tablist"
              aria-label="Estaciones operativas"
            >
              {CORPORATE_ROLE_IDENTITIES.map((item) => {
                const isSelected = activeRole === item.role;
                return (
                  <button
                    key={item.role}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    data-role={item.role}
                    onClick={() => selectRoleStation(item)}
                    className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-all ${
                      isSelected
                        ? 'bg-white font-semibold text-zinc-900 shadow-xs dark:bg-zinc-900 dark:text-zinc-100'
                        : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                    }`}
                  >
                    <LogoMark userRole={item.role} className="size-3.5 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Título de la Estación Activa + Descripción Institucional */}
          <div className="space-y-1 pt-1">
            <CardTitle className="p-0">
              <h1 className="font-heading text-foreground text-xl leading-tight font-bold tracking-tight sm:text-2xl">
                {selectedIdentity.stationTitle}
              </h1>
            </CardTitle>
            <CardDescription className="text-foreground-muted min-h-[32px] text-xs leading-relaxed sm:min-h-[36px]">
              {selectedIdentity.description}
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent className="flex flex-col gap-3.5 p-0">
          {/* Boundary Enforcement: Intercepción si entra un Comprador B2C */}
          {interceptedBuyerNotice && (
            <BoundaryNoticeCard
              targetPortal="buyer"
              onJump={() => navigate({ to: '/login' })}
              onDismiss={() => setInterceptedBuyerNotice(false)}
            />
          )}

          {/* Error de Envío / Autenticación */}
          {submitError && (
            <div
              role="alert"
              className="border-destructive/25 bg-destructive/10 text-destructive flex items-center gap-2.5 rounded-lg border px-3 py-2 text-xs dark:text-red-400"
            >
              <AlertCircle className="size-4 shrink-0" />
              <span className="leading-snug">{submitError}</span>
            </div>
          )}

          {/* Formulario de Acceso Corporativo */}
          <form
            onSubmit={handleSubmit}
            className="space-y-3.5"
            noValidate
            aria-busy={loginMutation.isPending}
          >
            {/* Correo Institucional */}
            <div className="space-y-1.5">
              <Label
                htmlFor="corp-email"
                className="text-foreground text-xs font-medium tracking-wide"
              >
                Correo Institucional de {selectedIdentity.label}
              </Label>
              <Input
                id="corp-email"
                name="email"
                type="email"
                placeholder={
                  import.meta.env.DEV ? selectedIdentity.email : 'usuario@empresa.com'
                }
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  const nextEmail = e.target.value;
                  setEmail(nextEmail);
                  const matched = CORPORATE_ROLE_IDENTITIES.find((r) =>
                    nextEmail.toLowerCase().startsWith(r.role),
                  );
                  if (matched) setActiveRole(matched.role);
                  if (fieldErrors.email) {
                    setFieldErrors((prev) => ({ ...prev, email: undefined }));
                  }
                }}
                disabled={loginMutation.isPending}
                aria-invalid={Boolean(fieldErrors.email)}
                className="h-10 font-mono text-sm"
              />
              {fieldErrors.email && (
                <p className="text-destructive text-xs">{fieldErrors.email}</p>
              )}
            </div>

            {/* Contraseña con Toggle Accesible (PasswordInput) */}
            <div className="space-y-1.5">
              <Label
                htmlFor="corp-password"
                className="text-foreground text-xs font-medium tracking-wide"
              >
                Contraseña
              </Label>
              <PasswordInput
                id="corp-password"
                name="password"
                placeholder="••••••••••••"
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password) {
                    setFieldErrors((prev) => ({ ...prev, password: undefined }));
                  }
                }}
                disabled={loginMutation.isPending}
                hasError={Boolean(fieldErrors.password)}
                aria-invalid={Boolean(fieldErrors.password)}
              />
              {fieldErrors.password && (
                <p className="text-destructive text-xs">{fieldErrors.password}</p>
              )}
              <div className="flex justify-end">
                <Link
                  to="/recuperar-contrasena"
                  className="text-xs font-medium text-teal-600 underline-offset-2 hover:underline dark:text-teal-400"
                >
                  ¿Olvidaste tu contraseña?
                </Link>
              </div>
            </div>

            {/* Checkboxes de Términos Operativos y Confidencialidad */}
            <div className="space-y-1.5 rounded-lg border border-zinc-200/80 bg-zinc-50/60 p-2.5 text-xs text-zinc-600 dark:border-zinc-800/80 dark:bg-zinc-900/50 dark:text-zinc-400">
              <label className="flex cursor-pointer items-start gap-2 select-none">
                <input
                  type="checkbox"
                  checked={acceptCorporateTerms}
                  onChange={(e) => {
                    setAcceptCorporateTerms(e.target.checked);
                    if (fieldErrors.legal) {
                      setFieldErrors((prev) => ({ ...prev, legal: undefined }));
                    }
                  }}
                  className="mt-0.5 size-3.5 rounded border-zinc-300 accent-teal-600 dark:border-zinc-700"
                />
                <span className="leading-snug">
                  Acepto los{' '}
                  <Link
                    to="/terminos-y-condiciones"
                    className="font-medium text-zinc-900 underline underline-offset-2 hover:text-teal-600 dark:text-zinc-200 dark:hover:text-teal-400"
                  >
                    Términos de Operación ({selectedIdentity.label})
                  </Link>{' '}
                  y{' '}
                  <Link
                    to="/politica-de-privacidad"
                    className="font-medium text-zinc-900 underline underline-offset-2 hover:text-teal-600 dark:text-zinc-200 dark:hover:text-teal-400"
                  >
                    Privacidad
                  </Link>
                  .
                </span>
              </label>

              <label className="flex cursor-pointer items-start gap-2 select-none">
                <input
                  type="checkbox"
                  checked={acceptDataCompliance}
                  onChange={(e) => {
                    setAcceptDataCompliance(e.target.checked);
                    if (fieldErrors.legal) {
                      setFieldErrors((prev) => ({ ...prev, legal: undefined }));
                    }
                  }}
                  className="mt-0.5 size-3.5 rounded border-zinc-300 accent-teal-600 dark:border-zinc-700"
                />
                <span className="leading-snug">
                  Cumplo la{' '}
                  <Link
                    to="/cookies"
                    className="font-medium text-zinc-900 underline underline-offset-2 hover:text-teal-600 dark:text-zinc-200 dark:hover:text-teal-400"
                  >
                    Política de Confidencialidad y Tratamiento de Datos
                  </Link>
                  .
                </span>
              </label>

              {fieldErrors.legal && (
                <p className="text-destructive pt-0.5 text-xs font-medium">
                  {fieldErrors.legal}
                </p>
              )}
            </div>

            {/* Botón Principal de Envío */}
            <Button
              type="submit"
              disabled={loginMutation.isPending}
              className="h-10 w-full rounded-lg bg-zinc-900 font-semibold text-white shadow-xs transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
            >
              {loginMutation.isPending ? (
                <span className="flex items-center justify-center gap-2">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                  Abriendo estación como {selectedIdentity.label}...
                </span>
              ) : (
                <span className="flex items-center justify-center gap-2">
                  Entrar como {selectedIdentity.label}
                  <ArrowRight className="size-4" />
                </span>
              )}
            </Button>
          </form>

          {/* Pie de Auditoría por IP y Enlace a Compradores */}
          <div className="flex items-center justify-between border-t border-zinc-200/80 pt-1 text-[11px] text-zinc-500 dark:border-zinc-800/80 dark:text-zinc-400">
            <div className="flex items-center gap-1.5">
              <Lock className="size-3 shrink-0 text-teal-600 dark:text-teal-400" />
              <span>TLS 1.3 · Acceso auditado por IP</span>
            </div>
            <Link
              to="/login"
              className="font-medium text-zinc-700 transition-colors hover:text-teal-600 dark:text-zinc-300 dark:hover:text-teal-400"
            >
              Acceso Compradores →
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
