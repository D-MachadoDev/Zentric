import '@testing-library/jest-dom/vitest';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { appServices } from '../../../app/providers/appServices';
import { AuthContext, type AuthValue } from '../../../app/providers/authContext';
import {
  type Category,
  type FulfillmentOrder,
  FulfillmentStatus,
  type HttpClient,
  type Invoice,
  InvoiceType,
  type Order,
  type OrderListItem,
  OrderStatus,
  type Product,
  ProductStatus,
  ProductType,
  type UserProfile,
  UserRole,
  WarehouseType,
} from '../../../core';
import {
  clearConversionEvents,
  getConversionEvents,
} from '../../../core/analytics/conversionEvents';
import { ProductCard } from '../components/ProductCard';
import { ProductGallery } from '../components/ProductGallery';
import * as BuyerExports from '../index';
import {
  BuyerCartPage,
  BuyerCatalogPage,
  BuyerOrderDetailPage,
  BuyerOrderPaymentPage,
  BuyerOrdersPage,
  BuyerProductDetailPage,
  BuyerProfilePage,
  RequestReturnPage,
} from '../index';
import {
  addFavorite,
  clearWishlist,
  getWishlistCount,
  isProductFavorite,
  removeFavorite,
  toggleFavorite,
} from '../wishlistStorage';

// Mock de TanStack Router
const mockNavigate = vi.fn();
let mockSearch: Record<string, unknown> = {};
let mockParams: Record<string, string> = {};

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => mockNavigate,
  useSearch: () => mockSearch,
  useParams: () => mockParams,
  Link: ({
    children,
    to,
    params,
    search,
  }: {
    children: React.ReactNode;
    to: string;
    params?: Record<string, string>;
    search?: Record<string, string>;
  }) => (
    <a
      href={to}
      data-testid={`link-to-${to}`}
      data-params={JSON.stringify(params)}
      data-search={JSON.stringify(search)}
    >
      {children}
    </a>
  ),
}));

const defaultAuthValue: AuthValue = {
  session: appServices.session,
  api: appServices.api,
  user: {
    userId: 'buyer-1',
    email: 'comprador@zentric.co',
    fullName: 'Comprador Demo',
    role: UserRole.Buyer,
  },
  accessToken: 'mock-token',
  role: UserRole.Buyer,
  expiredNotice: null,
  login: vi.fn(),
  logout: vi.fn(),
  clearExpiredNotice: vi.fn(),
};

function renderWithClient(ui: React.ReactElement, authOverride?: Partial<AuthValue>) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider value={{ ...defaultAuthValue, ...authOverride }}>
        {ui}
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
}

const mockPhysicalProduct: Product = {
  id: 'prod-1111-1111',
  name: 'Teclado Mecánico Ergonómico',
  description: 'Teclado para desarrolladores con switches silenciosos.',
  price: 150000,
  currency: 'COP',
  vendorId: 'vendor-1',
  type: ProductType.Physical,
  status: ProductStatus.Published,
  variants: [
    { id: 'var-1111-1111', sku: 'KB-ERG-01', canBeSold: true },
    { id: 'var-1111-2222', sku: 'KB-ERG-02', canBeSold: false },
  ],
  createdAt: new Date().toISOString(),
};

const mockDigitalProduct: Product = {
  id: 'prod-2222-2222',
  name: 'Licencia Software Cloud',
  description: 'Suscripción anual a plataforma de computación distribuida.',
  price: 320000,
  currency: 'COP',
  vendorId: 'vendor-2',
  type: ProductType.Digital,
  status: ProductStatus.Published,
  variants: [{ id: 'var-2222-1111', sku: 'LIC-CLOUD-01', canBeSold: true }],
  createdAt: new Date().toISOString(),
};

/** Categorías reales que expone `GET api/catalog/categories` (S1). */
const mockCategories: Category[] = [
  { id: 'perifericos', name: 'Periféricos & Teclados', productCount: 8 },
  { id: 'software', name: 'Software & Licencias Cloud', productCount: 3 },
];

/**
 * Destacados del hero (S2) con nombres propios: así una aserción de texto en el
 * mosaico nunca se confunde con la grilla del catálogo.
 */
const mockHeroProducts: Product[] = Array.from({ length: 6 }).map((_, index) => ({
  ...mockPhysicalProduct,
  imageUrl: 'https://example.test/product.jpg',
  id: `hero-prod-${index + 1}`,
  name: `Destacado Alfa ${index + 1}`,
  price: 1200000 + index,
}));

/** Chrome del catálogo (categorías + hero) servido por el adaptador real. */
function mockCatalogChrome() {
  vi.spyOn(appServices.api, 'listCategories').mockResolvedValue(mockCategories);
  vi.spyOn(appServices.api, 'listHeroProducts').mockResolvedValue(mockHeroProducts);
}

/**
 * Adaptador paginado que respeta los parámetros del servidor.
 *
 * S3: `search`, `type` y `category` se resuelven sobre el catálogo COMPLETO,
 * nunca sobre la página activa en el cliente.
 */
function mockPagedFromFixtures(fixtures: Product[]) {
  return vi
    .spyOn(appServices.api, 'listProductsPaged')
    .mockImplementation(async (params, _signal) => {
      const term = params?.search?.trim().toLowerCase() ?? '';
      const matches = fixtures.filter((product) => {
        if (params?.type && product.type !== params.type) return false;
        if (
          params?.category &&
          product.category?.toLowerCase() !== params.category.toLowerCase()
        ) {
          return false;
        }
        if (term !== '') {
          const inName = product.name.toLowerCase().includes(term);
          const inDescription = (product.description ?? '').toLowerCase().includes(term);
          if (!inName && !inDescription) return false;
        }
        return true;
      });

      const page = params?.page ?? 1;
      const size = params?.size ?? 12;
      const start = (page - 1) * size;
      const items = matches.slice(start, start + size);
      const totalPages = Math.ceil(matches.length / size) || 1;

      return {
        items,
        page,
        size,
        totalItems: matches.length,
        totalPages,
      };
    });
}

const mockCartOrder: OrderListItem = {
  id: 'cart-order-1',
  status: OrderStatus.Cart,
  currency: 'COP',
  totalAmount: 150000,
  itemCount: 1,
  items: [
    {
      id: 'item-1',
      variantId: 'var-1111-1111',
      quantity: 1,
      unitPrice: 150000,
      totalPrice: 150000,
    },
  ],
  buyerId: 'buyer-1',
  createdAt: new Date().toISOString(),
};

const mockDeliveredOrder: Order = {
  id: 'order-del-1',
  buyerId: 'buyer-1',
  status: OrderStatus.Delivered,
  totalAmount: 300000,
  currency: 'COP',
  items: [
    {
      id: 'item-del-1',
      variantId: 'var-1111-1111',
      productName: 'Monitor Gamer 27" Curvo 165Hz',
      sku: 'MON-GM-27-165',
      quantity: 2,
      unitPrice: 150000,
      totalPrice: 300000,
    },
  ],
  createdAt: new Date().toISOString(),
};

const mockPendingPaymentOrder: OrderListItem = {
  id: 'order-pending-1',
  status: OrderStatus.PendingPayment,
  currency: 'COP',
  totalAmount: 150000,
  itemCount: 1,
  items: [
    {
      id: 'item-pen-1',
      variantId: 'var-1111-1111',
      quantity: 1,
      unitPrice: 150000,
      totalPrice: 150000,
    },
  ],
  buyerId: 'buyer-1',
  createdAt: new Date().toISOString(),
};

const mockSnapshotOrder: Order = {
  id: 'order-snap-100',
  buyerId: 'buyer-1',
  status: OrderStatus.PendingPayment,
  totalAmount: 450000,
  currency: 'COP',
  expiresAt: new Date(Date.now() + 300 * 1000).toISOString(),
  items: [
    {
      id: 'item-snap-1',
      variantId: 'var-snap-1111',
      quantity: 1,
      unitPrice: 450000,
      totalPrice: 450000,
      productName: 'Monitor Gamer 27" Curvo 165Hz',
      sku: 'MON-GM-27-165',
      imageUrl: 'https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?w=500',
      vendorName: 'TechStore Colombia',
    },
  ],
  createdAt: new Date().toISOString(),
};

const mockSnapshotOrderListItem: OrderListItem = {
  id: 'order-snap-100',
  buyerId: 'buyer-1',
  status: OrderStatus.PendingPayment,
  totalAmount: 450000,
  currency: 'COP',
  itemCount: 1,
  expiresAt: new Date(Date.now() + 300 * 1000).toISOString(),
  items: mockSnapshotOrder.items,
  createdAt: new Date().toISOString(),
};

describe('Módulo del Comprador', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
    mockSearch = {};
    mockParams = {};
  });

  it('exporta todos los componentes requeridos desde el barril index', () => {
    expect(BuyerExports.BuyerCatalogPage).toBeDefined();
    expect(BuyerExports.BuyerProductDetailPage).toBeDefined();
    expect(BuyerExports.BuyerCartPage).toBeDefined();
    expect(BuyerExports.BuyerOrdersPage).toBeDefined();
    expect(BuyerExports.BuyerOrderDetailPage).toBeDefined();
    expect(BuyerExports.BuyerOrderPaymentPage).toBeDefined();
    expect(BuyerExports.RequestReturnPage).toBeDefined();
    expect(BuyerExports.BuyerProfilePage).toBeDefined();
  });

  describe('BuyerCatalogPage', () => {
    beforeEach(() => {
      // El catálogo lee categorías reales y destacados reales en cada render.
      mockCatalogChrome();
    });

    it('conserva resultados y foco ante un fallo de actualización y permite reintentar', async () => {
      const list = mockPagedFromFixtures([mockPhysicalProduct]);
      renderWithClient(<BuyerCatalogPage />);
      await screen.findByText(mockPhysicalProduct.name);
      const button = screen.getByRole('button', { name: 'Actualizar' });
      let fail: () => void = () => {
        throw new Error('Missing request');
      };
      list.mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            fail = () => reject(new Error('Failed to fetch'));
          }),
      );
      button.focus();
      fireEvent.click(button);
      fireEvent.click(button);
      expect(await screen.findByText('Actualizando…')).toBeInTheDocument();
      expect(list).toHaveBeenCalledTimes(2);
      fail();
      await screen.findByText(/No se pudo actualizar/);
      expect(screen.getByText(mockPhysicalProduct.name)).toBeInTheDocument();
      expect(button).toHaveFocus();
      fireEvent.click(button);
      await screen.findByText('Catálogo actualizado');
      expect(button).toHaveFocus();
    });

    it('mantiene los filtros disponibles y muestra una página de carga sin anuncios por pieza', async () => {
      let release = () => {};
      const hold = new Promise<void>((resolve) => {
        release = resolve;
      });
      const list = mockPagedFromFixtures([mockPhysicalProduct, mockDigitalProduct]);
      list.mockImplementationOnce(async () => {
        await hold;
        return {
          items: [mockPhysicalProduct],
          totalItems: 1,
          totalPages: 1,
          page: 1,
          size: 12,
        };
      });
      renderWithClient(<BuyerCatalogPage />);
      expect(
        document.querySelectorAll('#catalogo .grid[aria-busy=true] > div'),
      ).toHaveLength(12);
      expect(screen.queryAllByRole('status').length).toBeLessThanOrEqual(1);
      fireEvent.click(screen.getByRole('button', { name: 'Digitales' }));
      await screen.findByText(mockDigitalProduct.name);
      release();
      await list.mock.results[0]?.value;
      expect(screen.queryByText(mockPhysicalProduct.name)).not.toBeInTheDocument();
      expect(screen.getByText(mockDigitalProduct.name)).toBeInTheDocument();
    });

    it('restaura destacados al volver a Todos y no desplaza al repetirlo', async () => {
      mockPagedFromFixtures([mockPhysicalProduct]);
      renderWithClient(<BuyerCatalogPage />);
      await screen.findByText('Destacados');
      const all = screen.getByRole('button', { name: 'Todos' });
      const frame = vi.spyOn(window, 'requestAnimationFrame');
      try {
        for (const name of ['Físicos', 'Digitales']) {
          fireEvent.click(screen.getByRole('button', { name }));
          expect(screen.queryByText('Destacados')).toBeNull();
          all.focus();
          frame.mockClear();
          fireEvent.click(all);
          expect(screen.getByText('Destacados')).toBeInTheDocument();
          expect(all).toHaveFocus();
          expect(frame).toHaveBeenCalled();
          frame.mockClear();
          fireEvent.click(all);
          expect(frame).not.toHaveBeenCalled();
        }
      } finally {
        frame.mockRestore();
      }
    });

    it('reinicia la URL al filtrar desde la segunda página', async () => {
      mockSearch = { page: 2, q: 'Teclado' };
      mockPagedFromFixtures([mockPhysicalProduct]);
      renderWithClient(<BuyerCatalogPage />);
      fireEvent.click(screen.getByRole('button', { name: 'Físicos' }));
      await screen.findByText(mockPhysicalProduct.name);
      expect(mockNavigate).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: { q: 'Teclado' }, resetScroll: false }),
      );
    });

    it('normaliza una búsqueda numérica sin perder el encabezado', async () => {
      mockSearch = { q: 42 };
      const listSpy = mockPagedFromFixtures([]);
      renderWithClient(<BuyerCatalogPage />);
      expect(
        screen.getByRole('heading', { level: 1, name: 'Catálogo de Productos' }),
      ).toBeInTheDocument();
      await waitFor(() =>
        expect(listSpy).toHaveBeenCalledWith(
          expect.objectContaining({ search: '42' }),
          expect.anything(),
        ),
      );
    });

    it('renderiza el catálogo de productos con paginación y filtros', async () => {
      vi.spyOn(appServices.api, 'listProductsPaged').mockResolvedValue({
        items: [mockPhysicalProduct, mockDigitalProduct],
        page: 1,
        size: 12,
        totalItems: 2,
        totalPages: 1,
      });

      renderWithClient(<BuyerCatalogPage />);

      expect(await screen.findByText('Teclado Mecánico Ergonómico')).toBeInTheDocument();
      expect(
        screen.getByRole('heading', { level: 1, name: 'Catálogo de Productos' }),
      ).toBeInTheDocument();
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
      expect(screen.getByText('Licencia Software Cloud')).toBeInTheDocument();
      expect(screen.getByText('Físico')).toBeInTheDocument();
      expect(screen.getByText('Digital')).toBeInTheDocument();
    });

    it('envía la búsqueda y el tipo al backend y refleja el resultado real (S3)', async () => {
      const listSpy = mockPagedFromFixtures([mockPhysicalProduct, mockDigitalProduct]);

      mockSearch = { q: 'Licencia' };
      const view = renderWithClient(<BuyerCatalogPage />);
      expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
      expect(screen.getByText('«Licencia»')).toBeInTheDocument();

      await waitFor(() => {
        expect(listSpy).toHaveBeenCalledWith(
          expect.objectContaining({ search: 'Licencia', page: 1 }),
          expect.anything(),
        );
      });
      await waitFor(() => {
        expect(screen.queryByText('Teclado Mecánico Ergonómico')).not.toBeInTheDocument();
      });
      expect(screen.getByText('Licencia Software Cloud')).toBeInTheDocument();

      // Filtrar por Físicos
      mockSearch = {};
      view.unmount();
      renderWithClient(<BuyerCatalogPage />);
      fireEvent.click(screen.getByRole('button', { name: 'Físicos' }));

      await waitFor(() => {
        expect(listSpy).toHaveBeenCalledWith(
          expect.objectContaining({ type: ProductType.Physical, page: 1 }),
          expect.anything(),
        );
      });
      await waitFor(() => {
        expect(screen.getByText('Teclado Mecánico Ergonómico')).toBeInTheDocument();
      });
      expect(screen.queryByText('Licencia Software Cloud')).not.toBeInTheDocument();

      // Filtrar por Digitales
      fireEvent.click(screen.getByRole('button', { name: 'Digitales' }));
      await waitFor(() => {
        expect(listSpy).toHaveBeenCalledWith(
          expect.objectContaining({ type: ProductType.Digital }),
          expect.anything(),
        );
      });
      await waitFor(() => {
        expect(screen.queryByText('Teclado Mecánico Ergonómico')).not.toBeInTheDocument();
      });
      expect(screen.getByText('Licencia Software Cloud')).toBeInTheDocument();

      // Filtrar por Todos (sin filtro de tipo)
      fireEvent.click(screen.getByRole('button', { name: 'Todos' }));
      await waitFor(() => {
        expect(listSpy).toHaveBeenCalledWith(
          expect.objectContaining({ type: undefined }),
          expect.anything(),
        );
      });
      await waitFor(() => {
        expect(screen.getByText('Teclado Mecánico Ergonómico')).toBeInTheDocument();
      });
      expect(screen.getByText('Licencia Software Cloud')).toBeInTheDocument();
    });

    it('muestra estado vacío si no hay productos y permite limpiar filtros', async () => {
      vi.spyOn(appServices.api, 'listProductsPaged').mockResolvedValue({
        items: [],
        page: 1,
        size: 12,
        totalItems: 0,
        totalPages: 0,
      });

      mockSearch = { q: 'algo_que_no_existe' };
      renderWithClient(<BuyerCatalogPage />);

      expect(await screen.findByText(/No se encontraron productos/i)).toBeInTheDocument();
      expect(screen.getByText('«algo_que_no_existe»')).toBeInTheDocument();

      const clearBtn = await screen.findByRole('button', { name: /Limpiar filtros/i });
      fireEvent.click(clearBtn);
      expect(mockNavigate).toHaveBeenCalledWith(expect.objectContaining({ search: {} }));
    });

    it('muestra alerta de error si falla la consulta y permite refrescar', async () => {
      const listSpy = vi
        .spyOn(appServices.api, 'listProductsPaged')
        .mockRejectedValue(new Error('Fallo de red en catálogo'));

      renderWithClient(<BuyerCatalogPage />);

      expect(await screen.findByText('Error al cargar el catálogo')).toBeInTheDocument();
      expect(screen.queryByText(/Fallo de red en catálogo/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/0 productos publicados/i)).not.toBeInTheDocument();

      // Probar botón de refrescar
      listSpy.mockResolvedValueOnce({
        items: [mockPhysicalProduct],
        page: 1,
        size: 12,
        totalItems: 1,
        totalPages: 1,
      });

      const refreshBtn = screen.getByRole('button', { name: /Refrescar/i });
      fireEvent.click(refreshBtn);
      expect(await screen.findByText(mockPhysicalProduct.name)).toBeInTheDocument();
      expect(refreshBtn).toBeInTheDocument();
    });

    it('permite paginar hacia adelante y hacia atrás cuando totalPages > 1', async () => {
      vi.spyOn(appServices.api, 'listProductsPaged').mockResolvedValue({
        items: [mockPhysicalProduct],
        page: 1,
        size: 12,
        totalItems: 25,
        totalPages: 3,
      });

      renderWithClient(<BuyerCatalogPage />);
      expect(await screen.findByText('Teclado Mecánico Ergonómico')).toBeInTheDocument();

      const nextBtn = screen.getByRole('button', { name: /Siguiente/i });
      expect(nextBtn).toBeEnabled();
      fireEvent.click(nextBtn);

      const prevBtn = await screen.findByRole('button', { name: /Anterior/i });
      expect(prevBtn).toBeEnabled();
      fireEvent.click(prevBtn);
    });

    it('renderiza los chips de categoría desde el backend con su conteo (S1)', async () => {
      mockPagedFromFixtures([mockPhysicalProduct]);

      renderWithClient(<BuyerCatalogPage />);

      // Esperar a que las categorías terminen de cargar (aria-busy=false)
      const chipGroup = await screen.findByRole('group', {
        name: 'Categorías de productos',
      });
      await waitFor(() => expect(chipGroup).not.toHaveAttribute('aria-busy', 'true'));

      // Los botones incluyen el conteo: "Periféricos & Teclados, 8 productos"
      expect(
        within(chipGroup).getByRole('button', {
          name: /Periféricos & Teclados, 8 productos/,
        }),
      ).toBeInTheDocument();
      expect(
        within(chipGroup).getByRole('button', {
          name: /Software & Licencias Cloud, 3 productos/,
        }),
      ).toBeInTheDocument();
      expect(
        within(chipGroup).getByRole('button', { name: 'Todas las categorías' }),
      ).toBeInTheDocument();
      // Nunca se inventan categorías fuera del backend
      expect(within(chipGroup).queryAllByRole('button')).toHaveLength(3);
    });

    it('no inventa categorías cuando el backend no devuelve ninguna (S1)', async () => {
      vi.spyOn(appServices.api, 'listCategories').mockResolvedValue([]);
      mockPagedFromFixtures([mockPhysicalProduct]);

      renderWithClient(<BuyerCatalogPage />);

      const chipGroup = await screen.findByRole('group', {
        name: 'Categorías de productos',
      });
      await waitFor(() => {
        expect(within(chipGroup).queryAllByRole('button')).toHaveLength(1);
      });

      expect(
        within(chipGroup).getByRole('button', { name: 'Todas las categorías' }),
      ).toBeInTheDocument();
      expect(screen.getByText(/Aún no hay categorías publicadas/i)).toBeInTheDocument();
    });

    it('con sesión activa no cae al historial local si el backend falla (S6)', async () => {
      const tokenSpy = vi
        .spyOn(appServices.session, 'getAccessToken')
        .mockReturnValue('token-de-prueba');
      sessionStorage.setItem(
        'zentric_recently_viewed_products',
        JSON.stringify([mockDigitalProduct]),
      );
      vi.spyOn(appServices.api, 'getRecentlyViewed').mockRejectedValue(
        new Error('servidor no disponible'),
      );
      mockPagedFromFixtures([mockPhysicalProduct]);

      renderWithClient(<BuyerCatalogPage />);

      const rail = await screen.findByRole('region', {
        name: 'Vistos Recientemente por Ti',
      });
      expect(
        await within(rail).findByText('No pudimos cargar tu historial'),
      ).toBeInTheDocument();
      expect(within(rail).queryByText(mockDigitalProduct.name)).not.toBeInTheDocument();

      sessionStorage.clear();
      tokenSpy.mockRestore();
    });

    it('informa el error de categorías y permite reintentar (S1)', async () => {
      const categoriesSpy = vi
        .spyOn(appServices.api, 'listCategories')
        .mockRejectedValue(new Error('Catálogo de categorías no disponible'));
      mockPagedFromFixtures([mockPhysicalProduct]);

      renderWithClient(<BuyerCatalogPage />);

      expect(
        await screen.findByText('No pudimos cargar las categorías'),
      ).toBeInTheDocument();

      categoriesSpy.mockResolvedValueOnce(mockCategories);
      fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

      const chipGroup = screen.getByRole('group', { name: 'Categorías de productos' });
      await waitFor(() => {
        expect(
          within(chipGroup).getByRole('button', {
            name: /Periféricos & Teclados, 8 productos/,
          }),
        ).toBeInTheDocument();
      });
      expect(
        screen.queryByText('No pudimos cargar las categorías'),
      ).not.toBeInTheDocument();
    });

    it('scrolls to the updated catalog after the hero disappears', async () => {
      mockPagedFromFixtures([mockPhysicalProduct]);
      let frame: FrameRequestCallback | undefined;
      const raf = vi
        .spyOn(window, 'requestAnimationFrame')
        .mockImplementation((callback) => {
          frame = callback;
          return 1;
        });
      const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
      try {
        renderWithClient(<BuyerCatalogPage />);
        await screen.findByRole('region', { name: 'Referencias Destacadas' });
        const catalog = document.getElementById('catalogo');
        expect(catalog).not.toBeNull();
        if (!catalog) throw new Error('Catalog missing');
        vi.spyOn(catalog, 'getBoundingClientRect').mockReturnValue({
          top: 240,
        } as DOMRect);
        fireEvent.click(
          screen.getByRole('button', { name: /Periféricos & Teclados, 8 productos/ }),
        );
        expect(
          screen.queryByRole('region', { name: 'Referencias Destacadas' }),
        ).not.toBeInTheDocument();
        expect(scroll).not.toHaveBeenCalled();
        expect(frame).toBeDefined();
        act(() => frame?.(0));
        expect(scroll).toHaveBeenCalledWith(expect.objectContaining({ top: 228 }));
      } finally {
        raf.mockRestore();
        scroll.mockRestore();
      }
    });

    it('filtra productos por la categoría real elegida en el chip (S1)', async () => {
      const listSpy = mockPagedFromFixtures([mockPhysicalProduct]);

      renderWithClient(<BuyerCatalogPage />);
      expect(await screen.findByText('Teclado Mecánico Ergonómico')).toBeInTheDocument();
      expect(listSpy).toHaveBeenCalledWith(
        expect.objectContaining({ category: undefined }),
        expect.anything(),
      );

      fireEvent.click(
        screen.getByRole('button', { name: /Periféricos & Teclados, 8 productos/ }),
      );

      await waitFor(() => {
        expect(listSpy).toHaveBeenCalledWith(
          expect.objectContaining({ category: 'perifericos', page: 1 }),
          expect.anything(),
        );
      });
      expect(mockNavigate).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: { cat: 'perifericos' } }),
      );

      // Volver a "Todas las categorías"
      fireEvent.click(screen.getByRole('button', { name: 'Todas las categorías' }));

      await waitFor(() => {
        expect(listSpy).toHaveBeenCalledWith(
          expect.objectContaining({ category: undefined, page: 1 }),
          expect.anything(),
        );
      });
      expect(mockNavigate).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: {} }),
      );
    });

    it('envía el orden elegido al backend y reinicia la página (S3)', async () => {
      const listSpy = mockPagedFromFixtures([mockPhysicalProduct, mockDigitalProduct]);

      renderWithClient(<BuyerCatalogPage />);
      await screen.findByText('Teclado Mecánico Ergonómico');

      fireEvent.change(screen.getByLabelText('Ordenar por'), {
        target: { value: 'price-asc' },
      });
      await waitFor(() => {
        expect(listSpy).toHaveBeenCalledWith(
          expect.objectContaining({ sort: 'price-asc', page: 1 }),
          expect.anything(),
        );
      });

      fireEvent.change(screen.getByLabelText('Ordenar por'), {
        target: { value: 'price-desc' },
      });
      await waitFor(() => {
        expect(listSpy).toHaveBeenCalledWith(
          expect.objectContaining({ sort: 'price-desc', page: 1 }),
          expect.anything(),
        );
      });
    });

    it('sincroniza la página elegida con el URL (?page=) y la pide al backend (S3)', async () => {
      // Crear 25 productos fixture para tener 3 páginas (pageSize=12)
      const manyProducts = Array.from({ length: 25 }, (_, i) => ({
        ...mockPhysicalProduct,
        id: `prod-${i + 1}`,
        name: `Producto ${i + 1}`,
      }));
      mockCatalogChrome();
      const listSpy = mockPagedFromFixtures(manyProducts);

      renderWithClient(<BuyerCatalogPage />);

      // Esperar a que la paginación se renderice (confirma que la query respondió con totalPages > 1)
      await screen.findByRole('navigation', { name: 'Paginación del catálogo' });

      // Verificar que los botones de paginación existen en la renderización inicial
      expect(
        screen.getByRole('button', { name: 'Ir a la página 1' }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Ir a la página 2' }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Ir a la página 3' }),
      ).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Ir a la página 3' }));

      await waitFor(() => {
        expect(listSpy).toHaveBeenCalledWith(
          expect.objectContaining({ page: 3 }),
          expect.anything(),
        );
        expect(mockNavigate).toHaveBeenLastCalledWith(
          expect.objectContaining({ search: { page: 3 } }),
        );
      });

      // Esperar a que el botón de página 3 tenga aria-current="page" (re-render completado)
      await screen.findByRole('button', { name: 'Ir a la página 3' });
      expect(screen.getByRole('button', { name: 'Ir a la página 3' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      expect(
        screen.getByRole('navigation', { name: 'Paginación del catálogo' }),
      ).toBeInTheDocument();

      // Volver a la primera página limpia el parámetro del URL
      fireEvent.click(screen.getByRole('button', { name: 'Ir a la página 1' }));

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenLastCalledWith(
          expect.objectContaining({ search: {} }),
        );
        expect(listSpy).toHaveBeenCalledWith(
          expect.objectContaining({ page: 1 }),
          expect.anything(),
        );
      });
    });

    it('compone el hero con productos reales y enlaza a su ficha (S2)', async () => {
      mockPagedFromFixtures([mockPhysicalProduct]);

      renderWithClient(<BuyerCatalogPage />);

      expect(await screen.findByText('Destacado Alfa 1')).toBeInTheDocument();
      expect(screen.getByText('Destacado Alfa 5')).toBeVisible();
      expect(screen.getByRole('img', { name: 'Destacado Alfa 1' })).toBeInTheDocument();

      // El precio del destacado es el real del backend, en cifras mono
      const heroLink = screen.getByRole('link', { name: /Destacado Alfa 1/ });
      expect(heroLink).toHaveAttribute(
        'data-params',
        JSON.stringify({ productId: 'hero-prod-1' }),
      );
      expect(heroLink).toHaveTextContent(/1[.,]200[.,]000/);
      // No hay ninguna URL de imagen cableada: la foto sale del producto real
      expect(screen.getByRole('img', { name: 'Destacado Alfa 1' })).toHaveAttribute(
        'src',
        expect.stringContaining('http'),
      );
    });

    it('no muestra imágenes inventadas si fallan los destacados del hero (S2)', async () => {
      vi.spyOn(appServices.api, 'listHeroProducts').mockRejectedValue(
        new Error('Destacados no disponibles'),
      );
      mockPagedFromFixtures([mockPhysicalProduct]);

      renderWithClient(<BuyerCatalogPage />);

      expect(
        await screen.findByText('No pudimos cargar los productos destacados'),
      ).toBeInTheDocument();
      expect(screen.queryByAltText(/Destacado Alfa/)).not.toBeInTheDocument();
      // El catálogo completo sigue disponible para el comprador
      expect(await screen.findByText('Teclado Mecánico Ergonómico')).toBeInTheDocument();
    });

    it('muestra aviso progresivo de conexión solo cuando la carga inicial supera 3 segundos', async () => {
      vi.useFakeTimers();
      try {
        vi.spyOn(appServices.api, 'listProductsPaged').mockImplementation(
          () => new Promise(() => {}),
        );

        renderWithClient(<BuyerCatalogPage />);

        expect(screen.queryByText(/Conectando con el servidor/i)).not.toBeInTheDocument();

        await act(async () => {
          vi.advanceTimersByTime(3000);
        });

        expect(screen.getByText(/Conectando con el servidor/i)).toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('BuyerProductDetailPage', () => {
    it('renderiza la ficha técnica con Split-Frame 60%/40% y selector de variantes', async () => {
      mockParams = { productId: mockPhysicalProduct.id };
      vi.spyOn(appServices.api, 'getProductById').mockResolvedValue(mockPhysicalProduct);
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([]);

      renderWithClient(<BuyerProductDetailPage />);

      expect(await screen.findByText('Teclado Mecánico Ergonómico')).toBeInTheDocument();
      expect(screen.getByText(/Switches silenciosos/i)).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: /Opción 1/i })).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: /Opción 2/i })).toBeInTheDocument();
      expect(screen.getByText('Disponible')).toBeInTheDocument();
      expect(screen.getByText('No disponible')).toBeInTheDocument();
    });

    it('permite incrementar y decrementar la cantidad a comprar', async () => {
      mockParams = { productId: mockPhysicalProduct.id };
      vi.spyOn(appServices.api, 'getProductById').mockResolvedValue(mockPhysicalProduct);
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([]);

      renderWithClient(<BuyerProductDetailPage />);
      await screen.findByText('Teclado Mecánico Ergonómico');

      const incBtn = screen.getByRole('button', { name: '+' });
      fireEvent.click(incBtn);
      expect(screen.getByText('2')).toBeInTheDocument();

      const decBtn = screen.getByRole('button', { name: '-' });
      fireEvent.click(decBtn);
      expect(screen.getByText('1')).toBeInTheDocument();
    });

    it('crea un nuevo carrito si no existe y agrega el ítem', async () => {
      mockParams = { productId: mockPhysicalProduct.id };
      vi.spyOn(appServices.api, 'getProductById').mockResolvedValue(mockPhysicalProduct);
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([]);
      const createCartSpy = vi
        .spyOn(appServices.api, 'createCart')
        .mockResolvedValue('new-cart-id');
      const addCartItemSpy = vi.spyOn(appServices.api, 'addCartItem').mockResolvedValue();

      renderWithClient(<BuyerProductDetailPage />);
      await screen.findByText('Teclado Mecánico Ergonómico');

      const addButton = screen.getByRole('button', { name: /Agregar al Carrito/i });
      fireEvent.click(addButton);

      await waitFor(() => {
        expect(createCartSpy).toHaveBeenCalled();
        expect(addCartItemSpy).toHaveBeenCalledWith({
          orderId: 'new-cart-id',
          variantId: 'var-1111-1111',
          quantity: 1,
        });
      });
    });

    it('agrega al carrito existente con reserva de stock al presionar el botón primario', async () => {
      mockParams = { productId: mockPhysicalProduct.id };
      vi.spyOn(appServices.api, 'getProductById').mockResolvedValue(mockPhysicalProduct);
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([mockCartOrder]);
      const addCartItemSpy = vi.spyOn(appServices.api, 'addCartItem').mockResolvedValue();

      renderWithClient(<BuyerProductDetailPage />);
      await screen.findByText('Teclado Mecánico Ergonómico');

      const addButton = screen.getByRole('button', { name: /Agregar al Carrito/i });
      fireEvent.click(addButton);

      await waitFor(() => {
        expect(addCartItemSpy).toHaveBeenCalledWith({
          orderId: mockCartOrder.id,
          variantId: 'var-1111-1111',
          quantity: 1,
        });
      });

      expect(
        await screen.findByText(/agregada\(s\) al carrito con reserva de stock/i),
      ).toBeInTheDocument();
    });

    it('muestra mensaje de error si falla la adición al carrito', async () => {
      mockParams = { productId: mockPhysicalProduct.id };
      vi.spyOn(appServices.api, 'getProductById').mockResolvedValue(mockPhysicalProduct);
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([mockCartOrder]);
      vi.spyOn(appServices.api, 'addCartItem').mockRejectedValue(
        new Error('Inventario agotado en bodega'),
      );

      renderWithClient(<BuyerProductDetailPage />);
      await screen.findByText('Teclado Mecánico Ergonómico');

      const addButton = screen.getByRole('button', { name: /Agregar al Carrito/i });
      fireEvent.click(addButton);

      expect(
        await screen.findByText(/Inventario agotado en bodega/i),
      ).toBeInTheDocument();
    });

    it('deshabilita la compra si se selecciona una variante agotada (canBeSold=false)', async () => {
      mockParams = { productId: mockPhysicalProduct.id };
      vi.spyOn(appServices.api, 'getProductById').mockResolvedValue(mockPhysicalProduct);
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([]);

      renderWithClient(<BuyerProductDetailPage />);
      await screen.findByText('Teclado Mecánico Ergonómico');

      // Seleccionar la segunda variante que está agotada
      fireEvent.click(screen.getByRole('radio', { name: /Opción 2/i }));

      expect(screen.getByRole('button', { name: /Agregar al Carrito/i })).toBeDisabled();
      expect(screen.getByRole('button', { name: /Comprar Ahora/i })).toBeDisabled();
    });

    it('muestra alerta de error si el producto no existe o falla la consulta y soporta producto Digital sin descripción', async () => {
      mockParams = { productId: 'invalid-id' };
      vi.spyOn(appServices.api, 'getProductById').mockRejectedValueOnce(
        new Error('Producto no encontrado'),
      );

      const { unmount } = renderWithClient(<BuyerProductDetailPage />);

      expect(await screen.findByText('Error al cargar el producto')).toBeInTheDocument();
      expect(screen.getByText(/Producto no encontrado/i)).toBeInTheDocument();

      unmount();
      vi.spyOn(appServices.api, 'getProductById').mockResolvedValueOnce({
        ...mockPhysicalProduct,
        type: ProductType.Digital,
        description: '',
      });
      renderWithClient(<BuyerProductDetailPage />);
      expect(await screen.findByText('Producto digital')).toBeInTheDocument();
      expect(
        screen.getByText('Sin descripción detallada provista por el vendedor.'),
      ).toBeInTheDocument();
    });

    it('muestra el collage de fotos y cambia la imagen activa desde las miniaturas (S1)', async () => {
      mockParams = { productId: mockPhysicalProduct.id };
      vi.spyOn(appServices.api, 'getProductById').mockResolvedValue({
        ...mockPhysicalProduct,
        imageUrls: [
          'https://pics.test/a.jpg',
          'https://pics.test/b.jpg',
          'https://pics.test/c.jpg',
        ],
      });
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([]);

      renderWithClient(<BuyerProductDetailPage />);
      await screen.findByText('Teclado Mecánico Ergonómico');

      const thumbs = screen.getAllByRole('button', { name: /Ver foto/i });
      expect(thumbs).toHaveLength(3);
      expect(
        screen.getByRole('img', { name: 'Teclado Mecánico Ergonómico' }),
      ).toHaveAttribute('src', 'https://pics.test/a.jpg');

      fireEvent.click(thumbs[1]!);
      expect(
        screen.getByRole('img', { name: 'Teclado Mecánico Ergonómico' }),
      ).toHaveAttribute('src', 'https://pics.test/b.jpg');
    });

    it('no expone el SKU crudo en la ficha del comprador (S2)', async () => {
      mockParams = { productId: mockPhysicalProduct.id };
      vi.spyOn(appServices.api, 'getProductById').mockResolvedValue(mockPhysicalProduct);
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([]);

      renderWithClient(<BuyerProductDetailPage />);
      await screen.findByText('Teclado Mecánico Ergonómico');

      expect(screen.queryByText(/KB-ERG-01/)).not.toBeInTheDocument();
      expect(screen.queryByText(/KB-ERG-02/)).not.toBeInTheDocument();
    });

    it('permite abrir el modal de calificación, enviar reseña conectando la mutación y refrescar el promedio', async () => {
      mockParams = { productId: mockPhysicalProduct.id };
      vi.spyOn(appServices.api, 'getProductById').mockResolvedValue(mockPhysicalProduct);
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([]);

      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(JSON.stringify({ rating: 5, averageRating: 5.0, reviewsCount: 1 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

      renderWithClient(<BuyerProductDetailPage />);
      await screen.findByText('Teclado Mecánico Ergonómico');

      // Click en botón para calificar producto (scroll suave a la sección inline)
      const rateBtn = screen.getByRole('button', { name: /Calificar producto/i });
      fireEvent.click(rateBtn);

      // La sección de calificación inline está disponible y visible
      expect(await screen.findByText('Calificar Producto')).toBeInTheDocument();

      // Seleccionar 5 estrellas
      const star5 = screen.getByRole('button', { name: '5 estrellas' });
      fireEvent.click(star5);

      // Redactar reseña
      const textarea = screen.getByPlaceholderText(/rendimiento/i);
      fireEvent.change(textarea, {
        target: { value: 'Excelente teclado ergonómico, gran calidad de materiales.' },
      });

      // Enviar reseña
      const submitBtn = screen.getByRole('button', { name: /Publicar Reseña/i });
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(fetchSpy).toHaveBeenCalledWith(
          expect.stringContaining(`/api/products/${mockPhysicalProduct.id}/reviews`),
          expect.objectContaining({
            method: 'POST',
            body: expect.stringContaining('"rating":5'),
          }),
        );
      });

      expect(
        await screen.findByText(/¡Gracias por tu reseña \(5★\)!/i),
      ).toBeInTheDocument();
      fetchSpy.mockRestore();
    });

    it('focuses the reviews section and respects reduced motion when rating', async () => {
      mockParams = { productId: mockPhysicalProduct.id };
      vi.spyOn(appServices.api, 'getProductById').mockResolvedValue({
        ...mockPhysicalProduct,
        averageRating: 4,
      });
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([]);
      renderWithClient(<BuyerProductDetailPage />);
      await screen.findByText('Teclado Mecánico Ergonómico');

      const section = screen.getByRole('region', { name: /Reseñas/i });
      const scrollIntoView = vi.fn();
      section.scrollIntoView = scrollIntoView;
      const rateButton = screen.getByRole('button', { name: /Calificar producto/i });
      try {
        vi.stubGlobal(
          'matchMedia',
          vi.fn(() => ({ matches: true })),
        );
        fireEvent.click(rateButton);
        expect(section).toHaveFocus();
        expect(scrollIntoView).toHaveBeenLastCalledWith({ behavior: 'instant' });

        vi.stubGlobal(
          'matchMedia',
          vi.fn(() => ({ matches: false })),
        );
        fireEvent.click(rateButton);
        expect(scrollIntoView).toHaveBeenLastCalledWith({ behavior: 'smooth' });
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('shows real variant attributes as a labeled specification list', async () => {
      mockParams = { productId: mockPhysicalProduct.id };
      vi.spyOn(appServices.api, 'getProductById').mockResolvedValue({
        ...mockPhysicalProduct,
        variants: [
          {
            id: 'var-1111-1111',
            sku: 'KB-ERG-01',
            canBeSold: true,
            attributes: [{ name: 'Material', value: 'Aluminio' }],
          },
        ],
      });
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([]);

      renderWithClient(<BuyerProductDetailPage />);
      await screen.findByText('Teclado Mecánico Ergonómico');

      const specifications = screen
        .getByText('Especificaciones técnicas')
        .closest('details');
      expect(specifications).not.toBeNull();
      expect(
        within(specifications as HTMLElement).getByText('Material'),
      ).toBeInTheDocument();
      expect(
        within(specifications as HTMLElement).getByText('Aluminio'),
      ).toBeInTheDocument();
    });

    it('muestra las reseñas reales devueltas por el API e informa si falla la carga de opiniones', async () => {
      mockParams = { productId: mockPhysicalProduct.id };
      vi.spyOn(appServices.api, 'getProductById').mockResolvedValue({
        ...mockPhysicalProduct,
        averageRating: 4.0,
        reviewsCount: 1,
      });
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([]);

      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce(new Response(null, { status: 500 }))
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify([
              {
                id: 'rev-real-1',
                productId: mockPhysicalProduct.id,
                userId: 'user-1',
                rating: 4,
                comment: 'Muy buen producto real desde la base de datos.',
                buyerName: 'Laura Gómez',
                createdAt: '2026-11-29T20:00:00Z',
                imageUrls: [],
              },
            ]),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );

      renderWithClient(<BuyerProductDetailPage />);
      expect(
        await screen.findByText('No pudimos cargar las opiniones'),
      ).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /Reintentar/i }));
      expect(await screen.findByText('Laura Gómez')).toBeInTheDocument();
      expect(
        screen.getByText('Muy buen producto real desde la base de datos.'),
      ).toBeInTheDocument();

      fetchSpy.mockRestore();
    });

    it('oculta la barra móvil duplicada mientras el Buy Box es visible y la muestra al scrollear debajo', async () => {
      mockParams = { productId: mockPhysicalProduct.id };
      vi.spyOn(appServices.api, 'getProductById').mockResolvedValue(mockPhysicalProduct);
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([]);

      let observerCallback: ((entries: IntersectionObserverEntry[]) => void) | null =
        null;
      const originalIO = globalThis.IntersectionObserver;
      globalThis.IntersectionObserver = class MockIntersectionObserver {
        constructor(cb: (entries: IntersectionObserverEntry[]) => void) {
          observerCallback = cb;
        }
        observe() {}
        disconnect() {}
        unobserve() {}
        takeRecords() {
          return [];
        }
        root = null;
        rootMargin = '';
        thresholds = [];
      } as unknown as typeof IntersectionObserver;

      try {
        renderWithClient(<BuyerProductDetailPage />);
        await screen.findByText('Teclado Mecánico Ergonómico');

        // Mientras el Buy Box está visible, no duplica botones abajo ni hay corazón repetido en la galería
        expect(
          screen.queryByLabelText('Barra de compra rápida móvil'),
        ).not.toBeInTheDocument();
        expect(
          screen.queryByLabelText(/Guardar en lista de deseos/i),
        ).not.toBeInTheDocument();

        expect(screen.queryByText('Envío 100% Gratuito')).not.toBeInTheDocument();

        // Simular scroll más allá del Buy Box
        await waitFor(() => expect(observerCallback).not.toBeNull());
        observerCallback!([
          {
            isIntersecting: false,
            boundingClientRect: { top: -120 } as DOMRectReadOnly,
          } as IntersectionObserverEntry,
        ]);

        const mobileBar = await screen.findByLabelText('Barra de compra rápida móvil');
        expect(mobileBar).toHaveClass('bottom-0');
        expect(mobileBar).toHaveClass('bg-surface');
        expect(
          within(mobileBar).getByRole('button', { name: /Agregar/i }),
        ).toBeInTheDocument();
        expect(within(mobileBar).queryByLabelText(/favoritos/i)).not.toBeInTheDocument();
      } finally {
        globalThis.IntersectionObserver = originalIO;
      }
    });

    it('renderiza la navegación compacta de migas de pan y la galería Above the Fold con marco de estudio', async () => {
      mockParams = { productId: mockPhysicalProduct.id };
      vi.spyOn(appServices.api, 'getProductById').mockResolvedValue(mockPhysicalProduct);
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([]);

      renderWithClient(<BuyerProductDetailPage />);
      await screen.findByText('Teclado Mecánico Ergonómico');

      // Migas de pan compactas
      const breadcrumbNav = screen.getByRole('navigation', { name: 'Migas de pan' });
      expect(breadcrumbNav).toBeInTheDocument();
      expect(
        within(breadcrumbNav).getByRole('link', { name: /Catálogo/i }),
      ).toHaveAttribute('href', '/buyer/catalog');

      // Galería de fotos con marco y alt
      expect(
        screen.getByRole('img', { name: 'Teclado Mecánico Ergonómico' }),
      ).toHaveClass('object-contain');

      expect(screen.queryByText(/OFICIAL · CERTIFICADO/i)).not.toBeInTheDocument();
      expect(
        screen.queryByText(/Stock en Bodega Central · Despacho 24h/i),
      ).not.toBeInTheDocument();
    });

    it('renderiza los sellos de confianza compactos sin duplicar barra móvil en la vista inicial', async () => {
      mockParams = { productId: mockPhysicalProduct.id };
      vi.spyOn(appServices.api, 'getProductById').mockResolvedValue(mockPhysicalProduct);
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([]);

      renderWithClient(<BuyerProductDetailPage />);
      await screen.findByText('Teclado Mecánico Ergonómico');

      // Tira compacta de confianza
      expect(screen.queryByText('Compra protegida')).not.toBeInTheDocument();
      expect(screen.queryByText('Garantía 1 año')).not.toBeInTheDocument();
      expect(screen.queryByText('Devolución 30 días')).not.toBeInTheDocument();

      // En la vista inicial con el Buy Box visible no debe existir barra inferior redundante
      expect(
        screen.queryByLabelText('Barra de compra rápida móvil'),
      ).not.toBeInTheDocument();
    });

    it('ejecuta compra directa (Comprar ahora) creando carrito y navegando a /buyer/cart', async () => {
      mockParams = { productId: mockPhysicalProduct.id };
      vi.spyOn(appServices.api, 'getProductById').mockResolvedValue(mockPhysicalProduct);
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([]);
      const createSpy = vi
        .spyOn(appServices.api, 'createCart')
        .mockResolvedValue('cart-direct-1');
      const addItemSpy = vi.spyOn(appServices.api, 'addCartItem').mockResolvedValue();

      renderWithClient(<BuyerProductDetailPage />);
      await screen.findByText('Teclado Mecánico Ergonómico');

      fireEvent.click(screen.getByRole('button', { name: /Comprar ahora/i }));

      await waitFor(() => {
        expect(createSpy).toHaveBeenCalled();
        expect(addItemSpy).toHaveBeenCalledWith({
          orderId: 'cart-direct-1',
          variantId: 'var-1111-1111',
          quantity: 1,
        });
        expect(mockNavigate).toHaveBeenCalledWith({ to: '/buyer/cart' });
      });
    });

    it('ajusta cantidad desde el input numérico, adjunta/quita foto en reseña y maneja error al enviar reseña', async () => {
      mockParams = { productId: 'prod-1111-1111' };
      const apiRecord = appServices.api as unknown as Record<string, unknown>;
      apiRecord.submitProductReview = vi
        .fn()
        .mockRejectedValue(new Error('Error publicando opinión'));

      const originalFileReader = globalThis.FileReader;
      class MockFileReader {
        onload: ((e: ProgressEvent<FileReader>) => void) | null = null;
        readAsDataURL() {
          this.onload?.({
            target: { result: 'data:image/png;base64,ZmFrZQ==' },
          } as unknown as ProgressEvent<FileReader>);
        }
      }
      globalThis.FileReader = MockFileReader as unknown as typeof FileReader;

      try {
        renderWithClient(<BuyerProductDetailPage />);
        await screen.findByText('Teclado Mecánico Ergonómico');

        const qtyInput = document.getElementById('quantity-input') as HTMLInputElement;
        fireEvent.change(qtyInput, { target: { value: '0' } });
        fireEvent.change(qtyInput, { target: { value: '999' } });
        fireEvent.change(qtyInput, { target: { value: '2' } });
        expect(qtyInput.value).toBe('2');

        // Adjuntar y luego eliminar foto en el formulario de reseña inline
        const fileInput = document.querySelector(
          'input[type="file"]',
        ) as HTMLInputElement;
        fireEvent.change(fileInput, {
          target: { files: [new File(['img'], 'foto.png', { type: 'image/png' })] },
        });
        const removePhotoBtn = await screen.findByTitle('Eliminar foto');
        fireEvent.click(removePhotoBtn);

        // Enviar reseña inline con error
        const starBtn = screen
          .getAllByRole('button')
          .find((b) => /5 estrella/i.test(b.getAttribute('aria-label') ?? ''));
        if (starBtn) fireEvent.click(starBtn);
        const submitInline = screen
          .getAllByRole('button', { name: /Publicar reseña|Enviar reseña/i })
          .at(-1);
        if (submitInline) {
          fireEvent.click(submitInline);
          expect(await screen.findByText('Error publicando opinión')).toBeInTheDocument();
        }
      } finally {
        globalThis.FileReader = originalFileReader;
        delete apiRecord.submitProductReview;
      }
    });
  });

  describe('BuyerCartPage', () => {
    it('muestra estado vacío cuando el carrito no tiene líneas', async () => {
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([]);

      renderWithClient(<BuyerCartPage />);

      expect(await screen.findByText(/Tu carrito está vacío/i)).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /Explorar Catálogo/i }),
      ).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /Explorar Catálogo/i }));
      expect(mockNavigate).toHaveBeenCalledWith({ to: '/buyer/catalog' });
    });

    it('muestra error si falla la consulta del carrito y permite reintentar', async () => {
      const listSpy = vi
        .spyOn(appServices.api, 'listOrders')
        .mockRejectedValue(new Error('Fallo de conexión'));

      renderWithClient(<BuyerCartPage />);

      expect(await screen.findByText('Error al cargar el carrito')).toBeInTheDocument();
      expect(screen.getByText(/Fallo de conexión/i)).toBeInTheDocument();

      listSpy.mockResolvedValueOnce([mockCartOrder]);
      fireEvent.click(screen.getByRole('button', { name: /Reintentar/i }));
    });

    it('renderiza líneas del carrito, precios congelados y dispara checkout de 15 min', async () => {
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([
        {
          ...mockCartOrder,
          items: [
            ...mockCartOrder.items,
            {
              id: 'item-2222',
              variantId: 'var-2222-2222',
              quantity: 1,
              unitPrice: 50000,
              totalPrice: 50000,
            },
          ],
        },
      ]);
      const checkoutSpy = vi.spyOn(appServices.api, 'checkoutOrder').mockResolvedValue();

      renderWithClient(<BuyerCartPage />);

      expect(await screen.findByText(/Carrito de Compras/i)).toBeInTheDocument();
      expect(screen.getByText('2 líneas')).toBeInTheDocument();
      expect(screen.getByText(/Variante SKU: var-1111/i)).toBeInTheDocument();
      expect(screen.getByText('Continuar compra · Pagar ahora')).toBeInTheDocument();

      // Confirmar checkout (Continuar compra · Pagar ahora)
      const checkoutBtn = screen.getByRole('button', {
        name: /Continuar compra · Pagar ahora/i,
      });
      fireEvent.click(checkoutBtn);

      await waitFor(() => {
        expect(checkoutSpy).toHaveBeenCalledWith(mockCartOrder.id);
        expect(mockNavigate).toHaveBeenCalledWith({
          to: '/buyer/orders/$orderId/pay',
          params: { orderId: mockCartOrder.id },
        });
      });
    });

    it('muestra alerta de error si falla la mutación de checkout', async () => {
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([mockCartOrder]);
      vi.spyOn(appServices.api, 'checkoutOrder').mockRejectedValue(
        new Error('Reserva bloqueada'),
      );

      renderWithClient(<BuyerCartPage />);
      expect(await screen.findByText(/Carrito de Compras/i)).toBeInTheDocument();
      expect(screen.getByText('1 línea')).toBeInTheDocument();

      const checkoutBtn = screen.getByRole('button', {
        name: /Continuar compra · Pagar ahora/i,
      });
      fireEvent.click(checkoutBtn);

      expect(await screen.findByText(/Reserva bloqueada/i)).toBeInTheDocument();
    });

    it('permite ajustar cantidad y eliminar un ítem desde el diálogo (éxito y error)', async () => {
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([
        {
          ...mockCartOrder,
          items: [{ ...mockCartOrder.items[0]!, quantity: 2 }],
        },
      ]);
      const updateQtySpy = vi
        .spyOn(appServices.api, 'updateCartItemQuantity')
        .mockResolvedValue();
      const removeSpy = vi
        .spyOn(appServices.api, 'removeCartItem')
        .mockRejectedValueOnce(new Error('No se pudo quitar'))
        .mockResolvedValueOnce();

      renderWithClient(<BuyerCartPage />);
      expect(await screen.findByText(/Carrito de Compras/i)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /Aumentar cantidad/i }));
      await waitFor(() => {
        expect(updateQtySpy).toHaveBeenCalledWith(mockCartOrder.id, 'var-1111-1111', 3);
      });

      fireEvent.click(screen.getByRole('button', { name: /Disminuir cantidad/i }));
      await waitFor(() => {
        expect(updateQtySpy).toHaveBeenCalledWith(mockCartOrder.id, 'var-1111-1111', 1);
      });

      // Primer intento de eliminación falla -> muestra feedback de error
      fireEvent.click(screen.getByRole('button', { name: /Eliminar/i }));
      const dialog = await screen.findByRole('dialog');
      fireEvent.click(within(dialog).getByRole('button', { name: /^Eliminar$/i }));
      expect(await screen.findByText('No se pudo quitar')).toBeInTheDocument();

      // Segundo intento tiene éxito
      fireEvent.click(screen.getByRole('button', { name: /Eliminar/i }));
      const dialog2 = await screen.findByRole('dialog');
      fireEvent.click(within(dialog2).getByRole('button', { name: /^Eliminar$/i }));
      await waitFor(() => {
        expect(removeSpy).toHaveBeenCalledTimes(2);
      });
      expect(await screen.findByText('Ítem eliminado del carrito')).toBeInTheDocument();
    });

    it('en modo invitado permite actualizar cantidad y redirige a /login al hacer checkout', async () => {
      vi.stubEnv('NODE_ENV', 'production');
      appServices.session.clear();
      localStorage.setItem(
        'zentric_guest_cart_v1',
        JSON.stringify([
          {
            variantId: 'var-guest-1',
            productId: 'prod-guest-1',
            productName: 'Monitor Curvo Guest',
            sku: 'MON-01',
            quantity: 1,
            unitPrice: 800000,
            currency: 'COP',
            vendorName: 'Zentric Store',
          },
        ]),
      );

      try {
        renderWithClient(<BuyerCartPage />);
        expect(await screen.findByText('Monitor Curvo Guest')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Aumentar cantidad/i }));
        expect(
          await screen.findByText('Cantidad actualizada en tu carrito'),
        ).toBeInTheDocument();

        fireEvent.click(
          screen.getByRole('button', { name: /Continuar compra · Pagar ahora/i }),
        );
        expect(mockNavigate).toHaveBeenCalledWith({
          to: '/login',
          search: { redirect: '/buyer/cart', aviso: 'confirmar-compra' },
        });
      } finally {
        vi.unstubAllEnvs();
        localStorage.removeItem('zentric_guest_cart_v1');
      }
    });
  });

  describe('BuyerOrdersPage', () => {
    it('renderiza Hero KPI Strip con contadores y listado filtrable de pedidos', async () => {
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([
        mockCartOrder,
        mockPendingPaymentOrder,
        {
          ...mockDeliveredOrder,
          itemCount: 2,
        } as unknown as OrderListItem,
      ]);

      renderWithClient(<BuyerOrdersPage />);

      expect(await screen.findByText('Mis Pedidos')).toBeInTheDocument();
      expect(screen.getByText('Pendientes de Pago (15 min)')).toBeInTheDocument();
      expect(screen.getByText('En Proceso y Despacho')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Entregados' })).toBeInTheDocument();

      // Pedido pendiente de pago muestra botón de pagar
      expect(screen.getByRole('button', { name: /Pagar Pedido/i })).toBeInTheDocument();
    });

    it('permite filtrar por estado del pedido', async () => {
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([
        mockPendingPaymentOrder,
        {
          ...mockDeliveredOrder,
          itemCount: 2,
        } as unknown as OrderListItem,
      ]);

      renderWithClient(<BuyerOrdersPage />);
      await screen.findByText('Mis Pedidos');

      // Filtrar sólo Entregados
      const deliveredFilterBtn = screen.getByRole('button', { name: 'Entregados' });
      fireEvent.click(deliveredFilterBtn);

      expect(screen.queryByText(/order-pending-1/i)).not.toBeInTheDocument();
      expect(screen.getByText(/Pedido #order-de/i)).toBeInTheDocument();

      // Filtrar por Cancelados (estado vacío filtrado)
      const cancelledFilterBtn = screen.getByRole('button', { name: 'Cancelados' });
      fireEvent.click(cancelledFilterBtn);
      expect(screen.getByText(/No se encontraron pedidos/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Mostrar todos/i })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Mostrar todos/i }));
    });

    it('muestra alerta de error si falla la consulta y permite reintentar', async () => {
      const listSpy = vi
        .spyOn(appServices.api, 'listOrders')
        .mockRejectedValue(new Error('Fallo de órdenes'));

      renderWithClient(<BuyerOrdersPage />);

      expect(
        await screen.findByText('Error al cargar el historial de pedidos'),
      ).toBeInTheDocument();
      expect(screen.getByText(/Fallo de órdenes/i)).toBeInTheDocument();

      listSpy.mockResolvedValueOnce([mockPendingPaymentOrder]);
      fireEvent.click(screen.getByRole('button', { name: /Reintentar/i }));
    });

    it('renderiza metadatos de snapshot (nombre real, SKU, miniatura y vendedor) en las líneas del pedido (Slice 1)', async () => {
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([
        mockSnapshotOrderListItem,
      ]);

      renderWithClient(<BuyerOrdersPage />);

      expect(await screen.findByText('Mis Pedidos')).toBeInTheDocument();
      expect(screen.getByText('Monitor Gamer 27" Curvo 165Hz')).toBeInTheDocument();
      expect(screen.getByText(/SKU: MON-GM-27-165/i)).toBeInTheDocument();
      expect(screen.getByText('TechStore Colombia')).toBeInTheDocument();

      const img = screen.getByAltText('Monitor Gamer 27" Curvo 165Hz');
      expect(img).toBeInTheDocument();
      expect(img).toHaveAttribute(
        'src',
        'https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?w=500',
      );
    });

    it('renderiza expedientes de devolución y resuelve producto/variante desde el catálogo', async () => {
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([
        mockPendingPaymentOrder,
      ]);
      vi.spyOn(appServices.api, 'listReturns').mockResolvedValue([
        {
          id: 'ret-1111-1111',
          customerOrderId: mockPendingPaymentOrder.id,
          variantId: 'var-1111-1111',
          quantity: 1,
          reason: 'Defecto',
          status: 0,
          isGoodCondition: true,
          createdAt: '2026-10-01T10:00:00Z',
        },
        {
          id: 'ret-2222-2222',
          customerOrderId: mockPendingPaymentOrder.id,
          variantId: 'var-1111-1111',
          quantity: 2,
          reason: 'Talla',
          status: 1,
          isGoodCondition: false,
          createdAt: '2026-10-02T10:00:00Z',
        },
      ] as unknown as Awaited<ReturnType<typeof appServices.api.listReturns>>);

      renderWithClient(<BuyerOrdersPage />);

      expect(
        await screen.findByText('Mis Solicitudes de Devolución y Garantía'),
      ).toBeInTheDocument();
      expect(screen.getByText('2 expedientes')).toBeInTheDocument();
      expect(screen.getByText('Inspección: Intacto')).toBeInTheDocument();
      expect(screen.getByText('Inspección física en proceso')).toBeInTheDocument();
    });
  });

  describe('BuyerOrderDetailPage', () => {
    it('renderiza desglose de líneas, guías de despacho, Factura Maestra y OrderTimeline', async () => {
      mockParams = { orderId: mockDeliveredOrder.id };
      vi.spyOn(appServices.api, 'getOrderById').mockResolvedValue(mockDeliveredOrder);

      const mockFulfillment: FulfillmentOrder = {
        id: 'ful-1111-1111',
        customerOrderId: mockDeliveredOrder.id,
        vendorId: 'vendor-1',
        status: FulfillmentStatus.Delivered,
        cancellationReason: null,
        shipments: [
          {
            id: 'ship-1',
            warehouseId: 'wh-1',
            trackingNumber: 'TRK-ZENTRIC-9988',
          },
        ],
        createdAt: new Date().toISOString(),
      };
      vi.spyOn(appServices.api, 'listFulfillments').mockResolvedValue([mockFulfillment]);

      const mockInvoice: Invoice = {
        id: 'inv-1111-1111',
        customerOrderId: mockDeliveredOrder.id,
        vendorId: null,
        type: InvoiceType.Master,
        totalAmount: 300000,
        currency: 'COP',
        issuedAt: new Date().toISOString(),
      };
      vi.spyOn(appServices.api, 'getInvoicesByOrder').mockResolvedValue([mockInvoice]);

      renderWithClient(<BuyerOrderDetailPage />);

      expect(await screen.findByText(/Pedido #order-de/i)).toBeInTheDocument();
      expect(screen.getByText(/TRK-ZENTRIC-9988/i)).toBeInTheDocument();
      expect(screen.getByText(/Factura #inv-1111/i)).toBeInTheDocument();
      expect(screen.getByText(/Solicitar Devolución/i)).toBeInTheDocument();
    });

    it('muestra botón de pagar si el pedido está en PendingPayment y mensajes de espera', async () => {
      mockParams = { orderId: mockPendingPaymentOrder.id };
      vi.spyOn(appServices.api, 'getOrderById').mockResolvedValue({
        id: mockPendingPaymentOrder.id,
        buyerId: 'buyer-1',
        status: OrderStatus.PendingPayment,
        totalAmount: 150000,
        currency: 'COP',
        items: mockPendingPaymentOrder.items,
        createdAt: new Date().toISOString(),
      });
      vi.spyOn(appServices.api, 'listFulfillments').mockResolvedValue([]);
      vi.spyOn(appServices.api, 'getInvoicesByOrder').mockResolvedValue([]);

      renderWithClient(<BuyerOrderDetailPage />);

      expect(await screen.findByText(/Pagar Pedido \(15 min\)/i)).toBeInTheDocument();
      expect(
        screen.getByText(/Las guías y paquetes de despacho se generan automáticamente/i),
      ).toBeInTheDocument();
      expect(
        screen.getByText(/La Factura Maestra se emitirá automáticamente/i),
      ).toBeInTheDocument();
    });

    it('muestra alerta si el pedido no existe o falla la consulta', async () => {
      mockParams = { orderId: 'invalid-id' };
      vi.spyOn(appServices.api, 'getOrderById').mockRejectedValue(
        new Error('Pedido no encontrado'),
      );

      renderWithClient(<BuyerOrderDetailPage />);

      expect(await screen.findByText('Error al cargar el pedido')).toBeInTheDocument();
    });

    it('renderiza metadatos de snapshot enriquecidos (nombre, SKU badge, vendedor badge y miniatura) en el expediente (Slice 1)', async () => {
      mockParams = { orderId: mockSnapshotOrder.id };
      vi.spyOn(appServices.api, 'getOrderById').mockResolvedValue(mockSnapshotOrder);
      vi.spyOn(appServices.api, 'listFulfillments').mockResolvedValue([]);
      vi.spyOn(appServices.api, 'getInvoicesByOrder').mockResolvedValue([]);

      renderWithClient(<BuyerOrderDetailPage />);

      expect(
        await screen.findByText('Monitor Gamer 27" Curvo 165Hz'),
      ).toBeInTheDocument();
      expect(screen.getByText('SKU: MON-GM-27-165')).toBeInTheDocument();
      expect(screen.getByText('Vendedor: TechStore Colombia')).toBeInTheDocument();

      const img = screen.getByAltText('Monitor Gamer 27" Curvo 165Hz');
      expect(img).toBeInTheDocument();
      expect(img).toHaveAttribute(
        'src',
        'https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?w=500',
      );
    });

    it('permite descargar la Factura Maestra en PDF llamando a api.getInvoicePdf con feedback de descarga y visibilidad móvil', async () => {
      mockParams = { orderId: mockDeliveredOrder.id };
      vi.spyOn(appServices.api, 'getOrderById').mockResolvedValue(mockDeliveredOrder);
      vi.spyOn(appServices.api, 'listFulfillments').mockResolvedValue([]);

      const mockMasterInvoice: Invoice = {
        id: 'fa5ece0c-4444-4444-8888-999900001111',
        customerOrderId: mockDeliveredOrder.id,
        vendorId: null,
        type: InvoiceType.Master,
        totalAmount: 2290000,
        currency: 'COP',
        issuedAt: '2026-11-23T12:00:00.000Z',
      };
      vi.spyOn(appServices.api, 'getInvoicesByOrder').mockResolvedValue([
        mockMasterInvoice,
      ]);

      const mockPdfBlob = new Blob(['%PDF-1.4 mock DIAN binary invoice content'], {
        type: 'application/pdf',
      });
      const getInvoicePdfSpy = vi
        .spyOn(appServices.api, 'getInvoicePdf')
        .mockResolvedValue(mockPdfBlob);

      const mockCreateObjectURL = vi
        .fn()
        .mockReturnValue('blob:http://localhost/mock-dian-uuid');
      const mockRevokeObjectURL = vi.fn();
      window.URL.createObjectURL = mockCreateObjectURL;
      window.URL.revokeObjectURL = mockRevokeObjectURL;

      renderWithClient(<BuyerOrderDetailPage />);

      const downloadButton = await screen.findByRole('button', { name: /descargar/i });
      expect(downloadButton).toBeInTheDocument();
      // Verificación de visibilidad móvil: no debe tener hidden
      expect(downloadButton.className).not.toContain('hidden');

      await act(async () => {
        fireEvent.click(downloadButton);
      });

      expect(getInvoicePdfSpy).toHaveBeenCalledWith(mockMasterInvoice.id);
      expect(mockCreateObjectURL).toHaveBeenCalledWith(mockPdfBlob);
      expect(mockRevokeObjectURL).toHaveBeenCalledWith(
        'blob:http://localhost/mock-dian-uuid',
      );
    });

    it('ejecuta fallback a window.print si la descarga remota de PDF falla', async () => {
      mockParams = { orderId: mockDeliveredOrder.id };
      vi.spyOn(appServices.api, 'getOrderById').mockResolvedValue(mockDeliveredOrder);
      vi.spyOn(appServices.api, 'listFulfillments').mockResolvedValue([]);

      const mockMasterInvoice: Invoice = {
        id: 'fa5ece0c-4444-4444-8888-999900001111',
        customerOrderId: mockDeliveredOrder.id,
        vendorId: null,
        type: InvoiceType.Master,
        totalAmount: 2290000,
        currency: 'COP',
        issuedAt: '2026-11-23T12:00:00.000Z',
      };
      vi.spyOn(appServices.api, 'getInvoicesByOrder').mockResolvedValue([
        mockMasterInvoice,
      ]);
      vi.spyOn(appServices.api, 'getInvoicePdf').mockRejectedValue(
        new Error('Network failure'),
      );

      const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

      renderWithClient(<BuyerOrderDetailPage />);

      const downloadButton = await screen.findByRole('button', { name: /descargar/i });

      await act(async () => {
        fireEvent.click(downloadButton);
      });

      expect(printSpy).toHaveBeenCalled();
    });

    it('permite copiar el ID del pedido y cancelar un pedido pendiente de pago', async () => {
      mockParams = { orderId: mockPendingPaymentOrder.id };
      vi.spyOn(appServices.api, 'getOrderById').mockResolvedValue({
        id: mockPendingPaymentOrder.id,
        buyerId: 'buyer-1',
        status: OrderStatus.PendingPayment,
        totalAmount: 150000,
        currency: 'COP',
        items: mockPendingPaymentOrder.items,
        createdAt: new Date().toISOString(),
      });
      vi.spyOn(appServices.api, 'listFulfillments').mockResolvedValue([]);
      vi.spyOn(appServices.api, 'getInvoicesByOrder').mockResolvedValue([]);
      vi.spyOn(appServices.api, 'listReturns').mockResolvedValue([]);
      vi.spyOn(appServices.api, 'listProductsPaged').mockResolvedValue({
        items: [],
        page: 0,
        size: 20,
        totalItems: 0,
        totalPages: 0,
        hasPrevious: false,
        hasNext: false,
      });
      const cancelSpy = vi.spyOn(appServices.api, 'cancelOrder').mockResolvedValue();
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.assign(navigator, { clipboard: { writeText } });

      renderWithClient(<BuyerOrderDetailPage />);

      await screen.findByText(/Pagar Pedido \(15 min\)/i);
      fireEvent.click(screen.getByRole('button', { name: /Copiar ID/i }));
      expect(writeText).toHaveBeenCalledWith(mockPendingPaymentOrder.id);

      fireEvent.click(screen.getByRole('button', { name: /Cancelar pedido/i }));
      await waitFor(() => {
        expect(cancelSpy).toHaveBeenCalledWith(mockPendingPaymentOrder.id);
        expect(mockNavigate).toHaveBeenCalledWith({ to: '/buyer/orders' });
      });
    });
  });

  describe('BuyerOrderPaymentPage', () => {
    it('renderiza la reserva y procesa el pago confirmado por el servidor', async () => {
      mockParams = { orderId: mockPendingPaymentOrder.id };
      vi.spyOn(appServices.api, 'getOrderById').mockResolvedValue({
        id: mockPendingPaymentOrder.id,
        buyerId: 'buyer-1',
        status: OrderStatus.PendingPayment,
        totalAmount: 150000,
        currency: 'COP',
        items: mockPendingPaymentOrder.items,
        createdAt: new Date().toISOString(),
      });
      const paySpy = vi.spyOn(appServices.api, 'payOrder').mockResolvedValue();
      clearConversionEvents();

      renderWithClient(<BuyerOrderPaymentPage />);

      expect(await screen.findByText('Pasarela de Pago')).toBeInTheDocument();
      expect(screen.getByText(/Tiempo Restante de Reserva Atómica/i)).toBeInTheDocument();
      expect(screen.getByText(/No ingreses datos de tarjeta/i)).toBeInTheDocument();

      const payBtn = screen.getByRole('button', { name: /Confirmar y Pagar Pedido/i });
      fireEvent.click(payBtn);

      await waitFor(() => {
        expect(paySpy).toHaveBeenCalledWith(mockPendingPaymentOrder.id);
        expect(mockNavigate).toHaveBeenCalledWith({
          to: '/buyer/orders/$orderId',
          params: { orderId: mockPendingPaymentOrder.id },
        });
      });

      expect(getConversionEvents()).toEqual([
        expect.objectContaining({
          name: 'order_paid',
          orderId: mockPendingPaymentOrder.id,
          value: 150000,
          currency: 'COP',
        }),
      ]);
    });

    it('informa si el pedido ya fue pagado previamente', async () => {
      mockParams = { orderId: mockDeliveredOrder.id };
      vi.spyOn(appServices.api, 'getOrderById').mockResolvedValue(mockDeliveredOrder);

      renderWithClient(<BuyerOrderPaymentPage />);

      expect(await screen.findByText('Este pedido ya fue procesado')).toBeInTheDocument();
      expect(screen.getByText(/Ver Expediente de Pedido/i)).toBeInTheDocument();
    });

    it('muestra error si falla el pago y si falla la consulta del pedido', async () => {
      mockParams = { orderId: mockPendingPaymentOrder.id };
      vi.spyOn(appServices.api, 'getOrderById').mockResolvedValue({
        id: mockPendingPaymentOrder.id,
        buyerId: 'buyer-1',
        status: OrderStatus.PendingPayment,
        totalAmount: 150000,
        currency: 'COP',
        items: mockPendingPaymentOrder.items,
        createdAt: new Date().toISOString(),
      });
      vi.spyOn(appServices.api, 'payOrder').mockRejectedValue(
        new Error('Fondos insuficientes'),
      );

      renderWithClient(<BuyerOrderPaymentPage />);
      expect(await screen.findByText('Pasarela de Pago')).toBeInTheDocument();

      const payBtn = screen.getByRole('button', { name: /Confirmar y Pagar Pedido/i });
      fireEvent.click(payBtn);

      expect(await screen.findByText('Fallo en la transacción')).toBeInTheDocument();
      expect(screen.getByText(/Fondos insuficientes/i)).toBeInTheDocument();
    });

    it('muestra alerta si no se puede cargar el pedido para pago', async () => {
      mockParams = { orderId: 'bad-id' };
      vi.spyOn(appServices.api, 'getOrderById').mockRejectedValue(
        new Error('Pedido inexistente'),
      );

      renderWithClient(<BuyerOrderPaymentPage />);

      expect(
        await screen.findByText('Error al consultar el pedido para pago'),
      ).toBeInTheDocument();
    });

    it('transiciona a estado urgente (<= 180s) y expirado (00:00) con el temporizador de 15 minutos', async () => {
      let intervalCallback: (() => void) | null = null;
      const origSetInterval = globalThis.setInterval;
      const setIntervalSpy = vi.spyOn(globalThis, 'setInterval').mockImplementation(((
        cb: TimerHandler,
        ms?: number,
        ...args: unknown[]
      ) => {
        if (ms === 1000 && typeof cb === 'function') {
          intervalCallback = cb as () => void;
        }
        return origSetInterval(cb, ms, ...args);
      }) as typeof setInterval);

      try {
        mockParams = { orderId: mockPendingPaymentOrder.id };
        vi.spyOn(appServices.api, 'getOrderById').mockResolvedValue({
          id: mockPendingPaymentOrder.id,
          buyerId: 'buyer-1',
          status: OrderStatus.PendingPayment,
          totalAmount: 150000,
          currency: 'COP',
          items: mockPendingPaymentOrder.items,
          createdAt: new Date().toISOString(),
        });

        renderWithClient(<BuyerOrderPaymentPage />);
        expect(await screen.findByText('Pasarela de Pago')).toBeInTheDocument();

        act(() => {
          for (let i = 0; i < 730; i += 1) {
            intervalCallback?.();
          }
        });
        expect(screen.getByText(/¡Últimos minutos!/i)).toBeInTheDocument();

        act(() => {
          for (let i = 0; i < 175; i += 1) {
            intervalCallback?.();
          }
        });
        expect(screen.getByText('Reserva Expirada')).toBeInTheDocument();
        expect(
          screen.getByRole('button', { name: /Tiempo de reserva agotado/i }),
        ).toBeDisabled();
      } finally {
        setIntervalSpy.mockRestore();
      }
    });

    it('sincroniza el temporizador de cuenta regresiva dinámicamente con order.expiresAt del servidor (Slice 2)', async () => {
      mockParams = { orderId: mockSnapshotOrder.id };
      // expiresAt configurado exactamente a 300 segundos en el futuro
      const futureOrder: Order = {
        ...mockSnapshotOrder,
        expiresAt: new Date(Date.now() + 300 * 1000).toISOString(),
      };
      vi.spyOn(appServices.api, 'getOrderById').mockResolvedValue(futureOrder);

      renderWithClient(<BuyerOrderPaymentPage />);

      expect(await screen.findByText('Pasarela de Pago')).toBeInTheDocument();
      // Debe mostrar ~05:00 o 04:59, nunca el valor hardcodeado por defecto de 15:00
      expect(screen.getByText(/0[45]:[0-5][0-9]/)).toBeInTheDocument();
      expect(screen.queryByText('15:00')).not.toBeInTheDocument();
    });

    it('informa inmediatamente que la reserva expiró si order.expiresAt está en el pasado (Slice 2)', async () => {
      mockParams = { orderId: mockSnapshotOrder.id };
      const expiredOrder: Order = {
        ...mockSnapshotOrder,
        expiresAt: new Date(Date.now() - 60 * 1000).toISOString(),
      };
      vi.spyOn(appServices.api, 'getOrderById').mockResolvedValue(expiredOrder);

      renderWithClient(<BuyerOrderPaymentPage />);

      expect(await screen.findByText('Pasarela de Pago')).toBeInTheDocument();
      expect(screen.getByText('Reserva Expirada')).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /Tiempo de reserva agotado/i }),
      ).toBeDisabled();
    });
  });

  describe('RequestReturnPage', () => {
    it('permite registrar la solicitud de devolución sobre un pedido entregado', async () => {
      mockSearch = { orderId: mockDeliveredOrder.id };
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([
        {
          ...mockDeliveredOrder,
          itemCount: 2,
        } as unknown as OrderListItem,
      ]);
      vi.spyOn(appServices.api, 'getOrderById').mockResolvedValue(mockDeliveredOrder);
      vi.spyOn(appServices.api, 'listWarehouses').mockResolvedValue([
        {
          id: 'wh-1',
          name: 'Bodega Central Bogotá',
          location: 'Bogotá D.C.',
          capacity: 500,
          type: WarehouseType.Marketplace,
          isActive: true,
          vendorId: null,
          createdAt: new Date().toISOString(),
        },
      ]);
      vi.spyOn(appServices.api, 'listFulfillments').mockResolvedValue([]);
      const requestReturnSpy = vi
        .spyOn(appServices.api, 'requestReturn')
        .mockResolvedValue('ret-1');

      renderWithClient(<RequestReturnPage />);

      expect(await screen.findByText('Solicitud de Devolución')).toBeInTheDocument();
      expect(await screen.findByText(/Monitor Gamer 27/i)).toBeInTheDocument();

      // Seleccionar variante
      const variantCard = await screen.findByText(/Monitor Gamer 27/i);
      fireEvent.click(variantCard);

      // Aceptar terminos legales
      fireEvent.click(screen.getByRole('checkbox'));

      // Enviar formulario
      const submitBtn = screen.getByRole('button', {
        name: /Enviar Solicitud de Devolución/i,
      });
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(requestReturnSpy).toHaveBeenCalledWith({
          customerOrderId: mockDeliveredOrder.id,
          variantId: 'var-1111-1111',
          quantity: 1,
        });
      });

      expect(
        await screen.findByText(/Solicitud de devolución registrada exitosamente/i),
      ).toBeInTheDocument();
    });

    it('valida campos obligatorios y muestra error si falla la mutación', async () => {
      mockSearch = {};
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([
        {
          ...mockDeliveredOrder,
          itemCount: 2,
        } as unknown as OrderListItem,
      ]);
      vi.spyOn(appServices.api, 'getOrderById').mockResolvedValue(mockDeliveredOrder);
      vi.spyOn(appServices.api, 'listWarehouses').mockResolvedValue([]);
      vi.spyOn(appServices.api, 'listFulfillments').mockResolvedValue([]);
      vi.spyOn(appServices.api, 'requestReturn').mockRejectedValue(
        new Error('Rechazo de devolución en servidor'),
      );

      const { container } = renderWithClient(<RequestReturnPage />);
      expect(await screen.findByText('Solicitud de Devolución')).toBeInTheDocument();

      // Submit sin pedido seleccionado
      const form = container.querySelector('form');
      if (form) fireEvent.submit(form);
      expect(
        await screen.findByText(/Selecciona un pedido entregado y un artículo/i),
      ).toBeInTheDocument();

      // Seleccionar pedido desde dropdown
      const orderSelect = screen.getByRole('combobox');
      fireEvent.change(orderSelect, { target: { value: mockDeliveredOrder.id } });

      expect(await screen.findByText(/Monitor Gamer 27/i)).toBeInTheDocument();
      fireEvent.click(screen.getByText(/Monitor Gamer 27/i));
      fireEvent.click(screen.getByRole('checkbox'));

      // Configurar cantidad inválida
      const quantityInput = screen.getByDisplayValue('1');
      fireEvent.change(quantityInput, { target: { value: '0' } });

      const submitBtn = screen.getByRole('button', {
        name: /Enviar Solicitud de Devolución/i,
      });
      fireEvent.click(submitBtn);

      expect(
        await screen.findByText(/La cantidad debe ser un número entero mayor que cero/i),
      ).toBeInTheDocument();

      // Configurar cantidad válida y disparar fallo del servidor
      fireEvent.change(quantityInput, { target: { value: '1' } });
      fireEvent.click(submitBtn);
      expect(
        await screen.findByText(/Rechazo de devolución en servidor/i),
      ).toBeInTheDocument();
    });

    it('muestra aviso cuando no hay pedidos entregados elegibles', async () => {
      mockSearch = {};
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([]);
      vi.spyOn(appServices.api, 'listWarehouses').mockResolvedValue([]);
      vi.spyOn(appServices.api, 'listFulfillments').mockResolvedValue([]);

      renderWithClient(<RequestReturnPage />);
      expect(
        await screen.findByText(/No cuenta con pedidos en estado Entregado/i),
      ).toBeInTheDocument();
    });
  });

  describe('BuyerProfilePage (Slice 3: Perfil Persistente)', () => {
    const mockProfileData: UserProfile = {
      id: 'usr-buyer-001',
      email: 'comprador@zentric.co',
      fullName: 'Comprador de prueba',
      documentNumber: '1098765432',
      role: 'Buyer',
      phone: '+57 300 123 4567',
      address: {
        street: 'Carrera 7 # 71-21, Oficina 802',
        city: 'Bogotá D.C.',
        state: 'Cundinamarca',
        zipCode: '110221',
        country: 'Colombia',
      },
    };

    it('carga y renderiza los datos del perfil desde la API (GET /api/users/profile) sin usar localStorage', async () => {
      const getSpy = vi
        .spyOn(appServices.api, 'getUserProfile')
        .mockResolvedValue(mockProfileData);
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([]);
      const localGetSpy = vi.spyOn(Storage.prototype, 'getItem');

      renderWithClient(<BuyerProfilePage />);

      expect(await screen.findByDisplayValue('Comprador de prueba')).toBeInTheDocument();
      expect(screen.getByDisplayValue('comprador@zentric.co')).toBeInTheDocument();
      expect(screen.getByDisplayValue('+57 300 123 4567')).toBeInTheDocument();
      expect(screen.getByDisplayValue('1098765432')).toBeInTheDocument();
      expect(
        screen.getByDisplayValue('Carrera 7 # 71-21, Oficina 802'),
      ).toBeInTheDocument();
      expect(screen.getByDisplayValue('Bogotá D.C.')).toBeInTheDocument();
      expect(screen.getByDisplayValue('Cundinamarca')).toBeInTheDocument();
      expect(screen.getByDisplayValue('110221')).toBeInTheDocument();

      expect(getSpy).toHaveBeenCalled();
      // Invariante de diseño: Prohibido usar localStorage para el perfil del comprador
      expect(localGetSpy).not.toHaveBeenCalledWith('zentric_buyer_profile');
      expect(localGetSpy).not.toHaveBeenCalledWith('buyer_profile');
    });

    it('actualiza el perfil invocando PUT /api/users/profile y muestra confirmación de éxito', async () => {
      vi.spyOn(appServices.api, 'getUserProfile').mockResolvedValue(mockProfileData);
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([]);
      const updateSpy = vi.spyOn(appServices.api, 'updateUserProfile').mockResolvedValue({
        ...mockProfileData,
        fullName: 'Carlos Actualizado',
        phone: '+57 311 999 8888',
      });
      const localSetSpy = vi.spyOn(Storage.prototype, 'setItem');

      renderWithClient(<BuyerProfilePage />);

      expect(await screen.findByDisplayValue('Comprador de prueba')).toBeInTheDocument();

      // Modificar datos en el formulario
      fireEvent.change(screen.getByDisplayValue('Comprador de prueba'), {
        target: { value: 'Carlos Actualizado' },
      });
      fireEvent.change(screen.getByDisplayValue('+57 300 123 4567'), {
        target: { value: '+57 311 999 8888' },
      });

      // Enviar formulario
      const submitBtn = screen.getByRole('button', {
        name: /Guardar Cambios de Perfil/i,
      });
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(updateSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            fullName: 'Carlos Actualizado',
            phone: '+57 311 999 8888',
            documentNumber: '1098765432',
            address: expect.objectContaining({
              street: 'Carrera 7 # 71-21, Oficina 802',
              city: 'Bogotá D.C.',
              state: 'Cundinamarca',
              zipCode: '110221',
              country: 'Colombia',
            }),
          }),
        );
      });

      expect(
        await screen.findByText(
          /Tus datos de perfil y preferencias de despacho fueron actualizados correctamente/i,
        ),
      ).toBeInTheDocument();

      // Cero escritura a localStorage
      expect(localSetSpy).not.toHaveBeenCalledWith(
        'zentric_buyer_profile',
        expect.anything(),
      );
    });

    it('muestra alerta descriptiva cuando la actualización del perfil falla en la API', async () => {
      vi.spyOn(appServices.api, 'getUserProfile').mockResolvedValue(mockProfileData);
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([]);
      vi.spyOn(appServices.api, 'updateUserProfile').mockRejectedValue(
        new Error('Dirección de despacho no válida para la zona de cobertura'),
      );

      renderWithClient(<BuyerProfilePage />);

      expect(await screen.findByDisplayValue('Comprador de prueba')).toBeInTheDocument();

      const submitBtn = screen.getByRole('button', {
        name: /Guardar Cambios de Perfil/i,
      });
      fireEvent.click(submitBtn);

      expect(
        await screen.findByText(
          /Dirección de despacho no válida para la zona de cobertura/i,
        ),
      ).toBeInTheDocument();
    });

    it('permite alternar entre pestañas y consultar métodos de pago y favoritos', async () => {
      vi.spyOn(appServices.api, 'getUserProfile').mockResolvedValue(mockProfileData);
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([]);
      clearWishlist();

      renderWithClient(<BuyerProfilePage />);

      expect(await screen.findByDisplayValue('Comprador de prueba')).toBeInTheDocument();

      // Alternar a Direcciones de Entrega
      const addressesTab = screen.getByRole('tab', { name: /Direcciones de Entrega/i });
      fireEvent.click(addressesTab);
      expect(screen.getByText('Dirección Principal de Entrega')).toBeInTheDocument();

      // Alternar a Métodos de Pago
      const paymentsTab = screen.getByRole('tab', { name: /Métodos de Pago/i });
      fireEvent.click(paymentsTab);
      expect(
        screen.getByText(/Custodia y Depósito en Garantía \(Escrow\)/i),
      ).toBeInTheDocument();
      expect(screen.getByText(/PSE \(Pagos Seguros en Línea\)/i)).toBeInTheDocument();

      // Alternar a Mis Favoritos
      const favoritesTab = screen.getByRole('tab', { name: /Mis Favoritos/i });
      fireEvent.click(favoritesTab);
      expect(screen.getByText(/Tu lista de favoritos está vacía/i)).toBeInTheDocument();

      // Agregar un producto a favoritos y verificar que aparece en la pestaña
      act(() => {
        addFavorite({
          id: 'prod-favorito-1',
          name: 'Monitor UltraWide Curvo',
          price: 3499000,
          currency: 'COP',
          category: 'Pantallas',
        });
      });

      expect(await screen.findByText('Monitor UltraWide Curvo')).toBeInTheDocument();
      expect(screen.getByText(/\$3\.499\.000 COP/)).toBeInTheDocument();

      // Quitar de favoritos
      const removeBtn = screen.getByRole('button', {
        name: /Quitar Monitor UltraWide Curvo de favoritos/i,
      });
      fireEvent.click(removeBtn);
      expect(screen.queryByText('Monitor UltraWide Curvo')).not.toBeInTheDocument();
      expect(screen.getByText(/Tu lista de favoritos está vacía/i)).toBeInTheDocument();
    });

    it('con sesión activa lee y remueve favoritos desde el backend ignorando localStorage', async () => {
      const tokenSpy = vi
        .spyOn(appServices.session, 'getAccessToken')
        .mockReturnValue('token-de-prueba');
      vi.spyOn(appServices.api, 'getUserProfile').mockResolvedValue(mockProfileData);
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([]);
      const getFavoritesSpy = vi
        .spyOn(appServices.api as HttpClient, 'getFavorites')
        .mockResolvedValue([
          {
            id: 'fav-backend-1',
            productId: 'prod-backend-1',
            productName: 'Audífonos Inalámbricos',
            price: 459000,
            currency: 'COP',
            imageUrl: null,
            availableQuantity: 5,
            averageRating: 4.7,
            reviewsCount: 12,
            createdAt: new Date().toISOString(),
          },
        ]);
      const removeSpy = vi
        .spyOn(appServices.api as HttpClient, 'removeFavorite')
        .mockResolvedValue(undefined);

      clearWishlist();
      // Un favorito guardado localmente NO debe mostrarse cuando hay sesión activa.
      addFavorite({ id: 'prod-local-1', name: 'Favorito Local', price: 1000 });

      renderWithClient(<BuyerProfilePage />);

      expect(await screen.findByDisplayValue('Comprador de prueba')).toBeInTheDocument();
      const favoritesTab = screen.getByRole('tab', { name: /Mis Favoritos/i });
      fireEvent.click(favoritesTab);

      expect(await screen.findByText('Audífonos Inalámbricos')).toBeInTheDocument();
      expect(screen.queryByText('Favorito Local')).not.toBeInTheDocument();

      const removeBtn = screen.getByRole('button', {
        name: /Quitar Audífonos Inalámbricos de favoritos/i,
      });
      fireEvent.click(removeBtn);
      await waitFor(() => expect(removeSpy).toHaveBeenCalledWith('prod-backend-1'));

      tokenSpy.mockRestore();
      getFavoritesSpy.mockRestore();
      removeSpy.mockRestore();
    });
  });

  describe('Módulo de Favoritos (Wishlist y persistencia)', () => {
    beforeEach(() => {
      clearWishlist();
    });

    it('gestiona la persistencia de favoritos con add, remove, toggle e isProductFavorite', () => {
      expect(getWishlistCount()).toBe(0);
      expect(isProductFavorite('p1')).toBe(false);

      const added = addFavorite({
        id: 'p1',
        name: 'Mouse Ergonómico',
        price: 250000,
      });
      expect(added).toBe(true);
      expect(getWishlistCount()).toBe(1);
      expect(isProductFavorite('p1')).toBe(true);

      // No duplicar
      const addedAgain = addFavorite({
        id: 'p1',
        name: 'Mouse Ergonómico',
        price: 250000,
      });
      expect(addedAgain).toBe(false);
      expect(getWishlistCount()).toBe(1);

      // Alternar (toggle) para remover
      const toggledOff = toggleFavorite({
        id: 'p1',
        name: 'Mouse Ergonómico',
        price: 250000,
      });
      expect(toggledOff).toBe(false);
      expect(isProductFavorite('p1')).toBe(false);
      expect(getWishlistCount()).toBe(0);

      // Alternar (toggle) para agregar
      const toggledOn = toggleFavorite({
        id: 'p1',
        name: 'Mouse Ergonómico',
        price: 250000,
      });
      expect(toggledOn).toBe(true);
      expect(isProductFavorite('p1')).toBe(true);
      expect(getWishlistCount()).toBe(1);

      // Remover explícitamente
      const removed = removeFavorite('p1');
      expect(removed).toBe(true);
      expect(getWishlistCount()).toBe(0);
    });

    it('ProductCard alterna favoritos al hacer click en el botón de corazón', () => {
      const mockProduct: Product = {
        ...mockPhysicalProduct,
        id: 'p-test-card',
        name: 'Auriculares Inalámbricos Pro',
        category: 'Audio',
        price: 890000,
      };

      const toggleSpy = vi.fn();
      renderWithClient(
        <ProductCard product={mockProduct} onToggleFavorite={toggleSpy} />,
      );

      const favBtn = screen.getByRole('button', { name: /Agregar a favoritos/i });
      expect(favBtn).toBeInTheDocument();

      fireEvent.click(favBtn);
      expect(toggleSpy).toHaveBeenCalledWith('p-test-card');
      expect(isProductFavorite('p-test-card')).toBe(true);
    });
  });
});

describe('Product availability regression', () => {
  it('respects sellability across physical, digital and multiple variants', async () => {
    const { resolveProductAvailability } = await import(
      '../components/productPresentation'
    );
    const unavailable = { id: 'v1', sku: 'one', canBeSold: false };
    expect(
      resolveProductAvailability({ ...mockPhysicalProduct, variants: [unavailable] }),
    ).toBe('out-of-stock');
    expect(
      resolveProductAvailability({ ...mockDigitalProduct, variants: [unavailable] }),
    ).toBe('out-of-stock');
    expect(
      resolveProductAvailability({
        ...mockPhysicalProduct,
        variants: [
          unavailable,
          { id: 'v2', sku: 'two', canBeSold: true, availableStock: 10 },
        ],
      }),
    ).toBe('in-stock');
  });
});

describe('Gallery zoom and variant pricing', () => {
  it('uses a taller frame for portrait images', () => {
    const { container } = render(
      <ProductGallery images={['/portrait.jpg']} alt="Portrait" />,
    );
    const picture = screen.getByRole('img', { name: 'Portrait' });
    Object.defineProperty(picture, 'naturalWidth', { value: 400 });
    Object.defineProperty(picture, 'naturalHeight', { value: 800 });
    fireEvent.load(picture);
    expect(container.querySelector('figure > div')).toHaveClass(
      'aspect-[4/5]',
      'max-w-[52svh]',
    );
  });
  it('keeps the zoomed photo when arrow keys are pressed', () => {
    const { container } = render(
      <ProductGallery images={['/one.jpg', '/two.jpg']} alt="Product" />,
    );
    const dialog = container.querySelector('dialog');
    if (!dialog) throw new Error('Dialog missing');
    dialog.showModal = () => dialog.setAttribute('open', '');
    fireEvent.click(screen.getByRole('button', { name: 'Ampliar imagen de Product' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ampliar a 2x' }));
    const viewport = within(dialog).getByRole('button', {
      name: 'Reducir foto',
    }).parentElement;
    if (!viewport) throw new Error('Viewport missing');
    const scroll = vi.fn();
    viewport.scrollBy = scroll;
    fireEvent.keyDown(dialog, { key: 'ArrowRight' });
    fireEvent.keyDown(dialog, { key: 'ArrowLeft' });
    expect(
      within(dialog).getByRole('button', { name: 'Reducir a 1x' }),
    ).toBeInTheDocument();
    expect(within(dialog).getByText('1 / 2')).toBeInTheDocument();
    expect(scroll).toHaveBeenNthCalledWith(1, { left: 80, behavior: 'auto' });
    expect(scroll).toHaveBeenNthCalledWith(2, { left: -80, behavior: 'auto' });
  });
  it('keeps the price when a decimal format is ambiguous', async () => {
    mockParams = { productId: mockDigitalProduct.id };
    vi.spyOn(appServices.api, 'getProductById').mockResolvedValue({
      ...mockDigitalProduct,
      currency: 'USD',
      variants: [
        { id: 'default', sku: 'D', canBeSold: true, price: 5 },
        {
          id: 'other',
          sku: 'O',
          canBeSold: true,
          price: 42,
          attributes: [{ name: 'Valor', value: '$42.50 USD' }],
        },
      ],
    });
    vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([]);
    renderWithClient(<BuyerProductDetailPage />);
    const row = (await screen.findByRole('radio', { name: 'Valor: $42.50 USD' })).closest(
      'label',
    );
    expect(row?.textContent?.match(/\$42/g)).toHaveLength(2);
  });
  it('does not repeat a price already present in the variant attribute', async () => {
    mockParams = { productId: mockDigitalProduct.id };
    vi.spyOn(appServices.api, 'getProductById').mockResolvedValue({
      ...mockDigitalProduct,
      variants: [
        { id: 'default', sku: 'D', canBeSold: true, price: 5 },
        {
          id: 'size',
          sku: 'S',
          canBeSold: true,
          price: 42,
          attributes: [{ name: 'Talla', value: '42' }],
        },
        {
          id: 'capacity',
          sku: 'G',
          canBeSold: true,
          price: 256,
          attributes: [{ name: 'Capacidad', value: '256 GB' }],
        },
        {
          id: 'gift',
          sku: 'GIFT',
          canBeSold: true,
          price: 500000,
          attributes: [{ name: 'Cupo', value: 'Bono Digital $500.000 COP' }],
        },
        {
          id: 'usd',
          sku: 'USD',
          canBeSold: true,
          price: 42,
          attributes: [{ name: 'Valor', value: 'USD 42' }],
        },
        {
          id: 'fraction',
          sku: 'F',
          canBeSold: true,
          price: 1000.5,
          attributes: [{ name: 'Valor', value: '$1.000,50' }],
        },
        {
          id: 'a',
          sku: 'A',
          canBeSold: true,
          price: 50000,
          attributes: [{ name: 'Valor', value: '$50.000' }],
        },
        {
          id: 'b',
          sku: 'B',
          canBeSold: true,
          price: 100000,
          attributes: [{ name: 'Valor', value: '$100.000' }],
        },
        {
          id: 'c',
          sku: 'C',
          canBeSold: true,
          price: 150000,
          attributes: [{ name: 'Color', value: 'Azul' }],
        },
      ],
    });
    vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([]);
    renderWithClient(<BuyerProductDetailPage />);
    const radio = await screen.findByRole('radio', { name: 'Valor: $100.000' });
    expect(radio.closest('label')?.textContent?.match(/100\.000/g)).toHaveLength(1);
    expect(
      screen
        .getByRole('radio', { name: 'Cupo: Bono Digital $500.000 COP' })
        .closest('label')
        ?.textContent?.match(/500\.000/g),
    ).toHaveLength(1);
    expect(
      screen.getByRole('radio', { name: 'Valor: USD 42' }).closest('label'),
    ).toHaveTextContent('$42');
    expect(
      screen.getByRole('radio', { name: 'Talla: 42' }).closest('label'),
    ).toHaveTextContent('$42');
    expect(
      screen.getByRole('radio', { name: 'Capacidad: 256 GB' }).closest('label'),
    ).toHaveTextContent('$256');
    expect(
      screen
        .getByRole('radio', { name: 'Valor: $1.000,50' })
        .closest('label')
        ?.textContent?.match(/1\.000/g),
    ).toHaveLength(1);
    expect(
      screen.getByRole('radio', { name: 'Color: Azul' }).closest('label'),
    ).toHaveTextContent('$150.000');
  });
});
