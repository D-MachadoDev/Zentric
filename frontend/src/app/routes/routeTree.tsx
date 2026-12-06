import {
  createRootRouteWithContext,
  createRoute,
  Link,
  Outlet,
  redirect,
} from '@tanstack/react-router';
import { type ComponentType, lazy, Suspense } from 'react';
import { UserRole } from '../../core';
import { RouteLoading } from '../../ui/molecules/RouteLoading';
import { exigirRol, exigirUnoDeRoles, RolNoAutorizadoError } from '../guards/routeGuards';
import {
  AdminLayout,
  BuyerLayout,
  LogisticsLayout,
  PublicLayout,
  SellerLayout,
  SupervisorLayout,
} from '../layouts';
import { RootLayout } from '../layouts/RootLayout';
import { appServices } from '../providers/appServices';
import { parseLoginSearch, type RouterContext } from './routerContext';

/**
 * Carga perezosa de una pagina de ruta.
 *
 * Cada pagina se convierte en su propio chunk: el visitante descarga el
 * shell y la ruta que pide, no las 44 paginas de los cinco roles. El
 * `Suspense` va aqui para que la frontera de carga se declare una sola vez.
 */
function lazyPage(
  load: () => Promise<{ default: ComponentType<Record<string, never>> }>,
): ComponentType<Record<string, never>> {
  const Lazy = lazy(load);
  // biome-ignore lint/correctness/noComponentHookFactories: this factory runs once at module init to bind each lazy chunk; it is not a render-time component factory
  return function LazyPage(props: Record<string, never>) {
    return (
      <Suspense fallback={<RouteLoading />}>
        <Lazy {...props} />
      </Suspense>
    );
  };
}

const LoginPage = lazyPage(() =>
  import('../../features/auth/LoginPage').then((m) => ({ default: m.LoginPage })),
);
const CorporateLoginPage = lazyPage(() =>
  import('../../features/auth/CorporateLoginPage').then((m) => ({
    default: m.CorporateLoginPage,
  })),
);
const RegisterBuyerPage = lazyPage(() =>
  import('../../features/auth/RegisterBuyerPage').then((m) => ({
    default: m.RegisterBuyerPage,
  })),
);
const ForgotPasswordPage = lazyPage(() =>
  import('../../features/auth/ForgotPasswordPage').then((m) => ({
    default: m.ForgotPasswordPage,
  })),
);
const ResetPasswordPage = lazyPage(() =>
  import('../../features/auth/ResetPasswordPage').then((m) => ({
    default: m.ResetPasswordPage,
  })),
);
const HealthStatusPage = lazyPage(() =>
  import('../../features/auth/HealthStatusPage').then((m) => ({
    default: m.HealthStatusPage,
  })),
);
const TermsPage = lazyPage(() =>
  import('../../features/buyer/TermsPage').then((m) => ({ default: m.TermsPage })),
);
const PrivacyPage = lazyPage(() =>
  import('../../features/buyer/PrivacyPage').then((m) => ({ default: m.PrivacyPage })),
);
const CookiesPage = lazyPage(() =>
  import('../../features/buyer/CookiesPage').then((m) => ({ default: m.CookiesPage })),
);
const LegalPage = lazyPage(() =>
  import('../../features/buyer/LegalPage').then((m) => ({ default: m.LegalPage })),
);
const ConsumerPage = lazyPage(() =>
  import('../../features/buyer/LegalCenterPage').then((m) => ({
    default: function ConsumerPageWrapper() {
      return <m.LegalCenterPage defaultTab="consumer" />;
    },
  })),
);
const BuyerCatalogPage = lazyPage(() =>
  import('../../features/buyer/BuyerCatalogPage').then((m) => ({
    default: m.BuyerCatalogPage,
  })),
);
const BuyerProductDetailPage = lazyPage(() =>
  import('../../features/buyer/BuyerProductDetailPage').then((m) => ({
    default: m.BuyerProductDetailPage,
  })),
);
const BuyerCartPage = lazyPage(() =>
  import('../../features/buyer/BuyerCartPage').then((m) => ({
    default: m.BuyerCartPage,
  })),
);
const BuyerOrdersPage = lazyPage(() =>
  import('../../features/buyer/BuyerOrdersPage').then((m) => ({
    default: m.BuyerOrdersPage,
  })),
);
const BuyerOrderDetailPage = lazyPage(() =>
  import('../../features/buyer/BuyerOrderDetailPage').then((m) => ({
    default: m.BuyerOrderDetailPage,
  })),
);
const BuyerOrderPaymentPage = lazyPage(() =>
  import('../../features/buyer/BuyerOrderPaymentPage').then((m) => ({
    default: m.BuyerOrderPaymentPage,
  })),
);
const RequestReturnPage = lazyPage(() =>
  import('../../features/buyer/RequestReturnPage').then((m) => ({
    default: m.RequestReturnPage,
  })),
);
const BuyerProfilePage = lazyPage(() =>
  import('../../features/buyer/BuyerProfilePage').then((m) => ({
    default: m.BuyerProfilePage,
  })),
);
const SellerDashboardPage = lazyPage(() =>
  import('../../features/seller/SellerDashboardPage').then((m) => ({
    default: m.SellerDashboardPage,
  })),
);
const SellerProductsPage = lazyPage(() =>
  import('../../features/seller/SellerProductsPage').then((m) => ({
    default: m.SellerProductsPage,
  })),
);
const CreateProductPage = lazyPage(() =>
  import('../../features/seller/CreateProductPage').then((m) => ({
    default: m.CreateProductPage,
  })),
);
const SellerProductDetailPage = lazyPage(() =>
  import('../../features/seller/SellerProductDetailPage').then((m) => ({
    default: m.SellerProductDetailPage,
  })),
);
const SellerInventoryPage = lazyPage(() =>
  import('../../features/seller/SellerInventoryPage').then((m) => ({
    default: m.SellerInventoryPage,
  })),
);
const SellerOrdersPage = lazyPage(() =>
  import('../../features/seller/SellerOrdersPage').then((m) => ({
    default: m.SellerOrdersPage,
  })),
);
const SellerFulfillmentsPage = lazyPage(() =>
  import('../../features/seller/SellerFulfillmentsPage').then((m) => ({
    default: m.SellerFulfillmentsPage,
  })),
);
const SellerReturnsPage = lazyPage(() =>
  import('../../features/seller/SellerReturnsPage').then((m) => ({
    default: m.SellerReturnsPage,
  })),
);
const SellerProfilePage = lazyPage(() =>
  import('../../features/seller/SellerProfilePage').then((m) => ({
    default: m.SellerProfilePage,
  })),
);
const SellerPayoutsPage = lazyPage(() =>
  import('../../features/seller/SellerPayoutsPage').then((m) => ({
    default: m.SellerPayoutsPage,
  })),
);
const AdminDashboardPage = lazyPage(() =>
  import('../../features/admin/AdminDashboardPage').then((m) => ({
    default: m.AdminDashboardPage,
  })),
);
const UserListPage = lazyPage(() =>
  import('../../features/admin/UserListPage').then((m) => ({ default: m.UserListPage })),
);
const CreateUserPage = lazyPage(() =>
  import('../../features/admin/CreateUserPage').then((m) => ({
    default: m.CreateUserPage,
  })),
);
const WarehouseListPage = lazyPage(() =>
  import('../../features/admin/WarehouseListPage').then((m) => ({
    default: m.WarehouseListPage,
  })),
);
const InventoryAdjustPage = lazyPage(() =>
  import('../../features/admin/InventoryAdjustPage').then((m) => ({
    default: m.InventoryAdjustPage,
  })),
);
const RefundListPage = lazyPage(() =>
  import('../../features/admin/RefundListPage').then((m) => ({
    default: m.RefundListPage,
  })),
);
const InvoiceManagementPage = lazyPage(() =>
  import('../../features/admin/InvoiceManagementPage').then((m) => ({
    default: m.InvoiceManagementPage,
  })),
);
const LogisticsFulfillmentsPage = lazyPage(() =>
  import('../../features/logistics/LogisticsFulfillmentsPage').then((m) => ({
    default: m.LogisticsFulfillmentsPage,
  })),
);
const FulfillmentOperationsPage = lazyPage(() =>
  import('../../features/logistics/FulfillmentOperationsPage').then((m) => ({
    default: m.FulfillmentOperationsPage,
  })),
);
const GhostStockReportPage = lazyPage(() =>
  import('../../features/logistics/GhostStockReportPage').then((m) => ({
    default: m.GhostStockReportPage,
  })),
);
const LogisticsReturnsInspectPage = lazyPage(() =>
  import('../../features/logistics/LogisticsReturnsInspectPage').then((m) => ({
    default: m.LogisticsReturnsInspectPage,
  })),
);
const SupervisorDashboardPage = lazyPage(() =>
  import('../../features/supervisor/SupervisorDashboardPage').then((m) => ({
    default: m.SupervisorDashboardPage,
  })),
);
const SupervisorOrdersPage = lazyPage(() =>
  import('../../features/supervisor/SupervisorOrdersPage').then((m) => ({
    default: m.SupervisorOrdersPage,
  })),
);
const SupervisorOrderAuditPage = lazyPage(() =>
  import('../../features/supervisor/SupervisorOrderAuditPage').then((m) => ({
    default: m.SupervisorOrderAuditPage,
  })),
);
const SupervisorFulfillmentsPage = lazyPage(() =>
  import('../../features/supervisor/SupervisorFulfillmentsPage').then((m) => ({
    default: m.SupervisorFulfillmentsPage,
  })),
);
const SupervisorReturnsPage = lazyPage(() =>
  import('../../features/supervisor/SupervisorReturnsPage').then((m) => ({
    default: m.SupervisorReturnsPage,
  })),
);
const SupervisorInvoicesPage = lazyPage(() =>
  import('../../features/supervisor/SupervisorInvoicesPage').then((m) => ({
    default: m.SupervisorInvoicesPage,
  })),
);
const SupervisorInventoryAuditPage = lazyPage(() =>
  import('../../features/supervisor/SupervisorInventoryAuditPage').then((m) => ({
    default: m.SupervisorInventoryAuditPage,
  })),
);

/**
 * Raíz del árbol de rutas con contexto tipado de dependencias (SessionPort, ApiPort, QueryClient).
 */
export const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: () => (
    <RootLayout>
      <Outlet />
    </RootLayout>
  ),
});

/**
 * Ruta /login para acceso con credenciales (Decisión A4).
 */
export const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  validateSearch: parseLoginSearch,
  beforeLoad: ({ context }) => {
    if (context.session.getAccessToken() !== null && context.session.getRole() !== null) {
      throw redirect({ to: '/' });
    }
  },
  component: () => (
    <PublicLayout>
      <LoginPage />
    </PublicLayout>
  ),
});

/**
 * Ruta /entrar (alias retrocompatible para /login con aviso).
 */
export const entrarRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/entrar',
  validateSearch: parseLoginSearch,
  beforeLoad: ({ context }) => {
    if (context.session.getAccessToken() !== null && context.session.getRole() !== null) {
      throw redirect({ to: '/' });
    }
  },
  component: () => (
    <PublicLayout>
      <LoginPage />
    </PublicLayout>
  ),
});

/**
 * Ruta /acceso-corporativo para Vendedores (Seller Central), Administración, Logística y Supervisión.
 */
export const corporateLoginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/acceso-corporativo',
  validateSearch: parseLoginSearch,
  beforeLoad: ({ context }) => {
    if (context.session.getAccessToken() !== null && context.session.getRole() !== null) {
      throw redirect({ to: '/' });
    }
  },
  component: () => (
    <PublicLayout>
      <CorporateLoginPage />
    </PublicLayout>
  ),
});

/**
 * Ruta /portal (alias para /acceso-corporativo).
 */
export const corporatePortalRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/portal',
  validateSearch: parseLoginSearch,
  beforeLoad: ({ context }) => {
    if (context.session.getAccessToken() !== null && context.session.getRole() !== null) {
      throw redirect({ to: '/' });
    }
  },
  component: () => (
    <PublicLayout>
      <CorporateLoginPage />
    </PublicLayout>
  ),
});

/**
 * Ruta /operaciones (acceso dedicado para la parte operativa: Vendedores, Logística, Admin y Supervisión).
 */
export const corporateOperationsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/operaciones',
  validateSearch: parseLoginSearch,
  beforeLoad: ({ context }) => {
    if (context.session.getAccessToken() !== null && context.session.getRole() !== null) {
      throw redirect({ to: '/' });
    }
  },
  component: () => (
    <PublicLayout>
      <CorporateLoginPage />
    </PublicLayout>
  ),
});

/**
 * Ruta /register para alta pública de Compradores.
 */
export const registerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/register',
  beforeLoad: ({ context }) => {
    if (context.session.getAccessToken() !== null && context.session.getRole() !== null) {
      throw redirect({ to: '/' });
    }
  },
  component: () => (
    <PublicLayout>
      <RegisterBuyerPage />
    </PublicLayout>
  ),
});

/**
 * Ruta /recuperar-contrasena para solicitud de recuperación de contraseña.
 */
export const forgotPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/recuperar-contrasena',
  beforeLoad: ({ context }) => {
    if (context.session.getAccessToken() !== null && context.session.getRole() !== null) {
      throw redirect({ to: '/' });
    }
  },
  component: () => (
    <PublicLayout>
      <ForgotPasswordPage />
    </PublicLayout>
  ),
});

/**
 * Ruta /restablecer-contrasena para ingreso de nueva contraseña con token.
 */
export const resetPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/restablecer-contrasena',
  beforeLoad: ({ context }) => {
    if (context.session.getAccessToken() !== null && context.session.getRole() !== null) {
      throw redirect({ to: '/' });
    }
  },
  component: () => (
    <PublicLayout>
      <ResetPasswordPage />
    </PublicLayout>
  ),
});

/**
 * Ruta /health para telemetría técnica pública.
 */
export const healthRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/health',
  component: () => (
    <PublicLayout>
      <HealthStatusPage />
    </PublicLayout>
  ),
});

/**
 * Rutas legales públicas (Aviso Legal, Términos, Privacidad, Cookies, Consumidor).
 * Se renderizan directamente como páginas completas autónomas con su propio layout,
 * sticky TOC y sin anidación en PublicLayout para evitar doble cabecera y desajustes de scroll.
 */
export const termsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/terms',
  component: () => <TermsPage />,
});

export const privacyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/privacy',
  component: () => <PrivacyPage />,
});

export const cookiesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/cookies',
  component: () => <CookiesPage />,
});

export const legalRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/legal',
  component: () => <LegalPage />,
});

export const terminosRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/terminos',
  component: () => <TermsPage />,
});

export const terminosCondicionesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/terminos-y-condiciones',
  component: () => <TermsPage />,
});

export const privacidadRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/privacidad',
  component: () => <PrivacyPage />,
});

export const politicaPrivacidadRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/politica-de-privacidad',
  component: () => <PrivacyPage />,
});

export const consumidorRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/consumidor',
  component: () => <ConsumerPage />,
});

/**
 * Ruta raíz (/): si el visitante entra sin sesión, aterriza directamente en el Marketplace
 * como invitado (/buyer). Si ya tiene sesión activa, despacha al panel de su rol.
 */
export const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  beforeLoad: ({ context }) => {
    if (context.session.getAccessToken() === null || context.session.getRole() === null) {
      throw redirect({ to: '/buyer' });
    }
  },
  component: () => {
    const role = appServices.session.getRole();

    switch (role) {
      case UserRole.Administrator:
        return (
          <main className="p-8">
            <h1 className="text-2xl font-bold">Panel general</h1>
            <p className="text-sm text-foreground-muted">Consola de administración</p>
            <div className="mt-4">
              <Link
                to="/admin"
                className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-brand/90 transition-colors"
              >
                Ir a la Consola de Administración →
              </Link>
            </div>
          </main>
        );
      case UserRole.Seller:
        return (
          <main className="p-8">
            <h1 className="text-2xl font-bold">Mis productos</h1>
            <p className="text-sm text-foreground-muted">
              Gestión de catálogo e inventario
            </p>
            <div className="mt-4">
              <Link
                to="/seller"
                className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-brand/90 transition-colors"
              >
                Ir al Panel del Vendedor →
              </Link>
            </div>
          </main>
        );
      case UserRole.Buyer:
        return (
          <main className="p-8">
            <h1 className="text-2xl font-bold">Panel del Comprador</h1>
            <p className="text-sm text-foreground-muted">Mis pedidos y compras</p>
            <div className="mt-4">
              <Link
                to="/buyer"
                className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-brand/90 transition-colors"
              >
                Explorar Catálogo de Productos →
              </Link>
            </div>
          </main>
        );
      case UserRole.LogisticsOperator:
        return (
          <main className="p-8">
            <h1 className="text-2xl font-bold">Panel Logístico</h1>
            <p className="text-sm text-foreground-muted">Despachos y fulfillment</p>
            <div className="mt-4">
              <Link
                to="/logistics"
                className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-brand/90 transition-colors"
              >
                Ir al Panel de Despachos →
              </Link>
            </div>
          </main>
        );
      case UserRole.Supervisor:
        return (
          <main className="p-8">
            <h1 className="text-2xl font-bold">Panel de Supervisión</h1>
            <p className="text-sm text-foreground-muted">Panel en preparación</p>
            <div className="mt-4">
              <Link
                to="/supervisor"
                className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-brand/90 transition-colors"
              >
                Ir al Panel de Supervisión →
              </Link>
            </div>
          </main>
        );
      default:
        return (
          <main className="p-8">
            <p className="text-sm text-foreground-muted">Panel en preparación</p>
          </main>
        );
    }
  },
});

// Subarbol Administrador (/admin)
export const adminLayoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin',
  beforeLoad: ({ context }) => exigirRol(context, UserRole.Administrator),
  component: () => (
    <AdminLayout>
      <Outlet />
    </AdminLayout>
  ),
});

export const adminIndexRoute = createRoute({
  getParentRoute: () => adminLayoutRoute,
  path: '/',
  component: () => <AdminDashboardPage />,
});

export const adminUsersRoute = createRoute({
  getParentRoute: () => adminLayoutRoute,
  path: '/users',
  component: () => <UserListPage />,
});

export const adminUserCreateRoute = createRoute({
  getParentRoute: () => adminLayoutRoute,
  path: '/users/new',
  component: () => <CreateUserPage />,
});

export const adminWarehousesRoute = createRoute({
  getParentRoute: () => adminLayoutRoute,
  path: '/warehouses',
  component: () => <WarehouseListPage />,
});

export const adminAdjustmentsRoute = createRoute({
  getParentRoute: () => adminLayoutRoute,
  path: '/inventory-adjustments',
  component: () => <InventoryAdjustPage />,
});

export const adminReturnsRoute = createRoute({
  getParentRoute: () => adminLayoutRoute,
  path: '/returns',
  component: () => <RefundListPage />,
});

export const adminInvoicesRoute = createRoute({
  getParentRoute: () => adminLayoutRoute,
  path: '/invoices',
  component: () => <InvoiceManagementPage />,
});

// Subarbol Vendedor (/seller)
export const sellerLayoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/seller',
  beforeLoad: ({ context }) =>
    exigirUnoDeRoles(context, [UserRole.Seller, UserRole.Administrator]),
  component: () => (
    <SellerLayout>
      <Outlet />
    </SellerLayout>
  ),
});

export const sellerIndexRoute = createRoute({
  getParentRoute: () => sellerLayoutRoute,
  path: '/',
  component: () => <SellerDashboardPage />,
});

export const sellerProductsRoute = createRoute({
  getParentRoute: () => sellerLayoutRoute,
  path: '/products',
  component: () => <SellerProductsPage />,
});

export const sellerProductCreateRoute = createRoute({
  getParentRoute: () => sellerLayoutRoute,
  path: '/products/new',
  component: () => <CreateProductPage />,
});

export const sellerProductDetailRoute = createRoute({
  getParentRoute: () => sellerLayoutRoute,
  path: '/products/$productId',
  component: () => <SellerProductDetailPage />,
});

export const sellerInventoryRoute = createRoute({
  getParentRoute: () => sellerLayoutRoute,
  path: '/inventory',
  component: () => <SellerInventoryPage />,
});

export const sellerOrdersRoute = createRoute({
  getParentRoute: () => sellerLayoutRoute,
  path: '/orders',
  component: () => <SellerOrdersPage />,
});

export const sellerFulfillmentsRoute = createRoute({
  getParentRoute: () => sellerLayoutRoute,
  path: '/fulfillments',
  component: () => <SellerFulfillmentsPage />,
});

export const sellerReturnsRoute = createRoute({
  getParentRoute: () => sellerLayoutRoute,
  path: '/returns',
  component: () => <SellerReturnsPage />,
});

export const sellerWarehousesRoute = createRoute({
  getParentRoute: () => sellerLayoutRoute,
  path: '/warehouses',
  component: () => <WarehouseListPage />,
});

export const sellerProfileRoute = createRoute({
  getParentRoute: () => sellerLayoutRoute,
  path: '/perfil',
  component: () => <SellerProfilePage />,
});

export const sellerPayoutsRoute = createRoute({
  getParentRoute: () => sellerLayoutRoute,
  path: '/pagos',
  component: () => <SellerPayoutsPage />,
});

// Subarbol Comprador (/buyer): catalogo e invitado; exige sesion para compra y perfil.
export const buyerLayoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/buyer',
  beforeLoad: ({ context }) => {
    const token = context.session.getAccessToken();
    const role = context.session.getRole();
    // Si tiene sesión abierta con otro rol distinto a Comprador/Administrador, aislar con 403
    if (token !== null && role !== null) {
      if (role !== UserRole.Buyer && role !== UserRole.Administrator) {
        throw new RolNoAutorizadoError(UserRole.Buyer);
      }
    }
  },
  component: () => (
    <BuyerLayout>
      <Outlet />
    </BuyerLayout>
  ),
});

export const buyerIndexRoute = createRoute({
  getParentRoute: () => buyerLayoutRoute,
  path: '/',
  component: () => <BuyerCatalogPage />,
});

export const buyerCatalogRoute = createRoute({
  getParentRoute: () => buyerLayoutRoute,
  path: '/catalog',
  component: () => <BuyerCatalogPage />,
});

export const buyerProductDetailRoute = createRoute({
  getParentRoute: () => buyerLayoutRoute,
  path: '/catalog/$productId',
  component: () => <BuyerProductDetailPage />,
});

export const buyerCartRoute = createRoute({
  getParentRoute: () => buyerLayoutRoute,
  path: '/cart',
  component: () => <BuyerCartPage />,
});

export const buyerOrdersRoute = createRoute({
  getParentRoute: () => buyerLayoutRoute,
  path: '/orders',
  beforeLoad: ({ context }) =>
    exigirUnoDeRoles(context, [UserRole.Buyer, UserRole.Administrator]),
  component: () => <BuyerOrdersPage />,
});

export const buyerOrderDetailRoute = createRoute({
  getParentRoute: () => buyerLayoutRoute,
  path: '/orders/$orderId',
  beforeLoad: ({ context }) =>
    exigirUnoDeRoles(context, [UserRole.Buyer, UserRole.Administrator]),
  component: () => <BuyerOrderDetailPage />,
});

export const buyerOrderPaymentRoute = createRoute({
  getParentRoute: () => buyerLayoutRoute,
  path: '/orders/$orderId/pay',
  beforeLoad: ({ context }) =>
    exigirUnoDeRoles(context, [UserRole.Buyer, UserRole.Administrator]),
  component: () => <BuyerOrderPaymentPage />,
});

export const buyerReturnRequestRoute = createRoute({
  getParentRoute: () => buyerLayoutRoute,
  path: '/returns/new',
  beforeLoad: ({ context }) =>
    exigirUnoDeRoles(context, [UserRole.Buyer, UserRole.Administrator]),
  component: () => <RequestReturnPage />,
});

export const buyerProfileRoute = createRoute({
  getParentRoute: () => buyerLayoutRoute,
  path: '/profile',
  beforeLoad: ({ context }) =>
    exigirUnoDeRoles(context, [UserRole.Buyer, UserRole.Administrator]),
  component: () => <BuyerProfilePage />,
});

// Subarbol Logistica (/logistics)
export const logisticsLayoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/logistics',
  beforeLoad: ({ context }) =>
    exigirUnoDeRoles(context, [UserRole.LogisticsOperator, UserRole.Administrator]),
  component: () => (
    <LogisticsLayout>
      <Outlet />
    </LogisticsLayout>
  ),
});

export const logisticsIndexRoute = createRoute({
  getParentRoute: () => logisticsLayoutRoute,
  path: '/',
  beforeLoad: () => {
    throw redirect({ to: '/logistics/fulfillments' });
  },
});

export const logisticsFulfillmentsRoute = createRoute({
  getParentRoute: () => logisticsLayoutRoute,
  path: '/fulfillments',
  component: () => <LogisticsFulfillmentsPage />,
});

export const logisticsFulfillmentDetailRoute = createRoute({
  getParentRoute: () => logisticsLayoutRoute,
  path: '/fulfillments/$id',
  component: () => <FulfillmentOperationsPage />,
});

export const logisticsGhostStockRoute = createRoute({
  getParentRoute: () => logisticsLayoutRoute,
  path: '/fulfillments/$id/ghost-stock',
  component: () => <GhostStockReportPage />,
});

export const logisticsReturnsRoute = createRoute({
  getParentRoute: () => logisticsLayoutRoute,
  path: '/returns',
  component: () => <LogisticsReturnsInspectPage />,
});

// Subarbol Supervisor (/supervisor)
export const supervisorLayoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/supervisor',
  beforeLoad: ({ context }) =>
    exigirUnoDeRoles(context, [UserRole.Supervisor, UserRole.Administrator]),
  component: () => (
    <SupervisorLayout>
      <Outlet />
    </SupervisorLayout>
  ),
});

export const supervisorIndexRoute = createRoute({
  getParentRoute: () => supervisorLayoutRoute,
  path: '/',
  component: () => <SupervisorDashboardPage />,
});

export const supervisorOrdersRoute = createRoute({
  getParentRoute: () => supervisorLayoutRoute,
  path: '/orders',
  component: () => <SupervisorOrdersPage />,
});

export const supervisorOrderAuditRoute = createRoute({
  getParentRoute: () => supervisorLayoutRoute,
  path: '/orders/$orderId',
  component: () => <SupervisorOrderAuditPage />,
});

export const supervisorFulfillmentsRoute = createRoute({
  getParentRoute: () => supervisorLayoutRoute,
  path: '/fulfillments',
  component: () => <SupervisorFulfillmentsPage />,
});

export const supervisorReturnsRoute = createRoute({
  getParentRoute: () => supervisorLayoutRoute,
  path: '/returns',
  component: () => <SupervisorReturnsPage />,
});

export const supervisorInvoicesRoute = createRoute({
  getParentRoute: () => supervisorLayoutRoute,
  path: '/invoices',
  component: () => <SupervisorInvoicesPage />,
});

export const supervisorAuditRoute = createRoute({
  getParentRoute: () => supervisorLayoutRoute,
  path: '/inventory-audit',
  component: () => <SupervisorInventoryAuditPage />,
});

// Ensamblaje de rutas del arbol
export const routeTree = rootRoute.addChildren([
  indexRoute,
  loginRoute,
  entrarRoute,
  corporateLoginRoute,
  corporatePortalRoute,
  corporateOperationsRoute,
  registerRoute,
  forgotPasswordRoute,
  resetPasswordRoute,
  healthRoute,
  termsRoute,
  terminosRoute,
  terminosCondicionesRoute,
  privacyRoute,
  privacidadRoute,
  politicaPrivacidadRoute,
  cookiesRoute,
  legalRoute,
  consumidorRoute,
  adminLayoutRoute.addChildren([
    adminIndexRoute,
    adminUsersRoute,
    adminUserCreateRoute,
    adminWarehousesRoute,
    adminAdjustmentsRoute,
    adminReturnsRoute,
    adminInvoicesRoute,
  ]),
  sellerLayoutRoute.addChildren([
    sellerIndexRoute,
    sellerProductsRoute,
    sellerProductCreateRoute,
    sellerProductDetailRoute,
    sellerInventoryRoute,
    sellerWarehousesRoute,
    sellerOrdersRoute,
    sellerFulfillmentsRoute,
    sellerReturnsRoute,
    sellerProfileRoute,
    sellerPayoutsRoute,
  ]),
  buyerLayoutRoute.addChildren([
    buyerIndexRoute,
    buyerCatalogRoute,
    buyerProductDetailRoute,
    buyerCartRoute,
    buyerOrdersRoute,
    buyerOrderDetailRoute,
    buyerOrderPaymentRoute,
    buyerReturnRequestRoute,
    buyerProfileRoute,
  ]),
  logisticsLayoutRoute.addChildren([
    logisticsIndexRoute,
    logisticsFulfillmentsRoute,
    logisticsFulfillmentDetailRoute,
    logisticsGhostStockRoute,
    logisticsReturnsRoute,
  ]),
  supervisorLayoutRoute.addChildren([
    supervisorIndexRoute,
    supervisorOrdersRoute,
    supervisorOrderAuditRoute,
    supervisorFulfillmentsRoute,
    supervisorReturnsRoute,
    supervisorInvoicesRoute,
    supervisorAuditRoute,
  ]),
]);
