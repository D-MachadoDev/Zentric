import { Link, useNavigate, useRouterState } from '@tanstack/react-router';
import { Button, useDebounce } from '@zentric/ui';
import { Clock, LogOut, Search, ShoppingBag, ShoppingCart, User } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { UserRole, useCategoriesQuery, useOrdersQuery } from '../../core';
import { getGuestCartCount, subscribeGuestCart } from '../../features/buyer/guestCart';
import { BuyerFooter } from '../components/BuyerFooter';
import { ThemeToggle } from '../components/ThemeToggle';
import { useAuth } from '../providers/authContext';

interface BuyerLayoutProps {
  children?: ReactNode;
}

/**
 * Shell del Comprador — "Portal Comercial Marketplace".
 */
function getSearchShortcutLabel(): '⌘K' | 'Ctrl K' | null {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return null;
  }
  if (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches
  ) {
    return null;
  }
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const platform =
    nav.userAgentData?.platform || navigator.platform || navigator.userAgent || '';
  return /mac|iphone|ipad|ipod/i.test(platform) ? '⌘K' : 'Ctrl K';
}

export function BuyerLayout({ children }: BuyerLayoutProps) {
  const routerState = useRouterState();
  const currentPath = routerState.location.pathname;
  const navigate = useNavigate();
  const { user, logout, session } = useAuth();

  const urlSearch = routerState.location.search as {
    q?: string;
    cat?: string;
    page?: number;
    type?: string;
    sort?: string;
  };
  const queryText = urlSearch.q == null ? '' : String(urlSearch.q);
  const isCatalogPath = currentPath === '/buyer' || currentPath === '/buyer/catalog';
  const [headerSearch, setHeaderSearch] = useState(queryText);
  const debouncedSearch = useDebounce(headerSearch, 300);
  const searchDirty = useRef(false);
  const latestSearch = useRef(headerSearch);
  latestSearch.current = headerSearch;
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [guestItemCount, setGuestItemCount] = useState(() => getGuestCartCount());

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

  // Atajo de teclado global: Cmd+K (Apple) o Ctrl+K (Windows/Linux) para enfocar el buscador
  const [searchShortcutLabel] = useState<'⌘K' | 'Ctrl K' | null>(() =>
    getSearchShortcutLabel(),
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        const inputs = document.querySelectorAll<HTMLInputElement>(
          'header input[type=search]',
        );
        Array.from(inputs)
          .find((input) => input.getClientRects().length > 0)
          ?.focus();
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

  const handleHeaderSearch = useCallback(
    (value: string) => {
      const q = value.trim();
      if (isCatalogPath && queryText === q) return;
      const next = isCatalogPath ? { ...urlSearch } : {};
      delete next.page;
      if (q) next.q = q;
      else delete next.q;
      void navigate({
        to: '/buyer',
        hash: 'catalogo',
        replace: isCatalogPath,
        resetScroll: !isCatalogPath,
        search: next as never,
      });
    },
    [isCatalogPath, navigate, queryText, urlSearch],
  );

  useEffect(() => {
    searchDirty.current = false;
    setHeaderSearch(queryText);
  }, [queryText]);

  useEffect(() => {
    if (!searchDirty.current || debouncedSearch !== latestSearch.current) return;
    searchDirty.current = false;
    handleHeaderSearch(debouncedSearch);
  }, [debouncedSearch, handleHeaderSearch]);

  const updateHeaderSearch = (value: string) => {
    searchDirty.current = true;
    setHeaderSearch(value);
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
      {/* ── 1. Cinta de Reserva Atómica Activa (15 min) ── */}
      {activePendingOrder && !currentPath.endsWith('/pay') && (
        <section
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
              className="bg-amber-800 text-white hover:bg-amber-900 inline-flex items-center gap-1.5 rounded-md px-3 py-1 font-mono text-xs font-bold transition-colors"
            >
              Completar Pago Ahora →
            </Link>
          </div>
        </section>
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
          {/* biome-ignore lint/a11y/useSemanticElements: A search form provides native submit semantics. */}
          <form
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              searchDirty.current = false;
              handleHeaderSearch(headerSearch);
            }}
            className="mx-4 hidden min-w-0 max-w-md flex-1 sm:flex md:mx-6"
          >
            <div className="relative w-full">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5">
                <Search className="h-4 w-4 text-zinc-400" />
              </div>
              <input
                type="search"
                value={headerSearch}
                onChange={(e) => updateHeaderSearch(e.target.value)}
                placeholder={
                  activeCategoryId
                    ? `Buscar en ${(categories ?? []).find((c) => c.id === activeCategoryId)?.name ?? activeCategoryId}...`
                    : 'Buscar por producto, marca o referencia...'
                }
                className={`h-10 w-full rounded-full border border-zinc-200 bg-zinc-50 pl-10 text-sm text-zinc-900 placeholder:text-foreground-muted focus:border-brand focus:ring-brand transition-colors focus:ring-2 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-white ${searchShortcutLabel === 'Ctrl K' ? 'pr-16' : searchShortcutLabel ? 'pr-12' : 'pr-4'}`}
                aria-label="Buscar en todo el marketplace"
              />
              {searchShortcutLabel && (
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
                  <kbd className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
                    {searchShortcutLabel}
                  </kbd>
                </div>
              )}
            </div>
          </form>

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
                className="touch-target flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-zinc-400 bg-transparent px-2.5 py-1.5 text-xs font-semibold text-zinc-900 transition-colors hover:bg-zinc-100 sm:h-auto sm:gap-2 sm:px-4 dark:text-white dark:hover:bg-zinc-800"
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
                  to="/register"
                  className="touch-target inline-flex items-center justify-center rounded-full bg-brand text-primary-foreground hover:bg-brand-strong px-3 py-1 text-xs font-semibold shadow-xs transition-colors sm:hidden"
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
                  to="/register"
                  className="hidden items-center justify-center rounded-full bg-brand text-primary-foreground hover:bg-brand-strong px-3.5 py-1.5 text-xs font-semibold shadow-xs transition-colors sm:inline-flex"
                >
                  Registrarse
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* Fila 2: Barra de búsqueda visible fija a todo el ancho en móvil (< 640px) */}
        {/* biome-ignore lint/a11y/useSemanticElements: A search form provides native submit semantics. */}
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            searchDirty.current = false;
            handleHeaderSearch(headerSearch);
          }}
          className="px-4 pt-0.5 pb-2.5 sm:hidden"
        >
          <div className="relative w-full">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5">
              <Search className="h-4 w-4 text-zinc-400" />
            </div>
            <input
              type="search"
              value={headerSearch}
              onChange={(e) => updateHeaderSearch(e.target.value)}
              placeholder="Buscar por producto, marca o referencia..."
              className="h-10 w-full rounded-full border border-zinc-200 bg-zinc-50 pr-4 pl-10 text-xs text-zinc-900 placeholder:text-foreground-muted focus:border-brand focus:ring-brand transition-colors focus:ring-2 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-white"
              aria-label="Buscar en todo el marketplace"
            />
          </div>
        </form>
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
