import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Spinner,
} from '@zentric/ui';
import { AlertCircle, ArrowRight, Eye, EyeOff, KeyRound, Lock } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { z } from 'zod';
import { resetPassword } from '../../core/api/authApi';

const ResetPasswordSchema = z
  .object({
    password: z.string().min(6, 'La contraseña debe tener al menos 6 caracteres'),
    confirmPassword: z.string().min(1, 'Debes confirmar tu nueva contraseña'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Las contraseñas no coinciden',
    path: ['confirmPassword'],
  });

type ResetPasswordFormData = z.infer<typeof ResetPasswordSchema>;

export interface ResetPasswordPageProps {
  /** Callback opcional para conectar con mutación de backend en TDD */
  onSubmitReset?: (data: { token?: string; password: string }) => Promise<void>;
}

/**
 * Pantalla de Restablecimiento de Contraseña con Token.
 * Diseñada bajo la doctrina de los 5 Átomos Congelados (Card 420px, rounded-xl, Shopify Polaris / Retail).
 * Redirige a /login con aviso contextual '?aviso=clave-actualizada' al completarse.
 */
export function ResetPasswordPage({ onSubmitReset }: ResetPasswordPageProps) {
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as { token?: string; email?: string };

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<keyof ResetPasswordFormData, string>>
  >({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const validation = ResetPasswordSchema.safeParse({ password, confirmPassword });
    if (!validation.success) {
      const formatted = validation.error.format();
      setFieldErrors({
        password: formatted.password?._errors[0],
        confirmPassword: formatted.confirmPassword?._errors[0],
      });
      return;
    }

    setFieldErrors({});
    setIsPending(true);

    try {
      if (onSubmitReset) {
        await onSubmitReset({
          token: search.token,
          password: validation.data.password,
        });
      } else {
        await resetPassword({
          token: search.token,
          password: validation.data.password,
        });
      }

      // Redirigir a login con aviso de contraseña actualizada
      await navigate({
        to: '/login',
        search: { aviso: 'clave-actualizada' } as never,
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'El enlace de recuperación es inválido o ha expirado. Solicita uno nuevo.';
      setSubmitError(msg);
    } finally {
      setIsPending(false);
    }
  };

  return (
    <div data-role="auth-reset" className="mx-auto w-full max-w-[420px] py-2 sm:py-3">
      <Card
        surface="secondary"
        className="gap-0 rounded-xl border border-zinc-200/80 p-6 shadow-xs sm:p-7 dark:border-zinc-800/80"
      >
        <CardHeader className="space-y-1 p-0 pb-3">
          <div className="mb-1">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-teal-500/30 bg-teal-500/5 px-2.5 py-1 text-xs font-medium text-teal-600 dark:text-teal-400">
              <KeyRound className="size-3.5 text-teal-600 dark:text-teal-400" />
              <span>Seguridad de la Cuenta</span>
            </span>
          </div>

          <CardTitle className="p-0">
            <h1 className="font-heading text-foreground text-2xl leading-tight font-bold tracking-tight">
              Nueva contraseña
            </h1>
          </CardTitle>
          <CardDescription className="text-foreground-muted pt-0.5 text-xs leading-relaxed">
            {search.email
              ? `Establece una nueva clave de acceso para ${search.email}.`
              : 'Elige una contraseña segura que no hayas utilizado previamente.'}
          </CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col gap-3.5 p-0">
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
            aria-busy={isPending}
          >
            {/* Nueva Contraseña */}
            <div className="space-y-1.5">
              <Label
                htmlFor="password"
                className="text-foreground text-xs font-medium tracking-wide"
              >
                Nueva contraseña
              </Label>
              <div className="relative">
                <Lock className="text-foreground-muted pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2" />
                <Input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="••••••••"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (fieldErrors.password) {
                      setFieldErrors((prev) => ({ ...prev, password: undefined }));
                    }
                  }}
                  disabled={isPending}
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={fieldErrors.password ? 'password-error' : undefined}
                  className="border-border bg-surface text-foreground placeholder:text-foreground-muted h-10 rounded-lg border pr-11 pl-10 text-sm transition-colors focus:border-teal-600 focus:ring-1 focus:ring-teal-500/20 focus:outline-none dark:focus:border-teal-400"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  disabled={isPending}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  aria-pressed={showPassword}
                  className="text-foreground-muted hover:text-foreground focus-visible:ring-foreground absolute top-1/2 right-2.5 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md transition-colors focus-visible:ring-1 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              {fieldErrors.password && (
                <p
                  id="password-error"
                  className="text-destructive text-[11px] font-medium"
                >
                  {fieldErrors.password}
                </p>
              )}
            </div>

            {/* Confirmar Nueva Contraseña */}
            <div className="space-y-1.5">
              <Label
                htmlFor="confirmPassword"
                className="text-foreground text-xs font-medium tracking-wide"
              >
                Confirmar nueva contraseña
              </Label>
              <div className="relative">
                <Lock className="text-foreground-muted pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2" />
                <Input
                  id="confirmPassword"
                  name="confirmPassword"
                  type={showConfirmPassword ? 'text' : 'password'}
                  placeholder="••••••••"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (fieldErrors.confirmPassword) {
                      setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                    }
                  }}
                  disabled={isPending}
                  aria-invalid={Boolean(fieldErrors.confirmPassword)}
                  aria-describedby={
                    fieldErrors.confirmPassword ? 'confirm-error' : undefined
                  }
                  className="border-border bg-surface text-foreground placeholder:text-foreground-muted h-10 rounded-lg border pr-11 pl-10 text-sm transition-colors focus:border-teal-600 focus:ring-1 focus:ring-teal-500/20 focus:outline-none dark:focus:border-teal-400"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((v) => !v)}
                  disabled={isPending}
                  aria-label={
                    showConfirmPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'
                  }
                  aria-pressed={showConfirmPassword}
                  className="text-foreground-muted hover:text-foreground focus-visible:ring-foreground absolute top-1/2 right-2.5 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md transition-colors focus-visible:ring-1 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              {fieldErrors.confirmPassword && (
                <p
                  id="confirm-error"
                  className="text-destructive text-[11px] font-medium"
                >
                  {fieldErrors.confirmPassword}
                </p>
              )}
            </div>

            {/* Botón CTA */}
            <Button
              type="submit"
              disabled={isPending}
              size="lg"
              className="mt-2 h-10 w-full cursor-pointer rounded-lg bg-zinc-900 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-black focus-visible:ring-2 focus-visible:ring-zinc-950 focus-visible:ring-offset-2 active:scale-[0.99] dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:ring-zinc-100"
            >
              {isPending ? (
                <span className="flex items-center justify-center gap-2">
                  <Spinner size="sm" className="text-current" />
                  Guardando contraseña…
                </span>
              ) : (
                <span className="flex items-center justify-center gap-2">
                  Guardar nueva contraseña
                  <ArrowRight className="h-4 w-4" />
                </span>
              )}
            </Button>
          </form>

          {/* Separador */}
          <div className="relative my-2">
            <div className="absolute inset-0 flex items-center">
              <div className="border-border w-full border-t" />
            </div>
          </div>

          {/* Footer Simétrico con text-wrap: balance */}
          <div className="text-foreground-muted text-center text-xs [text-wrap:balance]">
            <span>¿Recordaste tu contraseña? </span>
            <Link
              to="/login"
              className="text-foreground font-semibold transition-colors hover:underline"
            >
              Inicia sesión aquí
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
