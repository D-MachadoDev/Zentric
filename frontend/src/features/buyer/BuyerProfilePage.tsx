import { Link } from '@tanstack/react-router';
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Skeleton,
} from '@zentric/ui';
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  FileText,
  Heart,
  Lock,
  Mail,
  MapPin,
  Package,
  Phone,
  Save,
  ShieldCheck,
  Trash2,
  User,
} from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { useAuth } from '../../app/providers/authContext';
import {
  getDefaultSession,
  useClearFavoritesMutation,
  useFavoritesQuery,
  useOrdersQuery,
  useRemoveFavoriteMutation,
  useUpdateUserProfile,
  useUserProfile,
} from '../../core';
import {
  clearWishlist,
  getWishlistItems,
  removeFavorite,
  subscribeWishlist,
  type WishlistItem,
} from './wishlistStorage';

type ProfileTab = 'personal' | 'addresses' | 'payments' | 'favorites';

/** Ítem unificado para la pestaña de favoritos (invitado o autenticado). */
interface FavoriteDisplayItem {
  productId: string;
  name: string;
  price: number;
  currency?: string;
  imageUrl?: string;
  category?: string;
}

/**
 * Pantalla de Perfil del Comprador (BuyerProfilePage).
 *
 * Implementa la especificación completa del marketplace Polaris con navegación
 * por pestañas limpias:
 * 1. Datos Personales y de Contacto
 * 2. Direcciones de Entrega y Despacho Particionado
 * 3. Métodos de Pago y Custodia Segura
 * 4. Mis Favoritos guardados con persistencia local
 *
 * Persiste los datos de usuario en PostgreSQL vía GET/PUT /api/users/profile (Slice 3).
 */
export function BuyerProfilePage() {
  const { user } = useAuth();
  const { data: orders = [] } = useOrdersQuery();
  const { data: profile, isLoading: isLoadingProfile } = useUserProfile();
  const updateProfileMutation = useUpdateUserProfile();

  const hasActiveSession = Boolean(getDefaultSession()?.getAccessToken());
  const { data: backendFavorites } = useFavoritesQuery(undefined, {
    enabled: hasActiveSession,
  });
  const removeFavoriteMutation = useRemoveFavoriteMutation();
  const clearFavoritesMutation = useClearFavoritesMutation();

  const [activeTab, setActiveTab] = useState<ProfileTab>('personal');
  const [wishlistItems, setWishlistItems] = useState<WishlistItem[]>(() =>
    getWishlistItems(),
  );

  useEffect(() => {
    return subscribeWishlist(() => {
      setWishlistItems(getWishlistItems());
    });
  }, []);

  const favoriteItems: FavoriteDisplayItem[] = hasActiveSession
    ? (backendFavorites ?? []).map((item) => ({
        productId: item.productId,
        name: item.productName,
        price: item.price,
        currency: item.currency,
        imageUrl: item.imageUrl ?? undefined,
      }))
    : wishlistItems.map((item) => ({
        productId: item.productId,
        name: item.name,
        price: item.price,
        currency: item.currency,
        imageUrl: item.imageUrl,
        category: item.category,
      }));

  const handleRemoveFavorite = (productId: string) => {
    if (hasActiveSession) {
      void removeFavoriteMutation.mutateAsync(productId);
    } else {
      removeFavorite(productId);
    }
  };

  const handleClearFavorites = () => {
    if (hasActiveSession) {
      void clearFavoritesMutation.mutateAsync(
        favoriteItems.map((item) => item.productId),
      );
    } else {
      clearWishlist();
    }
  };

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState('');
  const [documentId, setDocumentId] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [department, setDepartment] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [notifyEmail, setNotifyEmail] = useState(true);
  const [notifySms, setNotifySms] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const email = profile?.email || user?.email || '';

  // Sincroniza estado durante el render al cambiar de perfil para evitar renders en cascada.
  const profileSeed = profile ? `p:${profile.id}` : user ? `u:${user.userId}` : null;
  const [seenProfileSeed, setSeenProfileSeed] = useState<string | null>(null);

  if (seenProfileSeed !== profileSeed) {
    setSeenProfileSeed(profileSeed);

    if (profile) {
      setFullName(profile.fullName || user?.fullName || '');
      setPhone(profile.phone || '');
      setDocumentId(profile.documentNumber || '');
      if (profile.address) {
        setAddress(profile.address.street || '');
        setCity(profile.address.city || '');
        setDepartment(profile.address.state || '');
        setPostalCode(profile.address.zipCode || '');
      }
    } else if (user) {
      setFullName(user.fullName || '');
    }
  }

  const completedOrders = orders.filter((o) => o.status === 'Delivered').length;
  const inProgressOrders = orders.filter(
    (o) => o.status !== 'Delivered' && o.status !== 'Cancelled',
  ).length;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    try {
      await updateProfileMutation.mutateAsync({
        fullName,
        phone,
        documentNumber: documentId,
        address: {
          street: address,
          city,
          state: department,
          zipCode: postalCode,
          country: 'Colombia',
        },
      });
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 4000);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Error al guardar el perfil en el servidor.';
      setSaveError(msg);
    }
  };

  if (isLoadingProfile) {
    return (
      <div className="w-full max-w-full space-y-8" role="status" aria-busy="true">
        <Skeleton className="bg-surface-muted h-8 w-48" />
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <Skeleton className="bg-surface-muted h-96 rounded-xl lg:col-span-8" />
          <Skeleton className="bg-surface-muted h-96 rounded-xl lg:col-span-4" />
        </div>
        <span className="sr-only">Cargando perfil…</span>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 py-6">
      {/* ── Encabezado de Perfil ── */}
      <div className="border-border flex flex-col gap-4 border-b pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h1 className="text-foreground text-2xl font-bold tracking-tight sm:text-3xl">
              Mi Perfil de Comprador
            </h1>
            <Badge
              variant="outline"
              className="border-brand/40 text-brand bg-brand/5 text-xs"
            >
              <ShieldCheck className="mr-1 h-3 w-3" />
              Verificado
            </Badge>
          </div>
          <p className="text-foreground-muted text-sm">
            Administra tus datos personales, direcciones de despacho, métodos de pago y
            lista de favoritos.
          </p>
        </div>

        {/* Resumen Rápido de Compras */}
        <div className="flex items-center gap-3">
          <div className="border-border bg-surface rounded-xl border px-4 py-2 text-center shadow-xs">
            <span className="text-foreground block text-xl font-bold tabular-nums">
              {orders.length}
            </span>
            <span className="text-foreground-muted text-xs">Total Pedidos</span>
          </div>
          <div className="border-border bg-surface rounded-xl border px-4 py-2 text-center shadow-xs">
            <span className="text-brand block text-xl font-bold tabular-nums">
              {inProgressOrders}
            </span>
            <span className="text-foreground-muted text-xs">En Curso</span>
          </div>
          <div className="border-border bg-surface rounded-xl border px-4 py-2 text-center shadow-xs">
            <span className="text-success block text-xl font-bold tabular-nums">
              {completedOrders}
            </span>
            <span className="text-foreground-muted text-xs">Entregados</span>
          </div>
        </div>
      </div>

      {/* ── Pestañas de Navegación del Perfil (Tabs) ── */}
      <div
        role="tablist"
        aria-label="Secciones del perfil del comprador"
        className="border-border flex scrollbar-none items-center gap-1 overflow-x-auto border-b pb-px"
      >
        <button
          type="button"
          role="tab"
          id="tab-personal"
          aria-selected={activeTab === 'personal'}
          aria-controls="panel-personal"
          onClick={() => setActiveTab('personal')}
          className={`flex cursor-pointer items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-medium whitespace-nowrap transition-all sm:text-sm ${
            activeTab === 'personal'
              ? 'border-brand text-foreground font-semibold'
              : 'text-foreground-muted hover:text-foreground hover:border-border border-transparent'
          }`}
        >
          <User className="h-4 w-4" />
          <span>Datos Personales</span>
        </button>

        <button
          type="button"
          role="tab"
          id="tab-addresses"
          aria-selected={activeTab === 'addresses'}
          aria-controls="panel-addresses"
          onClick={() => setActiveTab('addresses')}
          className={`flex cursor-pointer items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-medium whitespace-nowrap transition-all sm:text-sm ${
            activeTab === 'addresses'
              ? 'border-brand text-foreground font-semibold'
              : 'text-foreground-muted hover:text-foreground hover:border-border border-transparent'
          }`}
        >
          <MapPin className="h-4 w-4" />
          <span>Direcciones de Entrega</span>
        </button>

        <button
          type="button"
          role="tab"
          id="tab-payments"
          aria-selected={activeTab === 'payments'}
          aria-controls="panel-payments"
          onClick={() => setActiveTab('payments')}
          className={`flex cursor-pointer items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-medium whitespace-nowrap transition-all sm:text-sm ${
            activeTab === 'payments'
              ? 'border-brand text-foreground font-semibold'
              : 'text-foreground-muted hover:text-foreground hover:border-border border-transparent'
          }`}
        >
          <CreditCard className="h-4 w-4" />
          <span>Métodos de Pago</span>
        </button>

        <button
          type="button"
          role="tab"
          id="tab-favorites"
          aria-selected={activeTab === 'favorites'}
          aria-controls="panel-favorites"
          onClick={() => setActiveTab('favorites')}
          className={`flex cursor-pointer items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-medium whitespace-nowrap transition-all sm:text-sm ${
            activeTab === 'favorites'
              ? 'border-brand text-foreground font-semibold'
              : 'text-foreground-muted hover:text-foreground hover:border-border border-transparent'
          }`}
        >
          <Heart
            className={`h-4 w-4 ${favoriteItems.length > 0 ? 'fill-rose-500 text-rose-500' : ''}`}
          />
          <span>Mis Favoritos</span>
          {favoriteItems.length > 0 && (
            <span className="rounded-full border border-rose-500/20 bg-rose-500/10 px-2 py-0.5 text-xs font-bold text-rose-600 tabular-nums dark:text-rose-400">
              {favoriteItems.length}
            </span>
          )}
        </button>
      </div>

      {savedSuccess && (
        <Alert className="border-success/30 bg-success/10 text-success">
          <CheckCircle2 className="h-4 w-4" />
          <AlertDescription className="font-medium">
            Tus datos de perfil y preferencias de despacho fueron actualizados
            correctamente.
          </AlertDescription>
        </Alert>
      )}

      {saveError && (
        <Alert
          variant="destructive"
          className="border-danger/30 bg-danger/10 text-danger"
        >
          <AlertDescription className="font-medium">{saveError}</AlertDescription>
        </Alert>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* ── TAB 1: DATOS PERSONALES ── */}
        <div
          id="panel-personal"
          role="tabpanel"
          aria-labelledby="tab-personal"
          className={activeTab === 'personal' ? 'block space-y-6' : 'hidden'}
        >
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-2">
              <Card>
                <CardHeader className="pb-4">
                  <CardTitle className="flex items-center gap-2 text-base font-semibold">
                    <User className="text-brand h-4 w-4" />
                    Información Personal y Contacto
                  </CardTitle>
                  <CardDescription>
                    Datos utilizados para la emisión de facturas y contacto logístico.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="fullName"
                        className="text-foreground text-xs font-medium"
                      >
                        Nombre Completo
                      </label>
                      <div className="relative">
                        <Input
                          id="fullName"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          required
                          className="pl-9"
                        />
                        <User className="text-foreground-muted absolute top-2.5 left-3 h-4 w-4" />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="email"
                        className="text-foreground text-xs font-medium"
                      >
                        Correo Electrónico
                      </label>
                      <div className="relative">
                        <Input
                          id="email"
                          value={email}
                          disabled
                          className="pl-9 opacity-80"
                        />
                        <Mail className="text-foreground-muted absolute top-2.5 left-3 h-4 w-4" />
                      </div>
                      <span className="text-foreground-muted text-xs">
                        Vinculado a tu cuenta de acceso Zentric.
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="phone"
                        className="text-foreground text-xs font-medium"
                      >
                        Teléfono Móvil
                      </label>
                      <div className="relative">
                        <Input
                          id="phone"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+57 300 000 0000"
                          required
                          className="pl-9"
                        />
                        <Phone className="text-foreground-muted absolute top-2.5 left-3 h-4 w-4" />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="doc"
                        className="text-foreground text-xs font-medium"
                      >
                        Documento de Identidad (NIT / C.C.)
                      </label>
                      <div className="relative">
                        <Input
                          id="doc"
                          value={documentId}
                          onChange={(e) => setDocumentId(e.target.value)}
                          placeholder="Ej: 1098765432"
                          className="pl-9 text-sm"
                        />
                        <FileText className="text-foreground-muted absolute top-2.5 left-3 h-4 w-4" />
                      </div>
                      <span className="text-foreground-muted text-xs">
                        Utilizado para la emisión de facturación electrónica.
                      </span>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Preferencias de Notificación */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-base font-semibold">
                    <Bell className="text-brand h-4 w-4" />
                    Alertas y Notificaciones
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="flex items-start gap-2.5">
                    <input
                      id="notify-email"
                      type="checkbox"
                      checked={notifyEmail}
                      onChange={(e) => setNotifyEmail(e.target.checked)}
                      className="border-border text-brand focus:ring-brand mt-0.5 cursor-pointer rounded"
                    />
                    <label htmlFor="notify-email" className="cursor-pointer space-y-0.5">
                      <span className="text-foreground block font-semibold">
                        Actualizaciones por Correo
                      </span>
                      <span className="text-foreground-muted block text-xs leading-relaxed">
                        Recibe guías de rastreo y facturas maestras cuando tu pedido sea
                        despachado.
                      </span>
                    </label>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <input
                      id="notify-sms"
                      type="checkbox"
                      checked={notifySms}
                      onChange={(e) => setNotifySms(e.target.checked)}
                      className="border-border text-brand focus:ring-brand mt-0.5 cursor-pointer rounded"
                    />
                    <label htmlFor="notify-sms" className="cursor-pointer space-y-0.5">
                      <span className="text-foreground block font-semibold">
                        Alertas de Reserva de 15 Min
                      </span>
                      <span className="text-foreground-muted block text-xs leading-relaxed">
                        Avisos de urgencia antes de que expire la reserva atómica en el
                        carrito.
                      </span>
                    </label>
                  </div>
                </CardContent>
              </Card>
            </div>

            <div className="space-y-6">
              {/* Garantías Zentric Marketplace */}
              <div className="border-border bg-surface space-y-4 rounded-2xl border p-5">
                <h3 className="text-foreground flex items-center gap-2 text-sm font-semibold">
                  <ShieldCheck className="text-brand h-4 w-4" />
                  Garantías Zentric
                </h3>
                <ul className="text-foreground-muted space-y-3 text-xs">
                  <li className="flex items-start gap-2">
                    <Clock className="text-brand mt-0.5 h-4 w-4 shrink-0" />
                    <span>Reserva atómica garantizada de 15 minutos en checkout.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Package className="text-brand mt-0.5 h-4 w-4 shrink-0" />
                    <span>Despacho desde bodegas físicas certificadas.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="text-brand mt-0.5 h-4 w-4 shrink-0" />
                    <span>Inspección técnica rigurosa en devoluciones.</span>
                  </li>
                </ul>
              </div>

              {activeTab === 'personal' && (
                <Button
                  type="submit"
                  disabled={updateProfileMutation.isPending}
                  className="w-full gap-2 font-medium"
                >
                  <Save className="h-4 w-4" />
                  {updateProfileMutation.isPending
                    ? 'Guardando...'
                    : 'Guardar Cambios de Perfil'}
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* ── TAB 2: DIRECCIONES DE ENTREGA ── */}
        <div
          id="panel-addresses"
          role="tabpanel"
          aria-labelledby="tab-addresses"
          className={activeTab === 'addresses' ? 'block space-y-6' : 'hidden'}
        >
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-2">
              <Card>
                <CardHeader className="pb-4">
                  <CardTitle className="flex items-center gap-2 text-base font-semibold">
                    <MapPin className="text-brand h-4 w-4" />
                    Dirección Principal de Entrega
                  </CardTitle>
                  <CardDescription>
                    Destino predeterminado para el despacho particionado desde nuestras
                    bodegas.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="address"
                      className="text-foreground text-xs font-medium"
                    >
                      Dirección Residencial o Corporativa
                    </label>
                    <Input
                      id="address"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Ej: Carrera 7 # 156-68, Apto 904"
                      required
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="city"
                        className="text-foreground text-xs font-medium"
                      >
                        Ciudad
                      </label>
                      <Input
                        id="city"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="Ej: Bogotá D.C."
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label
                        htmlFor="department"
                        className="text-foreground text-xs font-medium"
                      >
                        Departamento / Estado
                      </label>
                      <Input
                        id="department"
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                        placeholder="Ej: Cundinamarca"
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label
                        htmlFor="postal"
                        className="text-foreground text-xs font-medium"
                      >
                        Código Postal
                      </label>
                      <Input
                        id="postal"
                        value={postalCode}
                        onChange={(e) => setPostalCode(e.target.value)}
                        placeholder="Ej: 110131"
                        className="text-sm"
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Información sobre el Despacho */}
              <div className="space-y-2 rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-5 dark:bg-emerald-500/10">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800 sm:text-sm dark:text-emerald-300">
                  <Package className="h-4 w-4" />
                  <span>Envíos 100% Gratuitos y Despacho en 24h</span>
                </div>
                <p className="text-foreground-muted text-xs leading-relaxed">
                  Todas las entregas hacia tu dirección registrada cuentan con cobertura
                  de seguro integral y trazabilidad satelital en tiempo real emitida por
                  el operador logístico asignado.
                </p>
              </div>
            </div>

            <div className="space-y-6">
              <div className="border-border bg-surface space-y-3 rounded-2xl border p-5">
                <h4 className="text-foreground text-xs font-bold tracking-wider uppercase">
                  Despacho Particionado
                </h4>
                <p className="text-foreground-muted text-xs leading-relaxed">
                  Si tu orden incluye referencias alojadas en distintas bodegas físicas de
                  la red, el sistema coordinará envíos independientes sin costo adicional
                  para ti.
                </p>
              </div>

              {activeTab === 'addresses' && (
                <Button
                  type="submit"
                  disabled={updateProfileMutation.isPending}
                  className="w-full gap-2 font-medium"
                >
                  <Save className="h-4 w-4" />
                  {updateProfileMutation.isPending
                    ? 'Guardando...'
                    : 'Guardar Cambios de Perfil'}
                </Button>
              )}
            </div>
          </div>
        </div>
      </form>

      {/* ── TAB 3: MÉTODOS DE PAGO ── */}
      <div
        id="panel-payments"
        role="tabpanel"
        aria-labelledby="tab-payments"
        className={activeTab === 'payments' ? 'block space-y-6' : 'hidden'}
      >
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            {/* Opción 1: Escrow Zentric */}
            <div className="border-border/80 bg-surface space-y-3 rounded-2xl border p-5 shadow-xs">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="bg-brand/10 text-brand flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-foreground flex items-center gap-2 text-sm font-semibold">
                      Custodia y Depósito en Garantía (Escrow)
                      <Badge className="border-0 bg-emerald-500/15 px-2 py-0 text-xs text-emerald-700 dark:text-emerald-300">
                        Activo por Defecto
                      </Badge>
                    </h3>
                    <p className="text-foreground-muted text-xs">
                      Tus fondos se mantienen en custodia segura y solo se transfieren al
                      vendedor tras la entrega conforme.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Opción 2: PSE */}
            <div className="border-border/80 bg-surface space-y-3 rounded-2xl border p-5 shadow-xs">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400">
                    <CreditCard className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-foreground text-sm font-semibold">
                      PSE (Pagos Seguros en Línea)
                    </h3>
                    <p className="text-foreground-muted text-xs">
                      Débito bancario en tiempo real habilitado para todas las entidades
                      financieras colombianas.
                    </p>
                  </div>
                </div>
                <Badge
                  variant="outline"
                  className="border-border text-foreground-muted text-xs"
                >
                  Disponible en Checkout
                </Badge>
              </div>
            </div>

            {/* Opción 3: Tarjetas de Crédito / Débito */}
            <div className="border-border/80 bg-surface space-y-3 rounded-2xl border p-5 shadow-xs">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400">
                    <CreditCard className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-foreground text-sm font-semibold">
                      Tarjetas de Crédito y Débito
                    </h3>
                    <p className="text-foreground-muted text-xs">
                      Visa, Mastercard, American Express y Diners con tokenización
                      bancaria segura.
                    </p>
                  </div>
                </div>
                <Badge
                  variant="outline"
                  className="border-border text-foreground-muted text-xs"
                >
                  Tokenizado PCI-DSS
                </Badge>
              </div>
            </div>
          </div>

          {/* Información de Seguridad de Pagos */}
          <div className="space-y-4">
            <div className="border-border bg-surface space-y-3 rounded-2xl border p-5">
              <div className="text-foreground flex items-center gap-2 text-xs font-semibold sm:text-sm">
                <Lock className="text-brand h-4 w-4" />
                <span>Seguridad de Grado Institucional</span>
              </div>
              <p className="text-foreground-muted text-xs leading-relaxed">
                Zentric nunca almacena números completos de tarjetas ni códigos de
                seguridad CVV. Toda la comunicación transaccional está protegida mediante
                TLS 1.3 de extremo a extremo.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* ── TAB 4: MIS FAVORITOS (WISHLIST) ── */}
      <div
        id="panel-favorites"
        role="tabpanel"
        aria-labelledby="tab-favorites"
        className={activeTab === 'favorites' ? 'block space-y-6' : 'hidden'}
      >
        <div className="border-border/70 flex items-center justify-between border-b pb-3">
          <div>
            <h2 className="text-foreground flex items-center gap-2 text-base font-semibold">
              <Heart className="h-4 w-4 fill-rose-500 text-rose-500" />
              Tus Productos Guardados ({favoriteItems.length})
            </h2>
            <p className="text-foreground-muted text-xs">
              Referencias que has marcado como favoritas para compra futura o seguimiento.
            </p>
          </div>
          {favoriteItems.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleClearFavorites}
              className="text-danger hover:text-danger hover:bg-danger/10 border-danger/30 text-xs"
            >
              <Trash2 className="mr-1.5 h-3.5 w-3.5" />
              Vaciar favoritos
            </Button>
          )}
        </div>

        {favoriteItems.length === 0 ? (
          <div className="mx-auto max-w-md space-y-3 py-16 text-center">
            <div className="bg-surface-muted text-foreground-muted mx-auto flex h-14 w-14 items-center justify-center rounded-full">
              <Heart className="text-foreground-subtle h-7 w-7" />
            </div>
            <h3 className="text-foreground text-base font-bold">
              Tu lista de favoritos está vacía
            </h3>
            <p className="text-foreground-muted text-xs leading-relaxed">
              Guarda los productos que te interesan pulsando el ícono de corazón en el
              catálogo para encontrarlos rápidamente aquí.
            </p>
            <div className="pt-2">
              <Link
                to="/buyer"
                className="bg-brand text-primary-foreground hover:bg-brand-strong inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold shadow-xs transition-all"
              >
                <span>Explorar Catálogo</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
            {favoriteItems.map((item) => (
              <div
                key={item.productId}
                className="border-border/80 bg-surface hover:border-brand/40 flex flex-col justify-between space-y-3 rounded-2xl border p-4 shadow-xs transition-all"
              >
                <div className="space-y-3">
                  <div className="bg-surface-muted relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-xl">
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <Package className="text-foreground-subtle h-8 w-8" />
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemoveFavorite(item.productId)}
                      aria-label={`Quitar ${item.name} de favoritos`}
                      className="bg-surface/90 absolute top-2 right-2 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-rose-500 shadow-xs transition-all hover:scale-110 hover:bg-rose-50 active:scale-95"
                    >
                      <Heart className="h-4 w-4 fill-rose-500 text-rose-500" />
                    </button>
                  </div>

                  <div>
                    {item.category && (
                      <span className="text-foreground-subtle text-xs font-semibold tracking-wider uppercase">
                        {item.category}
                      </span>
                    )}
                    <h4 className="text-foreground line-clamp-2 text-sm font-semibold">
                      {item.name}
                    </h4>
                  </div>
                </div>

                <div className="border-border/60 flex items-center justify-between gap-2 border-t pt-2">
                  <span className="text-foreground font-mono text-sm font-bold tabular-nums">
                    ${item.price.toLocaleString('es-CO')} COP
                  </span>
                  <Link
                    to="/buyer/catalog/$productId"
                    params={{ productId: item.productId }}
                    className="text-brand hover:text-brand-strong inline-flex items-center gap-1 text-xs font-semibold"
                  >
                    <span>Ver ficha</span>
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
