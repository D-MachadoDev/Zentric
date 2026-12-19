import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import {
  BoundaryNoticeCard,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  Input,
  Label,
  PasswordInput,
  Spinner,
} from '@zentric/ui';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Mail,
  ShoppingBag,
  Store,
} from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { getRoleHomePath } from '../../app/guards/routeGuards';
import { appServices } from '../../app/providers/appServices';
import { LoginSchema, mensajeDeError, UserRole, useLoginMutation } from '../../core';
import { syncGuestFavoritesToBackend } from '../buyer/favoritesSync';
import {
  consumePendingGuestCheckout,
  getGuestCartCount,
  hasPendingGuestCheckout,
  syncGuestCartToBackend,
} from '../buyer/guestCart';

/**
 * Sanitiza rutas de redirección bloqueando open redirect y protocolos externos (CWE-601).
 * Solo admite rutas relativas que inicien con un único '/' y descarta barras dobles ('//'),
 * secuencias de escape con backslash ('\') y esquemas de protocolo.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function sanitizeRedirect(rawRedirect: string | undefined | null): string | null {
  if (!rawRedirect || typeof rawRedirect !== 'string') return null;
  const trimmed = rawRedirect.trim();
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('/\\') ||
    trimmed.includes('\\') ||
    trimmed.includes('://')
  ) {
    return null;
  }
  return trimmed;
}

function getRoleSpanishLabel(role: UserRole): string {
  switch (role) {
    case UserRole.Seller:
      return 'Vendedor';
    case UserRole.Administrator:
      return 'Administrador';
    case UserRole.LogisticsOperator:
      return 'Logística';
    case UserRole.Supervisor:
      return 'Supervisión';
    default:
      return 'Operaciones';
  }
}

export function LoginPage() {
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as {
    aviso?: string;
    redirect?: string;
  };

  const loginMutation = useLoginMutation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string;
    password?: string;
  }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [interceptedBoundary, setInterceptedBoundary] = useState<{
    role: UserRole;
    roleName: string;
  } | null>(null);
  const guestItemCount = getGuestCartCount();

  const completePostLoginNavigation = async (role: UserRole) => {
    if (role === UserRole.Buyer) {
      const hadPendingCheckout = hasPendingGuestCheckout();
      try {
        await syncGuestCartToBackend(appServices.api);
        consumePendingGuestCheckout();
      } catch (syncError) {
        // Blocker D1: Si falla la sincronización con el backend, no abortamos el login.
        // Se preserva la sesión y se mantiene el flag en almacenamiento para reintento.
        console.warn(
          'Fallo no bloqueante al sincronizar carrito de invitado tras login:',
          syncError,
        );
      }

      try {
        await syncGuestFavoritesToBackend(appServices.api);
      } catch (syncError) {
        // No bloqueante: la migración de favoritos ya ignora errores por ítem,
        // este catch solo protege el flujo ante cualquier excepción inesperada.
        console.warn(
          'Fallo no bloqueante al sincronizar favoritos de invitado tras login:',
          syncError,
        );
      }

      // Blocker D2: Si el usuario tenía un checkout pendiente, se prioriza ir a /buyer/cart
      if (hadPendingCheckout) {
        void navigate({ to: '/buyer/cart' });
        return;
      }
    }
    const safeRedirect = sanitizeRedirect(search.redirect);
    const targetPath = safeRedirect ?? getRoleHomePath(role);
    void navigate({ to: targetPath });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setInterceptedBoundary(null);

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

      // Boundary Enforcement: El portal de login (/login) es exclusivo para Compradores.
      // Si se detecta un rol corporativo, interceptamos el flujo y presentamos BoundaryNoticeCard.
      if (result.role !== UserRole.Buyer) {
        setInterceptedBoundary({
          role: result.role,
          roleName: getRoleSpanishLabel(result.role),
        });
        return;
      }

      await completePostLoginNavigation(result.role);
    } catch (err: unknown) {
      setSubmitError(mensajeDeError(err, { enAcceso: true }));
    }
  };

  const renderAviso = () => {
    if (search.aviso === 'sin-sesion') {
      return (
        <div
          role="status"
          className="border-info/25 bg-info/10 text-info flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-xs"
        >
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          <div className="leading-snug">
            <span className="font-semibold">Sesión Requerida. </span>
            <span>Ingresa con tu cuenta para consultar tus pedidos y direcciones.</span>
          </div>
        </div>
      );
    }
    if (search.aviso === 'expirada') {
      return (
        <div
          role="status"
          className="border-warning/25 bg-warning/10 text-warning flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-xs"
        >
          <Clock className="size-4 shrink-0" aria-hidden="true" />
          <div className="leading-snug">
            <span className="font-semibold">Sesión Expirada. </span>
            <span>
              Por tu seguridad la sesión ha caducado. Ingresa nuevamente tus datos.
            </span>
          </div>
        </div>
      );
    }
    if (search.aviso === 'cuenta-creada') {
      return (
        <div
          role="status"
          className="border-success/25 bg-success/10 text-success flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-xs"
        >
          <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
          <div className="leading-snug">
            <span className="font-semibold">Cuenta Creada Exitosamente. </span>
            <span>Inicia sesión para continuar con tu compra.</span>
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div data-role="buyer" className="mx-auto w-full max-w-[420px] py-2 sm:py-3">
      <Card
        surface="secondary"
        className="border-border gap-0 rounded-xl border p-6 shadow-xs sm:p-8"
      >
        <CardHeader className="space-y-1.5 p-0 pb-5">
          {guestItemCount > 0 && (
            <div className="mb-2">
              <Link
                to="/buyer/cart"
                className="border-success/30 bg-success/10 text-success hover:border-success/50 focus-visible:ring-brand/30 inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none"
              >
                <ShoppingBag className="size-3.5" aria-hidden="true" />
                <span>{guestItemCount} ítem(s) en tu carrito</span>
              </Link>
            </div>
          )}

          <CardTitle className="p-0">
            <h1 className="font-heading text-foreground text-2xl leading-tight font-bold tracking-tight">
              Iniciar sesión
            </h1>
          </CardTitle>
          <CardDescription className="text-foreground-muted pt-0.5 text-sm leading-relaxed">
            Ingresa a tu cuenta para gestionar tus compras y pedidos.
          </CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col gap-3.5 p-0">
          {interceptedBoundary && (
            <BoundaryNoticeCard
              targetPortal="corporate"
              detectedRoleName={interceptedBoundary.roleName}
              onJump={() => navigate({ to: '/acceso-corporativo' })}
              onDismiss={() => setInterceptedBoundary(null)}
            />
          )}

          {renderAviso()}

          {submitError && (
            <div
              role="alert"
              className="border-destructive/25 bg-destructive/10 text-destructive flex items-center gap-2.5 rounded-lg border px-3 py-2 text-xs dark:text-red-400"
            >
              <AlertCircle className="size-4 shrink-0" />
              <span className="leading-snug">{submitError}</span>
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="space-y-3.5"
            noValidate
            aria-busy={loginMutation.isPending}
          >
            <div className="space-y-1.5">
              <Label
                htmlFor="email"
                className="text-foreground text-xs font-medium tracking-wide"
              >
                Correo electrónico
              </Label>
              <div className="relative">
                <Mail
                  className="text-foreground-muted pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2"
                  aria-hidden="true"
                />
                <Input
                  id="email"
                  name="email"
                  type="email"
                  placeholder="tu@correo.com"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (fieldErrors.email) {
                      setFieldErrors((prev) => ({ ...prev, email: undefined }));
                    }
                  }}
                  disabled={loginMutation.isPending}
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? 'email-error' : undefined}
                  className="border-border bg-surface text-foreground placeholder:text-foreground-muted focus-visible:border-brand focus-visible:ring-brand/25 h-10 rounded-lg border pl-10 text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none"
                />
              </div>
              {fieldErrors.email && (
                <p
                  id="email-error"
                  role="alert"
                  className="text-destructive text-xs font-medium"
                >
                  {fieldErrors.email}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label
                htmlFor="password"
                className="text-foreground text-xs font-medium tracking-wide"
              >
                Contraseña
              </Label>
              <PasswordInput
                id="password"
                name="password"
                placeholder="••••••••"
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
                aria-describedby={fieldErrors.password ? 'password-error' : undefined}
              />
              {fieldErrors.password && (
                <p
                  id="password-error"
                  role="alert"
                  className="text-destructive text-xs font-medium"
                >
                  {fieldErrors.password}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between pt-0.5">
              <div className="inline-flex items-center gap-2">
                <Checkbox
                  id="rememberMe"
                  checked={rememberMe}
                  onCheckedChange={(checked) => setRememberMe(checked === true)}
                />
                <Label
                  htmlFor="rememberMe"
                  className="text-foreground-muted hover:text-foreground cursor-pointer text-xs select-none"
                >
                  Recordarme
                </Label>
              </div>

              <button
                type="button"
                onClick={() => navigate({ to: '/recuperar-contrasena' })}
                className="text-foreground-muted hover:text-foreground focus-visible:ring-brand/30 cursor-pointer rounded-xs text-xs font-medium transition-colors hover:underline focus-visible:ring-2 focus-visible:outline-none"
              >
                ¿Olvidaste tu contraseña?
              </button>
            </div>

            <Button
              type="submit"
              disabled={loginMutation.isPending}
              size="lg"
              className="bg-brand text-primary-foreground hover:bg-brand-strong focus-visible:ring-brand mt-1.5 h-10 w-full cursor-pointer rounded-lg text-sm font-semibold shadow-xs transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 active:scale-[0.99]"
            >
              {loginMutation.isPending ? (
                <span className="flex items-center justify-center gap-2">
                  <Spinner size="sm" className="text-current" />
                  Iniciando sesión…
                </span>
              ) : (
                <span className="flex items-center justify-center gap-2">
                  Continuar
                  <ArrowRight className="h-4 w-4" />
                </span>
              )}
            </Button>

            <div className="text-foreground-muted flex flex-wrap items-center justify-center gap-1.5 pt-1 text-center text-xs [text-wrap:balance]">
              <span>Al continuar, aceptas nuestros</span>
              <Link
                to="/terms"
                className="text-foreground hover:text-brand font-medium underline underline-offset-2 transition-colors"
              >
                Términos de Servicio
              </Link>
              <span className="text-border" aria-hidden="true">
                ·
              </span>
              <Link
                to="/privacy"
                className="text-foreground hover:text-brand font-medium underline underline-offset-2 transition-colors"
              >
                Política de Privacidad
              </Link>
              <span>.</span>
            </div>
          </form>

          <div className="relative my-3">
            <div className="absolute inset-0 flex items-center">
              <div className="border-border w-full border-t" />
            </div>
          </div>

          <div className="text-foreground-muted text-center text-xs">
            <span>¿No tienes cuenta? </span>
            <Link
              to="/register"
              className="text-foreground font-semibold transition-colors hover:underline"
            >
              Regístrate gratis
            </Link>
          </div>
        </CardContent>
      </Card>

      <div className="text-foreground-muted mt-3 flex items-center justify-center gap-2 text-center text-xs">
        <Store className="text-foreground-muted size-3.5 shrink-0" />
        <span>¿Eres vendedor? </span>
        <Link
          to="/acceso-corporativo"
          className="text-foreground font-medium transition-colors hover:underline"
        >
          Portal Corporativo →
        </Link>
      </div>
    </div>
  );
}
