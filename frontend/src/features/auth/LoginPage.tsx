import { useState, type FormEvent } from 'react';
import { useNavigate, useSearch, Link } from '@tanstack/react-router';
import { useLoginMutation, LoginSchema, UserRole, mensajeDeError } from '../../core';
import { getRoleHomePath } from '../../app/guards/routeGuards';
import { appServices } from '../../app/providers/appServices';
import {
  consumePendingGuestCheckout,
  hasPendingGuestCheckout,
  getGuestCartCount,
  syncGuestCartToBackend,
} from '../buyer/guestCart';
import { syncGuestFavoritesToBackend } from '../buyer/favoritesSync';
import {
  Button,
  Input,
  PasswordInput,
  BoundaryNoticeCard,
  Label,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  Checkbox,
  Spinner,
} from '@zentric/ui';
import {
  ArrowRight,
  Store,
  CheckCircle2,
  AlertCircle,
  Clock,
  Mail,
  ShoppingBag,
} from 'lucide-react';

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
        <div className="flex items-center gap-2.5 rounded-lg border border-teal-500/25 bg-teal-500/10 px-3 py-2 text-xs text-teal-800 dark:text-teal-300">
          <AlertCircle className="size-4 shrink-0 text-teal-600 dark:text-teal-400" />
          <div className="leading-snug">
            <span className="font-semibold">Sesión Requerida. </span>
            <span>Ingresa con tu cuenta para consultar tus pedidos y direcciones.</span>
          </div>
        </div>
      );
    }
    if (search.aviso === 'expirada') {
      return (
        <div className="flex items-center gap-2.5 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
          <Clock className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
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
        <div className="flex items-center gap-2.5 rounded-lg border border-teal-500/25 bg-teal-500/10 px-3 py-2 text-xs text-teal-800 dark:text-teal-300">
          <CheckCircle2 className="size-4 shrink-0 text-teal-600 dark:text-teal-400" />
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
        className="gap-0 rounded-xl border border-zinc-200/80 p-6 shadow-xs sm:p-7 dark:border-zinc-800/80"
      >
        <CardHeader className="space-y-1.5 p-0 pb-4">
          {guestItemCount > 0 && (
            <div className="mb-2">
              <Link
                to="/buyer/cart"
                className="inline-flex items-center gap-1.5 rounded-lg border border-teal-500/30 bg-teal-500/5 px-2.5 py-1 text-xs font-medium text-teal-600 transition-colors hover:border-teal-500/50 dark:text-teal-400"
              >
                <ShoppingBag className="size-3.5 text-teal-600 dark:text-teal-400" />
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
                <Mail className="text-foreground-muted pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2" />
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
                  className="border-border bg-surface text-foreground placeholder:text-foreground-muted h-10 rounded-lg border pl-10 text-sm transition-colors focus:border-teal-600 focus:ring-1 focus:ring-teal-500/20 focus:outline-none dark:focus:border-teal-400"
                />
              </div>
              {fieldErrors.email && (
                <p id="email-error" className="text-destructive text-[11px] font-medium">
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
                  className="text-destructive text-[11px] font-medium"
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
                className="text-foreground-muted cursor-pointer rounded-xs text-xs font-medium transition-colors hover:text-teal-600 hover:underline focus-visible:ring-2 focus-visible:ring-teal-500/30 focus-visible:outline-none dark:hover:text-teal-400"
              >
                ¿Olvidaste tu contraseña?
              </button>
            </div>

            <Button
              type="submit"
              disabled={loginMutation.isPending}
              size="lg"
              className="mt-1.5 h-10 w-full cursor-pointer rounded-lg bg-zinc-900 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-black focus-visible:ring-2 focus-visible:ring-zinc-950 focus-visible:ring-offset-2 active:scale-[0.99] dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:ring-zinc-100"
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

            <div className="text-foreground-muted flex flex-wrap items-center justify-center gap-1.5 pt-1 text-center text-[11px] [text-wrap:balance]">
              <span>Al continuar, aceptas nuestros</span>
              <Link
                to="/terms"
                className="text-foreground font-medium underline underline-offset-2 transition-colors hover:text-teal-600"
              >
                Términos de Servicio
              </Link>
              <span className="text-border" aria-hidden="true">
                ·
              </span>
              <Link
                to="/privacy"
                className="text-foreground font-medium underline underline-offset-2 transition-colors hover:text-teal-600"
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
