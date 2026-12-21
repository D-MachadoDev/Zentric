import '@testing-library/jest-dom/vitest';
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, UserRole } from '../../core';
import { AppQueryClientProvider } from '../providers/AppQueryClientProvider';
import { AuthProvider } from '../providers/AuthProvider';
import { appServices } from '../providers/appServices';
import { useAuth } from '../providers/authContext';
import { routerOptions } from '../routes/routerOptions';

function AuthHarness() {
  const auth = useAuth();
  return (
    <div>
      <span>{auth.expiredNotice ?? 'SIN_AVISO'}</span>
      <button
        type="button"
        onClick={() => {
          void auth.login({ email: 'admin@zentric.com', password: 'Password123!' });
        }}
      >
        Login Directo
      </button>
      <button type="button" onClick={() => auth.clearExpiredNotice()}>
        Limpiar Aviso
      </button>
    </div>
  );
}

function OrphanConsumer() {
  useAuth();
  return null;
}

function renderAppAt(path: string) {
  const router = createRouter({
    ...routerOptions,
    history: createMemoryHistory({ initialEntries: [path] }),
  });

  return render(
    <AppQueryClientProvider>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </AppQueryClientProvider>,
  );
}

function authAs(role: UserRole) {
  const user = {
    userId: '00000000-0000-0000-0000-000000000001',
    email: 'test@zentric.ch',
    fullName: 'Operador Suizo',
    role,
  };
  appServices.session.setAccessToken('valid-jwt-token');
  appServices.session.setRole(role);
  appServices.session.setUserId('00000000-0000-0000-0000-000000000001');
  appServices.session.setUser(user);
  vi.spyOn(appServices.api, 'getCurrentUser').mockResolvedValue(user);
  vi.spyOn(appServices.api, 'currentUser').mockResolvedValue(user);
}

describe('Layouts de Rol y Componentes de Shell', () => {
  beforeEach(() => {
    appServices.session.clear();
    vi.restoreAllMocks();
  });

  it('PublicLayout renderiza cabecera mínima, retorno y pie de tranquilidad en /login', async () => {
    renderAppAt('/login');

    expect(await screen.findByLabelText('Zentric - Inicio')).toBeInTheDocument();
    expect(screen.getByText('Volver a la tienda')).toBeInTheDocument();
    expect(screen.getByText(/Compra protegida · Garantía Zentric/)).toBeInTheDocument();
    // Guarda de arquitectura: solo debe existir UN único header institucional en la página
    expect(screen.getAllByRole('banner')).toHaveLength(1);
  });

  it('PublicLayout aplica layout de autenticación sin scroll y un único banner en /acceso-corporativo', async () => {
    renderAppAt('/acceso-corporativo');

    expect(await screen.findByLabelText('Zentric - Inicio')).toBeInTheDocument();
    expect(screen.getByText('Volver a la tienda')).toBeInTheDocument();
    expect(screen.getByText(/Compra protegida · Garantía Zentric/)).toBeInTheDocument();
    // Guarda de arquitectura: cero cabeceras o logos dobles
    expect(screen.getAllByRole('banner')).toHaveLength(1);
  });

  it('PublicHeader renderiza cabecera limpia y retorno a la tienda en rutas públicas', async () => {
    renderAppAt('/health');

    expect(await screen.findByLabelText('Zentric - Inicio')).toBeInTheDocument();
    expect(screen.getByText('Volver a la tienda')).toBeInTheDocument();
  });

  it('AdminLayout se monta en /admin con sidebar y cabecera de Administración Central', async () => {
    authAs(UserRole.Administrator);
    renderAppAt('/admin');

    expect(await screen.findByText('Administración Central')).toBeInTheDocument();
    expect(screen.getAllByText('Panel General').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Directorio de Usuarios')).toBeInTheDocument();
    expect(screen.getByText('Red de Bodegas')).toBeInTheDocument();
    expect(await screen.findByText('Operador Suizo')).toBeInTheDocument();
    expect(screen.getByText('test@zentric.ch')).toBeInTheDocument();
    expect(screen.getByText('Administrador')).toBeInTheDocument();
  });

  it('SellerLayout se monta en /seller con sidebar, cabecera y alternancia móvil', async () => {
    authAs(UserRole.Seller);
    renderAppAt('/seller');

    expect(await screen.findByText('Consola del Vendedor')).toBeInTheDocument();
    expect(screen.getByText('Mis Productos')).toBeInTheDocument();
    expect(screen.getByText('Mi Inventario')).toBeInTheDocument();
    expect(screen.getByText('Cola de Despachos')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Alternar menú lateral'));
    expect(screen.getByRole('presentation')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Cerrar navegación'));
    expect(screen.queryByRole('presentation')).not.toBeInTheDocument();
  });

  it('BuyerLayout se monta en /buyer con navegación horizontal soberana de 64px del comprador', async () => {
    authAs(UserRole.Buyer);
    renderAppAt('/buyer');

    expect(
      await screen.findByLabelText('Zentric Marketplace - Inicio'),
    ).toBeInTheDocument();
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getAllByText('Catálogo').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Carrito').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Mis Pedidos').length).toBeGreaterThanOrEqual(1);
  });

  it('LogisticsLayout se monta en /logistics con cabecera y alternancia móvil', async () => {
    authAs(UserRole.LogisticsOperator);
    renderAppAt('/logistics');

    expect(await screen.findByText('Operaciones Logísticas')).toBeInTheDocument();
    expect(screen.getByText('Inspección de Devoluciones')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Alternar menú lateral'));
    expect(screen.getByRole('presentation')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Cerrar navegación'));
    expect(screen.queryByRole('presentation')).not.toBeInTheDocument();
  });

  it('SupervisorLayout se monta en /supervisor con cabecera y alternancia móvil', async () => {
    authAs(UserRole.Supervisor);
    renderAppAt('/supervisor');

    expect(await screen.findByText('Auditoría y Fiscalización')).toBeInTheDocument();
    expect(screen.getByText('Fiscalización General')).toBeInTheDocument();
    expect(screen.getByText('Libro Mayor Facturas')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Alternar menú lateral'));
    expect(screen.getByRole('presentation')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Cerrar navegación'));
    expect(screen.queryByRole('presentation')).not.toBeInTheDocument();
  });

  it('LayoutHeader ejecuta logout al hacer click en Salir', async () => {
    authAs(UserRole.Administrator);
    renderAppAt('/admin');

    const logoutBtn = await screen.findByLabelText('Cerrar sesión');
    expect(logoutBtn).toBeInTheDocument();

    const clearSpy = vi.spyOn(appServices.session, 'clear');
    fireEvent.click(logoutBtn);
    expect(clearSpy).toHaveBeenCalled();
  });

  it('LayoutSidebar opera en modo drawer móvil con backdrop y botón de cierre dentro del layout', async () => {
    authAs(UserRole.Administrator);
    renderAppAt('/admin');

    // Abre el menú lateral mediante el botón hamburguesa de LayoutHeader
    const menuBtn = await screen.findByLabelText('Alternar menú lateral');
    fireEvent.click(menuBtn);

    // Con el menú abierto, el backdrop móvil se monta
    const backdrop = screen.getByRole('presentation');
    expect(backdrop).toBeInTheDocument();

    // El botón de cierre móvil cierra el drawer
    const closeBtn = screen.getByLabelText('Cerrar navegación');
    fireEvent.click(closeBtn);

    // Al pulsar el botón de cierre, el backdrop se desmonta
    expect(screen.queryByRole('presentation')).not.toBeInTheDocument();
  });

  it('AuthProvider limpia la sesión cuando getCurrentUser responde 401 al restaurar y soporta login/clearExpiredNotice', async () => {
    appServices.session.setAccessToken('expired-jwt-token');
    appServices.session.setRole(UserRole.Administrator);
    const err401 = new ApiError(401, 'Token expirado');
    vi.spyOn(appServices.api, 'getCurrentUser').mockRejectedValue(err401);
    vi.spyOn(appServices.api, 'currentUser').mockRejectedValue(err401);
    vi.spyOn(appServices.api, 'login').mockResolvedValue({
      token: 'new-jwt-token',
      userId: '00000000-0000-0000-0000-000000000001',
      email: 'admin@zentric.com',
      fullName: 'Admin',
      role: UserRole.Administrator,
      expiresAt: '2026-12-31T23:59:59Z',
    });

    render(
      <AuthProvider>
        <AuthHarness />
      </AuthProvider>,
    );

    expect(
      await screen.findByText('Tu sesión ha caducado. Vuelve a entrar.'),
    ).toBeInTheDocument();
    expect(appServices.session.getAccessToken()).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Limpiar Aviso' }));
    expect(screen.getByText('SIN_AVISO')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Login Directo' }));
    await vi.waitFor(() => {
      expect(appServices.session.getAccessToken()).toBeTruthy();
    });
  });

  it('useAuth lanza error descriptivo si se invoca fuera de AuthProvider', () => {
    expect(() => render(<OrphanConsumer />)).toThrow(
      'useAuth() requiere <AuthProvider> en el árbol.',
    );
  });

  it.each([
    { route: '/admin', role: UserRole.Administrator, marker: 'Administración Central' },
    { route: '/seller', role: UserRole.Seller, marker: 'Consola del Vendedor' },
    {
      route: '/logistics',
      role: UserRole.LogisticsOperator,
      marker: 'Operaciones Logísticas',
    },
    {
      route: '/supervisor',
      role: UserRole.Supervisor,
      marker: 'Auditoría y Fiscalización',
    },
    { route: '/buyer/orders', role: UserRole.Buyer, marker: 'Mis Pedidos' },
  ])(
    'redirecciona a /login si se restaura desde bfcache (pageshow persisted) sin sesión en $route',
    async ({ route, role, marker }) => {
      authAs(role);
      renderAppAt(route);

      expect((await screen.findAllByText(marker)).length).toBeGreaterThanOrEqual(1);

      appServices.session.clear();
      const evt = Object.assign(new Event('pageshow'), { persisted: true });
      window.dispatchEvent(evt);

      expect(await screen.findByLabelText('Zentric - Inicio')).toBeInTheDocument();
    },
  );

  it('BuyerLayout muestra insignia de carrito con 1 producto y navega al buscar en cabecera', async () => {
    localStorage.setItem(
      'zentric_guest_cart_v1',
      JSON.stringify([
        {
          variantId: 'var-1',
          productId: 'prod-1',
          productName: 'Mouse Gamer',
          sku: 'MOU-01',
          quantity: 1,
          unitPrice: 120000,
          currency: 'COP',
        },
      ]),
    );
    try {
      renderAppAt('/buyer');
      await screen.findByLabelText('Zentric Marketplace - Inicio');
      const searchInput = document.querySelector(
        'input[type="search"]',
      ) as HTMLInputElement;
      expect(searchInput).not.toBeNull();
      fireEvent.change(searchInput, { target: { value: 'teclado' } });
      fireEvent.keyDown(searchInput, { key: 'Enter', code: 'Enter' });
      await vi.waitFor(() => {
        expect(document.getElementById('nav-cart-badge')?.textContent).toMatch(
          /1\s*producto/i,
        );
      });
    } finally {
      localStorage.removeItem('zentric_guest_cart_v1');
    }
  });

  it('BuyerLayout sincroniza búsqueda con la URL al enviar, limpia ?q= vacío y responde a Ctrl+K', async () => {
    const router = createRouter({
      ...routerOptions,
      history: createMemoryHistory({
        initialEntries: ['/buyer/catalog?q=mouse&page=2'],
      }),
    });
    render(
      <AppQueryClientProvider>
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>
      </AppQueryClientProvider>,
    );
    await screen.findByLabelText('Zentric Marketplace - Inicio');

    const searchInput = document.querySelector(
      'header input[type="search"]',
    ) as HTMLInputElement;
    expect(searchInput).not.toBeNull();
    expect(searchInput.value).toBe('mouse');

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });

    const form = searchInput.closest('form');
    expect(form).not.toBeNull();
    fireEvent.change(searchInput, { target: { value: 'teclado' } });
    if (form) fireEvent.submit(form);

    await vi.waitFor(() => {
      expect(router.state.location.searchStr).toContain('q=teclado');
      expect(router.state.location.searchStr).not.toContain('page=2');
    });

    fireEvent.change(searchInput, { target: { value: '   ' } });
    if (form) fireEvent.submit(form);

    await vi.waitFor(() => {
      expect(router.state.location.searchStr).not.toContain('q=');
    });
  });
});
