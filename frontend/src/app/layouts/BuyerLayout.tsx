import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useRouterState, useNavigate } from '@tanstack/react-router';
import {
  ShoppingBag,
  ShoppingCart,
  User,
  LogOut,
  Clock,
  ShieldCheck,
  Search,
} from 'lucide-react';
import { useAuth } from '../providers/authContext';
import { useOrdersQuery } from '../../core';
import { useCategoriesQuery } from '../../core';
import { Button } from '@zentric/ui';
import { ThemeToggle } from '../components/ThemeToggle';
import { BuyerFooter } from '../components/BuyerFooter';
import { UserRole } from '../../core';
import { getGuestCartCount, subscribeGuestCart } from '../../features/buyer/guestCart';

interface BuyerLayoutProps {
  children?: ReactNode;
}

/**
 * Shell del Comprador — "Portal Comercial Marketplace".
 */
export function BuyerLayout({ children }: BuyerLayoutProps) {
  const routerState = useRouterState();
  const currentPath = routerState.location.pathname;
  const navigate = useNavigate();
  const { user, logout, session } = useAuth();

  const [headerSearch, setHeaderSearch] = useState('');
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [guestItemCount, setGuestItemCount] = useState(() => getGuestCartCount());
  const searchInputContainerRef = useRef<HTMLDivElement>(null);

  const token = session.getAccessToken();
  const effectiveRole = user?.role ?? session.getRole();
  const isAuthenticatedBuyer =
    token !== null &&
    (effectiveRole === UserRole.Buyer || effectiveRole === UserRole.Administrator);
  const isProtectedBuyerSubroute =
    currentPath.startsWith('/buyer/orders') ||
    currentPath.startsWith('/buyer/profile') ||
    currentPath.startsWith('/buyer/returns');

  // Título de documento dinámico según la sección comercial activa
  useEffect(() => {
    if (currentPath.startsWith('/buyer/orders')) {
      document.title = 'Zentric · Mis Pedidos';
    } else if (currentPath.startsWith('/buyer/cart')) {
      document.title = 'Zentric · Carrito de Compras';
    } else if (currentPath.startsWith('/buyer/checkout')) {
      document.title = 'Zentric · Finalizar Compra';
    } else {
      document.title = 'Zentric · Marketplace Oficial';
    }
  }, [currentPath]);

  useEffect(() => {
    return subscribeGuestCart(() => {
      setGuestItemCount(getGuestCartCount());
    });
  }, []);

  // Atajo de teclado global: Cmd+K o Ctrl+K para enfocar el buscador
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        const input = searchInputContainerRef.current?.querySelector('input');
        input?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Defensa en profundidad: exigir sesión sólo en rutas personales (pedidos, perfil, devoluciones).
  // El catálogo, detalle de producto y carrito permiten exploración libre en Modo Invitado.
  useEffect(() => {
    const currentToken = session.getAccessToken();
    const currentRole = session.getRole();
    if (isProtectedBuyerSubroute) {
      if (
        currentToken === null ||
        currentRole === null ||
        (currentRole !== UserRole.Buyer && currentRole !== UserRole.Administrator)
      ) {
        void navigate({ to: '/login', search: { aviso: 'sin-sesion' } as never });
      }
    }
  }, [session, navigate, isProtectedBuyerSubroute]);

  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted && isProtectedBuyerSubroute) {
        const currentToken = session.getAccessToken();
        const currentRole = session.getRole();
        if (
          currentToken === null ||
          currentRole === null ||
          (currentRole !== UserRole.Buyer && currentRole !== UserRole.Administrator)
        ) {
          void navigate({ to: '/login', search: { aviso: 'sin-sesion' } as never });
        }
      }
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, [session, navigate, isProtectedBuyerSubroute]);

  // Consulta de carrito activo para insignia de ítems en vivo y reserva activa de 15 min
  const { data: cartOrders = [] } = useOrdersQuery('Cart', undefined, {
    enabled: isAuthenticatedBuyer,
  });
  const { data: pendingOrders = [] } = useOrdersQuery('PendingPayment', undefined, {
    enabled: isAuthenticatedBuyer,
  });
  const activeCart = cartOrders.find((order) => order.status === 'Cart');
  const cartItemCount = isAuthenticatedBuyer
    ? (activeCart?.itemCount ?? activeCart?.items?.length ?? 0)
    : guestItemCount;
  const activePendingOrder = isAuthenticatedBuyer
    ? (pendingOrders.find(
        (order) => order.status === 'PendingPayment' && order.canStillPay !== false,
      ) ??
      cartOrders.find(
        (order) => order.status === 'PendingPayment' && order.canStillPay !== false,
      ))
    : undefined;

  // S1: las categorias salen de la misma fuente real que los chips
  // del catalogo (`GET api/catalog/categories`) para el search context hint.
  const { data: categories } = useCategoriesQuery();
  const activeCategoryId = (routerState.location.search as { cat?: string } | undefined)
    ?.cat;

  const handleHeaderSearch = (value: string) => {
    if (!value.trim()) return;
    void navigate({
      to: '/buyer' as never,
      hash: 'catalogo',
      resetScroll: false,
      search: { q: value.trim() } as never,
    });
  };

  const handleLogout = () => {
    setIsLoggingOut(true);
    try {
      logout();
      window.location.href = '/login';
    } finally {
      setIsLoggingOut(false);
    }
  };

  return (
    <div
      data-role="buyer"
      className="bg-background text-foreground flex min-h-screen flex-col"
    >
      {/* ── 0. Franja Superior Institucional (alto contraste en móvil y desktop) ── */}
      <div className="w-full border-b border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-950 sm:px-4 dark:border-emerald-800/80 dark:bg-emerald-950 dark:text-emerald-100">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 2xl:max-w-[1600px]">
          <div className="mx-auto flex items-center gap-2 text-center sm:mx-0 sm:text-left">
            <span className="inline-block h-2 w-2 shrink-0 animate-pulse rounded-full bg-emerald-600 dark:bg-emerald-400" />
            <span className="font-semibold text-emerald-900 dark:text-emerald-200">
              Envíos 100% gratuitos a nivel nacional en todas tus compras
            </span>
            <span className="hidden text-emerald-700/60 md:inline dark:text-emerald-400/60">
              ·
            </span>
            <span className="hidden text-emerald-800 md:inline dark:text-emerald-300">
              Despacho en 24h con seguro de carga y tracking directo
            </span>
          </div>
          <div className="hidden shrink-0 items-center gap-4 text-xs text-emerald-800 sm:flex dark:text-emerald-200">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
              Garantía y Devolución Fácil
            </span>
          </div>
        </div>
      </div>

      {/* ── 1. Cinta de Reserva Atómica Activa (15 min) ── */}
      {activePendingOrder && !currentPath.endsWith('/pay') && (
        <div
          role="region"
          aria-label="Reserva de stock activa"
          className="border-warning/30 bg-warning/10 text-foreground border-b px-4 py-2 text-xs"
        >
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 2xl:max-w-[1600px]">
            <div className="flex items-center gap-2 font-mono text-xs">
              <Clock
                className="text-warning h-3.5 w-3.5 shrink-0 animate-pulse"
                aria-hidden="true"
              />
              <span className="text-warning font-semibold">
                Reserva Atómica 15 min Activa:
              </span>
              <span className="text-foreground">
                Pedido #{activePendingOrder.id.slice(0, 8).toUpperCase()} con stock
                apartado en bodega.
              </span>
            </div>
            <Link
              to="/buyer/orders/$orderId/pay"
              params={{ orderId: activePendingOrder.id }}
              className="bg-warning text-primary-foreground hover:bg-warning/90 inline-flex items-center gap-1.5 rounded-md px-3 py-1 font-mono text-xs font-bold transition-colors"
            >
              Completar Pago Ahora →
            </Link>
          </div>
        </div>
      )}

      {/* ── 2. Cabecera Comercial Principal (Mercado Libre / Amazon Mobile Pattern: Fila 1 acciones + Fila 2 buscador fijo) ── */}
      <header className="sticky top-0 z-50 w-full border-b border-zinc-200 bg-white/95 backdrop-blur-md transition-colors dark:border-zinc-800 dark:bg-zinc-950/95">
        {/* Fila 1: Logo a la izquierda + Buscador central (desktop) + Acciones a la derecha */}
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-2 px-3 sm:h-16 sm:gap-4 sm:px-6 lg:px-8 2xl:max-w-[1600px]">
          {/* Logo de Marca: zentric. con punto verde esmeralda */}
          <Link
            to="/buyer"
            className="flex shrink-0 items-center rounded-md py-1 focus:ring-2 focus:ring-zinc-400 focus:outline-none"
            aria-label="Zentric Marketplace - Inicio"
          >
            <span className="text-xl font-bold tracking-tight text-zinc-900 sm:text-2xl dark:text-white">
              zentric<span className="text-emerald-500">.</span>
            </span>
          </Link>

          {/* Búsqueda central amplia — Estilo Polaris Utilitarian Minimalism con atajo visual ⌘K (solo desktop) */}
          <div
            ref={searchInputContainerRef}
            className="mx-4 hidden max-w-md flex-1 sm:flex md:mx-6"
          >
            <div className="relative w-full">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5">
                <Search className="h-4 w-4 text-zinc-400" />
              </div>
              <input
                type="search"
                value={headerSearch}
                onChange={(e) => setHeaderSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    handleHeaderSearch(headerSearch);
                  }
                }}
                placeholder={
                  activeCategoryId
                    ? `Buscar en ${(categories ?? []).find((c) => c.id === activeCategoryId)?.name ?? activeCategoryId}...`
                    : 'Buscar por producto, marca o referencia...'
                }
                className="h-10 w-full rounded-full border border-zinc-200 bg-zinc-50 pr-12 pl-10 text-sm text-zinc-900 placeholder-zinc-400 transition-colors focus:border-zinc-400 focus:ring-1 focus:ring-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-white dark:focus:border-zinc-500 dark:focus:ring-zinc-500"
                aria-label="Buscar en todo el marketplace"
              />
              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
                <kbd className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
                  ⌘K
                </kbd>
              </div>
            </div>
          </div>

          {/* Acciones de Cabecera y Navegación del Comprador (Responsive de clase mundial) */}
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <ThemeToggle />

            {/* Navegación accesible del comprador (Catálogo, Mis Pedidos, Carrito) */}
            <nav
              aria-label="Navegación del comprador"
              className="flex items-center gap-1 sm:gap-2"
            >
              {/* Enlace al Catálogo (visible en tablet/desktop para no saturar móvil) */}
              <Link
                to="/buyer"
                className={`touch-target hidden items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors md:flex ${
                  currentPath === '/buyer'
                    ? 'bg-zinc-100 font-semibold text-zinc-900 dark:bg-zinc-900 dark:text-white'
                    : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900'
                }`}
              >
                <span>Catálogo</span>
              </Link>

              {/* Mis Pedidos (visible en tablet/desktop) */}
              <Link
                to="/buyer/orders"
                className={`touch-target hidden items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors md:flex ${
                  currentPath.startsWith('/buyer/orders')
                    ? 'bg-zinc-100 font-semibold text-zinc-900 dark:bg-zinc-900 dark:text-white'
                    : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900'
                }`}
              >
                <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                <span>Mis Pedidos</span>
              </Link>

              {/* Carrito with Live Counter */}
              <Link
                to="/buyer/cart"
                id="nav-cart-btn"
                className="touch-target flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-zinc-900 px-2.5 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-zinc-800 sm:h-auto sm:gap-2 sm:px-4 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
              >
                <ShoppingCart className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Carrito</span>
                <span className="sr-only sm:hidden">Carrito</span>
                {cartItemCount > 0 && (
                  <span
                    id="nav-cart-badge"
                    aria-live="polite"
                    className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-700 text-[11px] font-bold text-white shadow-xs"
                  >
                    {cartItemCount}
                    <span className="sr-only">
                      {cartItemCount === 1 ? ' producto' : ' productos'}
                    </span>
                  </span>
                )}
              </Link>
            </nav>

            {/* Mi Cuenta / Iniciar Sesión */}
            {isAuthenticatedBuyer ? (
              <div className="flex items-center gap-1">
                <Link
                  to="/buyer/profile"
                  className={`touch-target flex h-9 w-9 items-center justify-center gap-1.5 rounded-full py-1.5 text-xs font-medium transition-colors sm:w-auto sm:px-3 ${
                    currentPath === '/buyer/profile'
                      ? 'bg-zinc-100 font-semibold text-zinc-900 dark:bg-zinc-900 dark:text-white'
                      : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900'
                  }`}
                  title="Mi Cuenta"
                >
                  <User className="h-4 w-4" aria-hidden="true" />
                  <span className="sr-only sm:hidden">Mi Cuenta</span>
                  <span className="hidden sm:inline">
                    {user?.fullName?.split(' ')[0] ?? 'Mi Cuenta'}
                  </span>
                </Link>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleLogout}
                  disabled={isLoggingOut}
                  className="hover:bg-danger/10 hover:text-danger h-8 w-8 rounded-full p-0 text-zinc-400 transition-colors"
                  title="Cerrar sesión"
                  aria-label="Cerrar sesión"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </Button>
              </div>
            ) : (
              <div className="flex items-center gap-1 sm:gap-2">
                {/* Acceso móvil: botón pill Registrarse visible */}
                <Link
                  to="/login"
                  className="touch-target inline-flex items-center justify-center rounded-full bg-zinc-900 px-3 py-1 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-zinc-800 sm:hidden dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
                  aria-label="Registrarse o iniciar sesión"
                >
                  Registrarse
                </Link>

                {/* Acceso desktop: Iniciar Sesión + Botón Pill Registrarse */}
                <Link
                  to="/login"
                  className="hidden items-center justify-center rounded-full px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 sm:inline-flex dark:text-zinc-300 dark:hover:bg-zinc-900"
                >
                  Iniciar Sesión
                </Link>
                <Link
                  to="/login"
                  className="hidden items-center justify-center rounded-full bg-zinc-900 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-zinc-800 sm:inline-flex dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
                >
                  Registrarse
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* Fila 2: Barra de búsqueda visible fija a todo el ancho en móvil (< 640px) */}
        <div className="px-4 pt-0.5 pb-2.5 sm:hidden">
          <div className="relative w-full">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5">
              <Search className="h-4 w-4 text-zinc-400" />
            </div>
            <input
              type="search"
              value={headerSearch}
              onChange={(e) => setHeaderSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  handleHeaderSearch(headerSearch);
                }
              }}
              placeholder="Buscar por producto, marca o referencia..."
              className="h-10 w-full rounded-full border border-zinc-200 bg-zinc-50 pr-4 pl-10 text-xs text-zinc-900 placeholder-zinc-400 transition-colors focus:ring-1 focus:ring-zinc-400 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-white"
              aria-label="Buscar en todo el marketplace"
            />
          </div>
        </div>
      </header>

      {/* ── 3. Contenido Principal del Marketplace (Above the fold optimizado) ── */}
      <main className="flex-1">
        <div className="mx-auto min-h-[85dvh] max-w-[1440px] px-4 pt-4 pb-10 sm:px-6 sm:pt-6 lg:px-8 2xl:max-w-[1600px]">
          {children}
        </div>
      </main>

      {/* ── 4. Pie de Página Comercial ── */}
      <BuyerFooter />
    </div>
  );
}
