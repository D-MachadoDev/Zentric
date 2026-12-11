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
import { AlertCircle, ArrowLeft, ArrowRight, Mail, MailCheck, Store } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { z } from 'zod';
import { requestPasswordReset } from '../../core/api/authApi';

const ForgotPasswordSchema = z.object({
  email: z.string().trim().email('Ingresa un correo electrónico válido'),
});

export interface ForgotPasswordPageProps {
  /** Callback opcional para conectar con mutación de backend en TDD */
  onSubmitRequest?: (email: string) => Promise<void>;
}

/**
 * Pantalla de Solicitud de Recuperación de Contraseña.
 * Diseñada bajo la doctrina de los 5 Átomos Congelados (Card 420px, rounded-xl, Shopify Polaris / Retail).
 * Soporta parametrización de portal comprador y corporativo (?portal=seller).
 */
export function ForgotPasswordPage({ onSubmitRequest }: ForgotPasswordPageProps) {
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as { portal?: string };
  const isSellerPortal = search?.portal === 'seller';
  const loginPath = isSellerPortal ? '/acceso-corporativo' : '/login';

  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const validation = ForgotPasswordSchema.safeParse({ email });
    if (!validation.success) {
      setFieldError(validation.error.format().email?._errors[0] ?? 'Correo inválido');
      return;
    }

    setFieldError(null);
    setIsPending(true);

    try {
      if (onSubmitRequest) {
        await onSubmitRequest(validation.data.email);
      } else {
        await requestPasswordReset(validation.data.email);
      }
      setIsSubmitted(true);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No pudimos procesar la solicitud en este momento. Inténtalo más tarde.';
      setSubmitError(msg);
    } finally {
      setIsPending(false);
    }
  };

  const handleResetForm = () => {
    setIsSubmitted(false);
    setEmail('');
    setFieldError(null);
    setSubmitError(null);
  };

  return (
    <div
      data-role={isSellerPortal ? 'seller' : 'buyer'}
      className="mx-auto w-full max-w-[420px] py-2 sm:py-3"
    >
      <Card
        surface="secondary"
        className="gap-0 rounded-xl border border-zinc-200/80 p-6 shadow-xs sm:p-7 dark:border-zinc-800/80"
      >
        {!isSubmitted ? (
          <>
            <CardHeader className="space-y-1 p-0 pb-3">
              {isSellerPortal && (
                <div className="mb-1">
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-teal-500/30 bg-teal-500/5 px-2.5 py-1 text-xs font-medium text-teal-600 dark:text-teal-400">
                    <Store className="size-3.5 text-teal-600 dark:text-teal-400" />
                    <span>Acceso Corporativo</span>
                  </span>
                </div>
              )}
              <CardTitle className="p-0">
                <h1 className="font-heading text-foreground text-2xl leading-tight font-bold tracking-tight">
                  Recuperar contraseña
                </h1>
              </CardTitle>
              <CardDescription className="text-foreground-muted pt-0.5 text-xs leading-relaxed">
                Ingresa tu correo electrónico registrado y te enviaremos las instrucciones
                para restablecer tu acceso.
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
                      placeholder={
                        isSellerPortal ? 'vendedor@empresa.com' : 'comprador@ejemplo.com'
                      }
                      autoComplete="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (fieldError) setFieldError(null);
                      }}
                      disabled={isPending}
                      aria-invalid={Boolean(fieldError)}
                      aria-describedby={fieldError ? 'email-error' : undefined}
                      className="border-border bg-surface text-foreground placeholder:text-foreground-muted h-10 rounded-lg border pl-10 text-sm transition-colors focus:border-teal-600 focus:ring-1 focus:ring-teal-500/20 focus:outline-none dark:focus:border-teal-400"
                    />
                  </div>
                  {fieldError && (
                    <p
                      id="email-error"
                      className="text-destructive text-[11px] font-medium"
                    >
                      {fieldError}
                    </p>
                  )}
                </div>

                <Button
                  type="submit"
                  disabled={isPending}
                  size="lg"
                  className="mt-1.5 h-10 w-full cursor-pointer rounded-lg bg-zinc-900 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-black focus-visible:ring-2 focus-visible:ring-zinc-950 focus-visible:ring-offset-2 active:scale-[0.99] dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 dark:focus-visible:ring-zinc-100"
                >
                  {isPending ? (
                    <span className="flex items-center justify-center gap-2">
                      <Spinner size="sm" className="text-current" />
                      Enviando instrucciones…
                    </span>
                  ) : (
                    <span className="flex items-center justify-center gap-2">
                      Enviar instrucciones
                      <ArrowRight className="h-4 w-4" />
                    </span>
                  )}
                </Button>
              </form>

              <div className="relative my-2">
                <div className="absolute inset-0 flex items-center">
                  <div className="border-border w-full border-t" />
                </div>
              </div>

              <div className="text-foreground-muted text-center text-xs [text-wrap:balance]">
                <span>¿Recordaste tu contraseña? </span>
                <Link
                  to={loginPath}
                  className="text-foreground font-semibold transition-colors hover:underline"
                >
                  Inicia sesión aquí
                </Link>
              </div>
            </CardContent>
          </>
        ) : (
          /* Estado Enviado / Confirmación de Envío */
          <div className="space-y-4 py-2 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-teal-500/25 bg-teal-500/10 text-teal-600 dark:text-teal-400">
              <MailCheck className="h-6 w-6" aria-hidden="true" />
            </div>

            <div className="space-y-1.5">
              <h2 className="font-heading text-foreground text-xl font-bold tracking-tight">
                Revisa tu bandeja de entrada
              </h2>
              <p className="text-foreground-muted mx-auto max-w-xs text-xs leading-relaxed [text-wrap:balance]">
                Hemos enviado las instrucciones para restablecer tu contraseña a{' '}
                <strong className="text-foreground font-semibold">{email}</strong>.
              </p>
            </div>

            <div className="bg-surface border-border text-foreground-muted rounded-lg border p-3 text-left text-xs">
              <p className="leading-snug">
                Si no encuentras el correo en los próximos minutos, revisa tu carpeta de
                spam o correo no deseado.
              </p>
            </div>

            <div className="space-y-2 pt-1">
              <Button
                type="button"
                onClick={() => navigate({ to: loginPath })}
                size="lg"
                className="h-10 w-full cursor-pointer rounded-lg bg-zinc-900 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-black active:scale-[0.99] dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
              >
                <span className="flex items-center justify-center gap-2">
                  <ArrowLeft className="h-4 w-4" />
                  Volver a iniciar sesión
                </span>
              </Button>

              <button
                type="button"
                onClick={handleResetForm}
                className="text-foreground-muted cursor-pointer pt-1 text-xs font-medium transition-colors hover:text-teal-600 hover:underline dark:hover:text-teal-400"
              >
                ¿No recibiste el correo? Intentar con otra dirección
              </button>
            </div>
          </div>
        )}
      </Card>

      {!isSellerPortal && (
        <div className="text-foreground-muted mt-3 flex items-center justify-center gap-2 text-center text-xs">
          <Store className="text-foreground-muted size-3.5 shrink-0" />
          <span>¿Eres vendedor? </span>
          <Link
            to={'/recuperar-contrasena' as never}
            search={{ portal: 'seller' } as never}
            className="text-foreground font-medium transition-colors hover:underline"
          >
            Recuperar acceso corporativo →
          </Link>
        </div>
      )}
    </div>
  );
}
