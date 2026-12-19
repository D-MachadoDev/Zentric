import { Link, useNavigate } from '@tanstack/react-router';
import {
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
import { AlertCircle, ArrowRight, CreditCard, Mail, Store, User } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { z } from 'zod';
import { UserRole, useCreateUserMutation } from '../../core';

const RegisterBuyerSchema = z
  .object({
    identityDocument: z
      .string()
      .trim()
      .min(1, 'El documento de identidad es obligatorio'),
    fullName: z.string().trim().min(1, 'El nombre completo es obligatorio'),
    email: z.string().trim().email('Ingrese un correo electrónico válido'),
    password: z.string().min(6, 'La contraseña debe tener al menos 6 caracteres'),
    confirmPassword: z.string().min(1, 'Debe confirmar su contraseña'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Las contraseñas no coinciden',
    path: ['confirmPassword'],
  });

type RegisterBuyerFormData = z.infer<typeof RegisterBuyerSchema>;

/**
 * Pantalla de Registro de Comprador (Frontend SDD C4-4 sección 2 y Frontend-Role-Modules sección 2.1).
 * Alta pública que envía `role: "Buyer"` a POST /api/users.
 * Homologada bajo la doctrina de los 5 Átomos Congelados (Card max-w-[420px], rounded-xl, Shopify Polaris / Retail).
 */
export function RegisterBuyerPage() {
  const navigate = useNavigate();
  const createUserMutation = useCreateUserMutation();

  const [formData, setFormData] = useState<RegisterBuyerFormData>({
    identityDocument: '',
    fullName: '',
    email: '',
    password: '',
    confirmPassword: '',
  });

  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<keyof RegisterBuyerFormData | 'legal', string>>
  >({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [acceptTerms, setAcceptTerms] = useState(true);

  const handleChange = (field: keyof RegisterBuyerFormData, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!acceptTerms) {
      setFieldErrors((prev) => ({
        ...prev,
        legal: 'Debes aceptar los Términos y Condiciones para crear tu cuenta.',
      }));
      return;
    }

    const validation = RegisterBuyerSchema.safeParse(formData);
    if (!validation.success) {
      const formatted = validation.error.format();
      setFieldErrors({
        identityDocument: formatted.identityDocument?._errors[0],
        fullName: formatted.fullName?._errors[0],
        email: formatted.email?._errors[0],
        password: formatted.password?._errors[0],
        confirmPassword: formatted.confirmPassword?._errors[0],
      });
      return;
    }

    setFieldErrors({});

    try {
      await createUserMutation.mutateAsync({
        identityDocument: validation.data.identityDocument,
        fullName: validation.data.fullName,
        email: validation.data.email,
        password: validation.data.password,
        role: UserRole.Buyer,
      });

      // Redirigir a login con aviso de cuenta creada
      await navigate({
        to: '/login',
        search: { aviso: 'cuenta-creada' },
      });
    } catch (err: unknown) {
      const errorMsg =
        err instanceof Error
          ? err.message
          : 'Error al registrar la cuenta. Intente nuevamente.';
      setSubmitError(errorMsg);
    }
  };

  return (
    <div data-role="buyer" className="mx-auto w-full max-w-[420px] py-2 sm:py-3">
      <Card
        surface="secondary"
        className="border-border gap-0 rounded-xl border p-6 shadow-xs sm:p-8"
      >
        <CardHeader className="space-y-1 p-0 pb-3">
          <CardTitle className="p-0">
            <h1 className="font-heading text-foreground text-2xl leading-tight font-bold tracking-tight">
              Registro de Comprador
            </h1>
          </CardTitle>
          <CardDescription className="text-foreground-muted pt-0.5 text-xs leading-relaxed">
            Compre con garantía de inventario y trazabilidad física. Crea tu cuenta en
            segundos.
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
            className="space-y-3"
            noValidate
            aria-busy={createUserMutation.isPending}
          >
            {/* Documento de Identidad */}
            <div className="space-y-1.5">
              <Label
                htmlFor="identityDocument"
                className="text-foreground text-xs font-medium tracking-wide"
              >
                Documento de Identidad (DNI / Cédula)
              </Label>
              <div className="relative">
                <CreditCard className="text-foreground-muted pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2" />
                <Input
                  id="identityDocument"
                  name="identityDocument"
                  type="text"
                  placeholder="1029384756"
                  value={formData.identityDocument}
                  onChange={(e) => handleChange('identityDocument', e.target.value)}
                  disabled={createUserMutation.isPending}
                  aria-invalid={Boolean(fieldErrors.identityDocument)}
                  aria-describedby={
                    fieldErrors.identityDocument ? 'doc-error' : undefined
                  }
                  className="border-border bg-surface text-foreground placeholder:text-foreground-muted focus-visible:border-brand focus-visible:ring-brand/25 h-10 rounded-lg border pl-10 text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none"
                />
              </div>
              {fieldErrors.identityDocument && (
                <p
                  id="doc-error"
                  role="alert"
                  className="text-destructive text-xs font-medium"
                >
                  {fieldErrors.identityDocument}
                </p>
              )}
            </div>

            {/* Nombre y Apellidos */}
            <div className="space-y-1.5">
              <Label
                htmlFor="fullName"
                className="text-foreground text-xs font-medium tracking-wide"
              >
                Nombre y Apellidos
              </Label>
              <div className="relative">
                <User className="text-foreground-muted pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2" />
                <Input
                  id="fullName"
                  name="fullName"
                  type="text"
                  placeholder="María González"
                  autoComplete="name"
                  value={formData.fullName}
                  onChange={(e) => handleChange('fullName', e.target.value)}
                  disabled={createUserMutation.isPending}
                  aria-invalid={Boolean(fieldErrors.fullName)}
                  aria-describedby={fieldErrors.fullName ? 'name-error' : undefined}
                  className="border-border bg-surface text-foreground placeholder:text-foreground-muted focus-visible:border-brand focus-visible:ring-brand/25 h-10 rounded-lg border pl-10 text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none"
                />
              </div>
              {fieldErrors.fullName && (
                <p
                  id="name-error"
                  role="alert"
                  className="text-destructive text-xs font-medium"
                >
                  {fieldErrors.fullName}
                </p>
              )}
            </div>

            {/* Correo Electrónico */}
            <div className="space-y-1.5">
              <Label
                htmlFor="email"
                className="text-foreground text-xs font-medium tracking-wide"
              >
                Correo Electrónico
              </Label>
              <div className="relative">
                <Mail className="text-foreground-muted pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2" />
                <Input
                  id="email"
                  name="email"
                  type="email"
                  placeholder="comprador@ejemplo.com"
                  autoComplete="email"
                  value={formData.email}
                  onChange={(e) => handleChange('email', e.target.value)}
                  disabled={createUserMutation.isPending}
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

            {/* Contraseña y Confirmación en Grid */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                  autoComplete="new-password"
                  value={formData.password}
                  onChange={(e) => handleChange('password', e.target.value)}
                  disabled={createUserMutation.isPending}
                  hasError={Boolean(fieldErrors.password)}
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={fieldErrors.password ? 'pwd-error' : undefined}
                />
                {fieldErrors.password && (
                  <p
                    id="pwd-error"
                    role="alert"
                    className="text-destructive text-xs font-medium"
                  >
                    {fieldErrors.password}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="confirmPassword"
                  className="text-foreground text-xs font-medium tracking-wide"
                >
                  Confirmar
                </Label>
                <PasswordInput
                  id="confirmPassword"
                  name="confirmPassword"
                  placeholder="••••••••"
                  autoComplete="new-password"
                  value={formData.confirmPassword}
                  onChange={(e) => handleChange('confirmPassword', e.target.value)}
                  disabled={createUserMutation.isPending}
                  hasError={Boolean(fieldErrors.confirmPassword)}
                  aria-invalid={Boolean(fieldErrors.confirmPassword)}
                  aria-describedby={
                    fieldErrors.confirmPassword ? 'cpwd-error' : undefined
                  }
                />
                {fieldErrors.confirmPassword && (
                  <p
                    id="cpwd-error"
                    role="alert"
                    className="text-destructive text-xs font-medium"
                  >
                    {fieldErrors.confirmPassword}
                  </p>
                )}
              </div>
            </div>

            {/* Checkbox Accesible de Términos y Condiciones */}
            <div className="space-y-1 pt-1">
              <div className="flex items-start gap-2">
                <Checkbox
                  id="acceptTerms"
                  checked={acceptTerms}
                  onCheckedChange={(checked) => {
                    setAcceptTerms(checked === true);
                    if (fieldErrors.legal) {
                      setFieldErrors((prev) => ({ ...prev, legal: undefined }));
                    }
                  }}
                  className="mt-0.5 shrink-0"
                />
                <label
                  htmlFor="acceptTerms"
                  className="text-foreground-muted cursor-pointer text-xs leading-relaxed select-none"
                >
                  Acepto los{' '}
                  <Link
                    to="/terms"
                    className="text-foreground hover:text-brand font-medium underline underline-offset-2 transition-colors"
                  >
                    Términos y Condiciones
                  </Link>{' '}
                  y la{' '}
                  <Link
                    to="/privacy"
                    className="text-foreground hover:text-brand font-medium underline underline-offset-2 transition-colors"
                  >
                    Política de Privacidad
                  </Link>
                  .
                </label>
              </div>
              {fieldErrors.legal && (
                <p role="alert" className="text-destructive text-xs font-medium">
                  {fieldErrors.legal}
                </p>
              )}
            </div>

            {/* Botón CTA */}
            <Button
              type="submit"
              disabled={createUserMutation.isPending}
              size="lg"
              className="bg-brand text-primary-foreground hover:bg-brand-strong focus-visible:ring-brand mt-2 h-10 w-full cursor-pointer rounded-lg text-sm font-semibold shadow-xs transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 active:scale-[0.99]"
            >
              {createUserMutation.isPending ? (
                <span className="flex items-center justify-center gap-2">
                  <Spinner size="sm" className="text-current" />
                  Creando cuenta…
                </span>
              ) : (
                <span className="flex items-center justify-center gap-2">
                  Crear Cuenta de Comprador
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
            <span>¿Ya tienes cuenta? </span>
            <Link
              to="/login"
              className="text-foreground font-semibold transition-colors hover:underline"
            >
              Inicia sesión aquí
            </Link>
          </div>
        </CardContent>
      </Card>

      {/* Riel Corporativo de Vendedor */}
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
