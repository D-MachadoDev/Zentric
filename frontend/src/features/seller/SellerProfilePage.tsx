import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Input,
  Skeleton,
} from '@zentric/ui';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Store,
  Trash2,
} from 'lucide-react';
import { useContext, useEffect, useRef, useState } from 'react';
import { appServices } from '../../app/providers/appServices';
import { AuthContext } from '../../app/providers/authContext';
import type { SellerProfilePayload as SellerProfileData } from './sellerApi';
import { getSellerProfile, updateSellerProfile } from './sellerApi';

const STORAGE_KEY = 'zentric_seller_profile_override';

/**
 * Página de Gestión de Tienda y Marca para el Vendedor (/seller/perfil).
 * Formulario minimalista y sobrio: avatar circular con preview inmediata para logo/foto,
 * nombre comercial oficial de la tienda, badge de verificación institucional y botón Guardar Cambios.
 */
export function SellerProfilePage() {
  const auth = useContext(AuthContext);
  const session = auth?.session ?? appServices.session;
  const user = auth?.user ?? null;
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [storeName, setStoreName] = useState('');
  const [logoUrl, setLogoUrl] = useState<string>('');
  const [isVerified, setIsVerified] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    let isMounted = true;

    async function loadProfile() {
      setIsLoading(true);
      try {
        const token = session.getAccessToken();
        let remoteData: SellerProfileData | null = null;

        try {
          remoteData = await getSellerProfile(token);
        } catch {
          // Si la API aún no está disponible, caer a fallback local
        }

        const localSaved = localStorage.getItem(STORAGE_KEY);
        let localData: SellerProfileData | null = null;
        if (localSaved) {
          try {
            localData = JSON.parse(localSaved);
          } catch {
            // El respaldo local está dañado; se descarta sin romper la carga del perfil.
            localData = null;
          }
        }

        if (isMounted) {
          const effectiveName =
            remoteData?.storeName || localData?.storeName || user?.fullName || '';
          const effectiveLogo = remoteData?.logoUrl || localData?.logoUrl || '';
          const effectiveVerified =
            remoteData?.isVerified ?? localData?.isVerified ?? false;

          setStoreName(effectiveName);
          setLogoUrl(effectiveLogo);
          setIsVerified(effectiveVerified);
        }
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    void loadProfile();
    return () => {
      isMounted = false;
    };
  }, [session, user]);

  const handleLogoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      setFeedback({
        type: 'error',
        message: 'La imagen excede el límite recomendado de 2 MB.',
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      if (event.target?.result) {
        setLogoUrl(event.target.result as string);
        setFeedback(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeName.trim()) {
      setFeedback({
        type: 'error',
        message: 'El nombre comercial de la tienda es obligatorio.',
      });
      return;
    }

    setIsSaving(true);
    setFeedback(null);

    const payload: SellerProfileData = {
      storeName: storeName.trim(),
      logoUrl: logoUrl.trim() || null,
      isVerified,
    };

    try {
      await updateSellerProfile(session.getAccessToken(), payload);
      setFeedback({
        type: 'success',
        message: '¡Perfil de tienda y marca actualizado exitosamente!',
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Error al guardar los cambios de la tienda.';
      setFeedback({ type: 'error', message: msg });
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div
        className="mx-auto w-full max-w-2xl space-y-6 px-4 py-8 sm:px-6"
        role="status"
        aria-busy="true"
        aria-label="Cargando perfil de tienda..."
      >
        <Skeleton className="bg-surface h-8 w-60 rounded-lg" />
        <Skeleton className="bg-surface h-80 rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      {/* ── Encabezado Sobrio ────────────────────────────────────────────── */}
      <div className="border-border/70 flex flex-col justify-between gap-4 border-b pb-4 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="bg-brand/10 text-brand flex size-9 items-center justify-center rounded-xl">
              <Store className="size-5" />
            </div>
            <h1 className="text-foreground text-xl font-bold tracking-tight sm:text-2xl">
              Mi Tienda y Marca
            </h1>
          </div>
          <p className="text-foreground-muted text-xs sm:text-sm">
            Configura la identidad oficial y el nombre con el que tus compradores
            reconocen tu catálogo.
          </p>
        </div>

        {/* Badge de Verificación Institucional */}
        <div>
          {isVerified ? (
            <Badge
              variant="outline"
              className="border-success/30 text-success dark:text-success bg-success/10 flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold"
            >
              <ShieldCheck className="text-success size-3.5" />
              Tienda Verificada
            </Badge>
          ) : (
            <Badge
              variant="outline"
              className="border-warning/30 text-warning dark:text-warning bg-warning/10 flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold"
            >
              <Clock className="text-warning size-3.5" />
              Sin Verificar
            </Badge>
          )}
        </div>
      </div>

      {feedback && (
        <Alert
          variant={feedback.type === 'success' ? 'success' : 'destructive'}
          className="rounded-2xl"
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="text-success size-5" />
          ) : (
            <AlertCircle className="text-danger size-5" />
          )}
          <AlertTitle className="font-bold">
            {feedback.type === 'success' ? 'Cambios Guardados' : 'Atención'}
          </AlertTitle>
          <AlertDescription className="mt-0.5 text-xs">
            {feedback.message}
          </AlertDescription>
        </Alert>
      )}

      {/* ── Formulario Minimalista ───────────────────────────────────────── */}
      <form
        onSubmit={handleSaveProfile}
        className="border-border/80 bg-surface space-y-6 rounded-2xl border p-6 shadow-xs sm:p-8"
      >
        {/* Avatar Circular con Selector y Preview Inmediata */}
        <div className="flex flex-col items-center justify-center space-y-3">
          <div className="relative">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="border-border/80 hover:border-brand bg-surface-muted/30 focus-visible:ring-brand group relative size-28 cursor-pointer overflow-hidden rounded-full border-2 shadow-xs transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none sm:size-32"
              title="Haz clic para cambiar el logotipo o foto de la tienda"
              aria-label="Cambiar foto o logotipo de la tienda"
            >
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={storeName || 'Logotipo de la tienda'}
                  className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                />
              ) : (
                <div className="bg-brand/5 text-brand flex h-full w-full flex-col items-center justify-center">
                  <Store className="size-10" />
                </div>
              )}
              {/* Overlay hover sutil */}
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/40 text-xs font-semibold text-white opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                <Camera className="mb-1 size-5" />
                <span>Cambiar</span>
              </div>
            </button>

            {/* Botón flotante para subir foto */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="bg-brand text-primary-foreground hover:bg-brand-strong focus-visible:ring-brand absolute right-0 bottom-0 cursor-pointer rounded-full p-2 shadow-md transition-colors focus-visible:ring-2 focus-visible:outline-none"
              title="Subir logo o imagen"
              aria-label="Subir logo o imagen"
            >
              <Camera className="size-4" />
            </button>
          </div>

          <input
            type="file"
            ref={fileInputRef}
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            data-testid="store-logo-file-input"
            onChange={handleLogoFileChange}
          />

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              pill
              onClick={() => fileInputRef.current?.click()}
              className="cursor-pointer rounded-full text-xs font-semibold"
            >
              Subir Imagen
            </Button>
            {logoUrl && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                pill
                onClick={() => setLogoUrl('')}
                className="text-foreground-muted hover:text-danger cursor-pointer rounded-full text-xs"
                title="Eliminar logotipo"
                aria-label="Eliminar logotipo"
              >
                <Trash2 className="mr-1 size-3.5" />
                Quitar
              </Button>
            )}
          </div>
          <span className="text-foreground-muted text-center text-xs">
            PNG o WEBP recomendado (formato cuadrado). Máximo 2 MB.
          </span>
        </div>

        {/* Input de Nombre Comercial Oficial */}
        <div className="space-y-1.5 pt-2">
          <label
            htmlFor="store-name"
            className="text-foreground block text-xs font-semibold"
          >
            Nombre Comercial Oficial de la Tienda <span className="text-danger">*</span>
          </label>
          <Input
            id="store-name"
            value={storeName}
            onChange={(e) => setStoreName(e.target.value)}
            placeholder="Ej. Mi Tienda"
            maxLength={150}
            required
            className="bg-surface border-border rounded-xl text-sm font-medium"
          />
          <div className="text-foreground-muted flex justify-between text-xs">
            <span>Nombre visible en todas las publicaciones y fichas de producto.</span>
            <span>{storeName.length} / 150</span>
          </div>
        </div>

        {/* Botón de Guardado */}
        <div className="border-border/60 flex items-center justify-end border-t pt-4">
          <Button
            type="submit"
            disabled={isSaving || !storeName.trim()}
            pill
            className="bg-brand hover:bg-brand-strong text-primary-foreground w-full cursor-pointer rounded-full px-6 py-2.5 text-xs font-bold shadow-xs disabled:opacity-40 sm:w-auto sm:text-sm"
          >
            {isSaving ? 'Guardando cambios...' : 'Guardar Cambios de Tienda'}
          </Button>
        </div>
      </form>
    </div>
  );
}
