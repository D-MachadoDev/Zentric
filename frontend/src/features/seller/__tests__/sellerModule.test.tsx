import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { appServices } from '../../../app/providers/appServices';
import {
  ApiError,
  type FulfillmentOrder,
  FulfillmentStatus,
  type Inventory,
  type Invoice,
  InvoiceType,
  type Order,
  type OrderListItem,
  OrderStatus,
  type Product,
  ProductStatus,
  ProductType,
  type ReturnRequest,
  ReturnStatus,
  type SellerOrderView,
  type Warehouse,
  WarehouseType,
} from '../../../core';
import * as SellerExports from '../index';
import {
  CreateProductPage,
  SellerDashboardPage,
  SellerFulfillmentsPage,
  SellerInventoryPage,
  SellerOrdersPage,
  SellerPayoutsPage,
  SellerProductDetailPage,
  SellerProductsPage,
  SellerProfilePage,
  SellerReturnsPage,
} from '../index';
import * as sellerApi from '../sellerApi';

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

// Mock del cliente HTTP del vendedor: sin backend en pruebas, el perfil y la
// billetera responden con datos vacíos y el guardado del perfil se resuelve.
vi.mock('../sellerApi', () => ({
  getSellerProfile: vi.fn().mockResolvedValue(null),
  updateSellerProfile: vi.fn().mockResolvedValue({
    storeName: 'Zentric MegaStore Colombia',
    logoUrl: null,
    isVerified: false,
  }),
  getSellerPayoutsSummary: vi.fn().mockResolvedValue(null),
  getSellerPayoutsHistory: vi.fn().mockResolvedValue([]),
}));

function renderWithClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

const mockProduct1: Product = {
  id: 'prod-1111-1111',
  name: 'Teclado Mecánico RGB',
  description: 'Teclado gamer con switches ópticos.',
  price: 250000,
  currency: 'COP',
  vendorId: 'vendor-1',
  type: ProductType.Physical,
  status: ProductStatus.Published,
  variants: [
    { id: 'var-1111-1111', sku: 'KB-RGB-01', canBeSold: true },
    { id: 'var-1111-2222', sku: 'KB-RGB-02', canBeSold: false },
  ],
  createdAt: new Date().toISOString(),
};

const mockProduct2: Product = {
  id: 'prod-2222-2222',
  name: 'Mouse Inalámbrico Pro',
  description: 'Mouse ultraligero 26000 DPI.',
  price: 180000,
  currency: 'COP',
  vendorId: 'vendor-1',
  type: ProductType.Physical,
  status: ProductStatus.Suspended,
  variants: [{ id: 'var-2222-1111', sku: 'MO-PRO-01', canBeSold: true }],
  createdAt: new Date().toISOString(),
};

const mockWarehouse1: Warehouse = {
  id: 'wh-1111-1111',
  name: 'Bodega Central Fontibón',
  location: 'Bodega Central Fontibón',
  capacity: 5000,
  type: WarehouseType.Marketplace,
  isActive: true,
  vendorId: null,
  createdAt: new Date().toISOString(),
};

const mockWarehouse2: Warehouse = {
  id: 'wh-2222-2222',
  name: 'Bodega Vendedor Chapinero',
  location: 'Bodega Vendedor Chapinero',
  capacity: 1200,
  type: WarehouseType.Vendor,
  isActive: true,
  vendorId: 'vendor-1',
  createdAt: new Date().toISOString(),
};

const mockInventory1: Inventory = {
  id: 'inv-1111-1111',
  variantId: 'var-1111-1111',
  warehouseId: 'wh-1111-1111',
  availableQuantity: 45,
  reservedQuantity: 5,
  usedQuantity: 2,
  damagedQuantity: 0,
  productName: 'Producto de prueba',
  sku: 'SKU-TEST-1',
};

const mockOrderListItem: OrderListItem = {
  id: 'order-1111-1111',
  status: OrderStatus.Paid,
  currency: 'COP',
  totalAmount: 500000,
  itemCount: 2,
  buyerId: null,
  items: [
    {
      id: 'item-1',
      variantId: 'var-1111-1111',
      quantity: 2,
      unitPrice: 250000,
      totalPrice: 500000,
    },
  ],
  createdAt: new Date().toISOString(),
};

const mockOrderListItem2: OrderListItem = {
  id: 'order-2222-2222',
  status: OrderStatus.Dispatched,
  currency: 'COP',
  totalAmount: 180000,
  itemCount: 1,
  buyerId: null,
  items: [],
  createdAt: new Date().toISOString(),
};

const mockSellerOrderView: SellerOrderView = {
  id: 'order-1111-1111',
  status: OrderStatus.Paid,
  currency: 'COP',
  items: [
    {
      id: 'item-1',
      variantId: 'var-1111-1111',
      quantity: 2,
      unitPrice: 250000,
      totalPrice: 500000,
    },
  ],
  vendorSubtotal: 500000,
  createdAt: new Date().toISOString(),
};

const mockFulfillment1: FulfillmentOrder = {
  id: 'ful-1111-1111',
  customerOrderId: 'order-1111-1111',
  vendorId: 'vendor-1',
  status: FulfillmentStatus.PendingPack,
  cancellationReason: null,
  shipments: [
    {
      id: 'ship-1',
      warehouseId: 'wh-1111-1111',
      trackingNumber: 'TRK-987654321',
    },
  ],
  createdAt: '2026-12-20T12:05:00.000Z',
};

const mockFulfillment2: FulfillmentOrder = {
  id: 'ful-2222-2222',
  customerOrderId: 'order-2222-2222',
  vendorId: 'vendor-1',
  status: FulfillmentStatus.Packed,
  cancellationReason: null,
  shipments: [],
  createdAt: '2026-12-20T12:04:00.000Z',
};

const mockFulfillment3: FulfillmentOrder = {
  id: 'ful-3333-3333',
  customerOrderId: 'order-3333-3333',
  vendorId: 'vendor-1',
  status: FulfillmentStatus.Dispatched,
  cancellationReason: null,
  shipments: [],
  createdAt: '2026-12-20T12:03:00.000Z',
};

const mockFulfillment4: FulfillmentOrder = {
  id: 'ful-4444-4444',
  customerOrderId: 'order-4444-4444',
  vendorId: 'vendor-1',
  status: FulfillmentStatus.Delivered,
  cancellationReason: null,
  shipments: [],
  createdAt: '2026-12-20T12:02:00.000Z',
};

const mockFulfillment5: FulfillmentOrder = {
  id: 'ful-5555-5555',
  customerOrderId: 'order-5555-5555',
  vendorId: 'vendor-1',
  status: FulfillmentStatus.Cancelled,
  cancellationReason: 'Quiebre de inventario reportado',
  shipments: [],
  createdAt: '2026-12-20T12:01:00.000Z',
};

const mockReturn1: ReturnRequest = {
  id: 'ret-1111-1111',
  customerOrderId: 'order-1111-1111',
  variantId: 'var-1111-1111',
  warehouseId: 'wh-1111-1111',
  quantity: 1,
  status: ReturnStatus.Requested,
  isGoodCondition: true,
  vendorApproved: false,
  createdAt: '2026-10-05T12:00:00.000Z',
};

const mockReturn2: ReturnRequest = {
  id: 'ret-2222-2222',
  customerOrderId: 'order-2222-2222',
  variantId: 'var-2222-1111',
  warehouseId: 'wh-2222-2222',
  quantity: 1,
  status: ReturnStatus.Requested,
  isGoodCondition: false,
  vendorApproved: false,
  createdAt: '2026-10-04T12:00:00.000Z',
};

const mockReturnApproved: ReturnRequest = {
  id: 'ret-3333-3333',
  customerOrderId: 'order-3333-3333',
  variantId: 'var-1111-1111',
  warehouseId: 'wh-1111-1111',
  quantity: 1,
  status: ReturnStatus.Approved,
  isGoodCondition: true,
  vendorApproved: true,
  createdAt: '2026-10-03T12:00:00.000Z',
};

const mockReturnRefunded: ReturnRequest = {
  id: 'ret-4444-4444',
  customerOrderId: 'order-4444-4444',
  variantId: 'var-1111-1111',
  warehouseId: 'wh-1111-1111',
  quantity: 1,
  status: ReturnStatus.Refunded,
  isGoodCondition: true,
  vendorApproved: true,
  createdAt: '2026-10-02T12:00:00.000Z',
};

const mockReturnRejected: ReturnRequest = {
  id: 'ret-5555-5555',
  customerOrderId: 'order-5555-5555',
  variantId: 'var-1111-1111',
  warehouseId: 'wh-1111-1111',
  quantity: 1,
  status: ReturnStatus.Rejected,
  isGoodCondition: false,
  vendorApproved: false,
  createdAt: '2026-10-01T12:00:00.000Z',
};

const mockVendorInvoice: Invoice = {
  id: 'inv-bill-1',
  customerOrderId: 'order-1111-1111',
  vendorId: 'vendor-1',
  type: InvoiceType.VendorDetail,
  totalAmount: 475000,
  currency: 'COP',
  issuedAt: new Date().toISOString(),
};

describe('Módulo del Vendedor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSearch = {};
    mockParams = {};

    // Defaults en appServices.api
    vi.spyOn(appServices.api, 'listProductsPaged').mockResolvedValue({
      items: [mockProduct1, mockProduct2],
      totalItems: 2,
      totalPages: 1,
      page: 0,
      size: 20,
    });
    vi.spyOn(appServices.api, 'getProductById').mockResolvedValue(mockProduct1);
    vi.spyOn(appServices.api, 'listWarehouses').mockResolvedValue([
      mockWarehouse1,
      mockWarehouse2,
    ]);
    vi.spyOn(appServices.api, 'listInventoriesPaged').mockImplementation(
      async (params) => {
        let items = [mockInventory1];
        if (params?.warehouseId) {
          items = items.filter((i) => i.warehouseId === params.warehouseId);
        }
        if (params?.search) {
          const s = params.search.toLowerCase();
          items = items.filter(
            (i) =>
              (i.productName || '').toLowerCase().includes(s) ||
              (i.sku || '').toLowerCase().includes(s),
          );
        }
        return {
          items,
          page: params?.page ?? 1,
          size: params?.size ?? 20,
          totalItems: items.length,
          totalPages: Math.ceil(items.length / 20) || 1,
        };
      },
    );
    vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([
      mockOrderListItem,
      mockOrderListItem2,
    ]);
    vi.spyOn(appServices.api, 'listOrdersPaged').mockResolvedValue({
      items: [mockOrderListItem, mockOrderListItem2],
      page: 0,
      size: 20,
      totalItems: 2,
      totalPages: 1,
    });
    vi.spyOn(appServices.api, 'getOrderById').mockResolvedValue(mockSellerOrderView);
    vi.spyOn(appServices.api, 'listFulfillmentsPaged').mockResolvedValue({
      items: [
        mockFulfillment1,
        mockFulfillment2,
        mockFulfillment3,
        mockFulfillment4,
        mockFulfillment5,
      ],
      page: 0,
      size: 20,
      totalItems: 5,
      totalPages: 1,
    });
    vi.spyOn(appServices.api, 'listReturnsPaged').mockResolvedValue({
      items: [
        mockReturn1,
        mockReturn2,
        mockReturnApproved,
        mockReturnRefunded,
        mockReturnRejected,
      ],
      page: 0,
      size: 20,
      totalItems: 5,
      totalPages: 1,
    });
    vi.spyOn(appServices.api, 'listInvoices').mockResolvedValue([mockVendorInvoice]);
  });

  // ── 1. Exportaciones canónicas de index.ts ─────────────────────────────
  it('exporta las 8 páginas requeridas en index.ts', () => {
    expect(SellerExports.SellerDashboardPage).toBeDefined();
    expect(SellerExports.SellerProductsPage).toBeDefined();
    expect(SellerExports.CreateProductPage).toBeDefined();
    expect(SellerExports.SellerProductDetailPage).toBeDefined();
    expect(SellerExports.SellerInventoryPage).toBeDefined();
    expect(SellerExports.SellerOrdersPage).toBeDefined();
    expect(SellerExports.SellerFulfillmentsPage).toBeDefined();
    expect(SellerExports.SellerReturnsPage).toBeDefined();
  });

  // ── 2. SellerDashboardPage ───────────────────────────────────────────
  describe('SellerDashboardPage', () => {
    it('renderiza el panel con KPIs de productos, liquidación y órdenes recientes', async () => {
      renderWithClient(<SellerDashboardPage />);

      expect(await screen.findByText('Consola del Vendedor')).toBeInTheDocument();
      expect(screen.getByText('Portal Comercial')).toBeInTheDocument();

      // Métricas
      expect(screen.getByText('Productos Publicados')).toBeInTheDocument();
      expect(screen.getByText('Despachos por Empacar')).toBeInTheDocument();

      // Pedidos recientes
      expect(screen.getByText('Pedidos Recientes de mis Productos')).toBeInTheDocument();
      expect(screen.getByText(/#order-11/i)).toBeInTheDocument();
    });

    it('renderiza el estado de error al fallar los servicios', async () => {
      vi.spyOn(appServices.api, 'listProductsPaged').mockRejectedValue(
        new Error('Fallo de red'),
      );
      renderWithClient(<SellerDashboardPage />);

      expect(await screen.findByText('Aviso del Catálogo')).toBeInTheDocument();
    });

    it('renderiza mensaje cuando no hay ventas recientes', async () => {
      vi.spyOn(appServices.api, 'listOrders').mockResolvedValue([]);
      renderWithClient(<SellerDashboardPage />);

      expect(
        await screen.findByText(
          'Sin ventas registradas recientemente en su cuenta de vendedor.',
        ),
      ).toBeInTheDocument();
    });
  });

  // ── 3. SellerProductsPage ────────────────────────────────────────────
  describe('SellerProductsPage', () => {
    it('renderiza productos en estado Published y Suspended con acciones de alternancia', async () => {
      const suspendSpy = vi
        .spyOn(appServices.api, 'suspendProduct')
        .mockResolvedValue(undefined);
      const publishSpy = vi
        .spyOn(appServices.api, 'publishProduct')
        .mockResolvedValue(undefined);

      renderWithClient(<SellerProductsPage />);

      expect(await screen.findByText('Mis Productos')).toBeInTheDocument();
      expect(screen.getByText('Teclado Mecánico RGB')).toBeInTheDocument();
      expect(screen.getByText('Mouse Inalámbrico Pro')).toBeInTheDocument();

      // Botón suspender en el producto publicado
      const suspendButton = screen.getByRole('button', { name: /Suspender/i });
      fireEvent.click(suspendButton);
      await waitFor(() => {
        expect(suspendSpy).toHaveBeenCalledWith('prod-1111-1111');
      });

      // Botón publicar en el producto suspendido
      const publishButton = screen.getByRole('button', { name: /Publicar/i });
      fireEvent.click(publishButton);
      await waitFor(() => {
        expect(publishSpy).toHaveBeenCalledWith('prod-2222-2222');
      });
    });

    it('permite filtrar por estado en pestañas y buscar por texto', async () => {
      renderWithClient(<SellerProductsPage />);

      expect(await screen.findByText('Teclado Mecánico RGB')).toBeInTheDocument();

      // Filtrar por tab "Suspendidos"
      const suspendedTab = screen.getByRole('button', { name: 'Suspendidos' });
      fireEvent.click(suspendedTab);

      expect(screen.queryByText('Teclado Mecánico RGB')).not.toBeInTheDocument();
      expect(screen.getByText('Mouse Inalámbrico Pro')).toBeInTheDocument();

      // Filtrar por tab "Publicados"
      const publishedTab = screen.getByRole('button', { name: 'Publicados' });
      fireEvent.click(publishedTab);

      expect(screen.getByText('Teclado Mecánico RGB')).toBeInTheDocument();
      expect(screen.queryByText('Mouse Inalámbrico Pro')).not.toBeInTheDocument();

      // Volver a "Todos"
      const allTab = screen.getByRole('button', { name: 'Todos' });
      fireEvent.click(allTab);

      const searchInput = screen.getByPlaceholderText(/Buscar por nombre o descripción/i);
      fireEvent.change(searchInput, { target: { value: 'Mouse' } });

      expect(screen.queryByText('Teclado Mecánico RGB')).not.toBeInTheDocument();
      expect(screen.getByText('Mouse Inalámbrico Pro')).toBeInTheDocument();
    });

    it('renderiza estado vacío cuando no hay coincidencias y permite limpiar filtros', async () => {
      renderWithClient(<SellerProductsPage />);

      expect(await screen.findByText('Teclado Mecánico RGB')).toBeInTheDocument();

      const searchInput = screen.getByPlaceholderText(/Buscar por nombre o descripción/i);
      fireEvent.change(searchInput, { target: { value: 'InexistenteXYZ' } });

      expect(screen.getByText('No se encontraron productos')).toBeInTheDocument();

      const clearBtn = screen.getByRole('button', { name: 'Limpiar filtros' });
      fireEvent.click(clearBtn);

      expect(screen.getByText('Teclado Mecánico RGB')).toBeInTheDocument();
    });

    it('muestra error y permite reintentar cuando falla la carga, soporta productos digitales sin descripción y catálogo vacío', async () => {
      vi.spyOn(appServices.api, 'listProductsPaged').mockRejectedValueOnce(
        new Error('Fallo de catálogo'),
      );
      const { unmount } = renderWithClient(<SellerProductsPage />);

      expect(
        await screen.findByText('Error al cargar catálogo propio'),
      ).toBeInTheDocument();
      expect(screen.getByText('Fallo de catálogo')).toBeInTheDocument();
      const retryBtn = screen.getByRole('button', { name: /Reintentar/i });
      fireEvent.click(retryBtn);

      unmount();
      vi.spyOn(appServices.api, 'listProductsPaged').mockResolvedValueOnce({
        items: [
          {
            ...mockProduct1,
            type: ProductType.Digital,
            description: '',
          },
        ],
        totalItems: 1,
        totalPages: 1,
        page: 0,
        size: 20,
      });
      const { unmount: unmount2 } = renderWithClient(<SellerProductsPage />);
      expect(await screen.findByText('Digital')).toBeInTheDocument();
      expect(screen.getByText('Sin descripción provista.')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Refrescar/i }));

      unmount2();
      vi.spyOn(appServices.api, 'listProductsPaged').mockResolvedValueOnce({
        items: [],
        totalItems: 0,
        totalPages: 0,
        page: 0,
        size: 20,
      });
      renderWithClient(<SellerProductsPage />);
      expect(
        await screen.findByText(
          'Aún no tiene productos registrados en su catálogo de vendedor.',
        ),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Crear Producto' }));
    });

    it('ordena alfabéticamente en español las categorías con tildes (localeCompare) y filtra por categoría', async () => {
      vi.spyOn(appServices.api, 'listProductsPaged').mockResolvedValueOnce({
        items: [
          { ...mockProduct1, id: 'cat-z', name: 'Tenis Urbanos', category: 'Zapatos' },
          { ...mockProduct1, id: 'cat-a', name: 'Parlante Estudio', category: 'Áudio' },
          { ...mockProduct1, id: 'cat-b', name: 'Sérum Facial', category: 'Belleza' },
        ],
        totalItems: 3,
        totalPages: 1,
        page: 0,
        size: 20,
      });

      renderWithClient(<SellerProductsPage />);
      expect(await screen.findByText('Tenis Urbanos')).toBeInTheDocument();

      const categorySelect = screen.getByLabelText(
        'Filtrar por categoría',
      ) as HTMLSelectElement;
      const optionLabels = Array.from(categorySelect.options).map(
        (opt) => opt.textContent,
      );
      expect(optionLabels).toEqual(['Categoría: Todas', 'Áudio', 'Belleza', 'Zapatos']);

      fireEvent.change(categorySelect, { target: { value: 'Áudio' } });
      expect(screen.getByText('Parlante Estudio')).toBeInTheDocument();
      expect(screen.queryByText('Tenis Urbanos')).not.toBeInTheDocument();
    });
  });

  // ── 4. CreateProductPage ─────────────────────────────────────────────
  describe('CreateProductPage', () => {
    it('valida campos obligatorios y la regla ADR-0003 (al menos una variante para productos físicos)', async () => {
      renderWithClient(<CreateProductPage />);

      expect(screen.getByText('Dar de Alta Nuevo Producto')).toBeInTheDocument();

      // Enviar sin nombre ni precio
      const submitBtn = screen.getByRole('button', {
        name: /Publicar en Catálogo del Vendedor/i,
      });
      fireEvent.click(submitBtn);

      expect(
        await screen.findByText('El nombre del producto es obligatorio.'),
      ).toBeInTheDocument();

      // Completar nombre
      const nameInput = screen.getByPlaceholderText(/Ej\. Monitor Curvo/i);
      fireEvent.change(nameInput, { target: { value: 'Monitor 4K HDR' } });
      fireEvent.click(submitBtn);

      expect(
        await screen.findByText('El precio base debe ser un valor positivo.'),
      ).toBeInTheDocument();

      // Completar precio pero sin SKU en la variante
      const priceInput = screen.getByPlaceholderText('0.00');
      fireEvent.change(priceInput, { target: { value: '1500000' } });
      fireEvent.click(submitBtn);

      expect(
        await screen.findByText(
          /Los productos físicos deben contener al menos una variante con SKU/i,
        ),
      ).toBeInTheDocument();
    });

    it('permite añadir variantes dinámicas, cambiar atributos y eliminar variantes adicionales', async () => {
      renderWithClient(<CreateProductPage />);

      fireEvent.click(screen.getByText(/Producto con Variantes/i));

      const addVarBtn = screen.getByRole('button', { name: /Añadir Variante/i });
      fireEvent.click(addVarBtn);

      expect(screen.getByText('Variante #2')).toBeInTheDocument();

      // Modificar la variante 2
      const attrNameInputs = screen.getAllByPlaceholderText('Nombre');
      const attrValueInputs = screen.getAllByPlaceholderText('Valor');
      fireEvent.change(attrNameInputs[1]!, { target: { value: 'Resolución' } });
      fireEvent.change(attrValueInputs[1]!, { target: { value: '3840x2160' } });

      // Eliminar la variante 2
      const removeButtons = screen
        .getAllByRole('button')
        .filter((b) => b.querySelector('svg.lucide-trash-2'));
      if (removeButtons.length > 0 && removeButtons[0]) {
        fireEvent.click(removeButtons[0]);
      }
      expect(screen.queryByText('Variante #2')).not.toBeInTheDocument();
    });

    it('crea exitosamente un producto físico con variantes válidas', async () => {
      const createSpy = vi.spyOn(appServices.api, 'createProduct').mockResolvedValue({
        productId: 'prod-9999-9999',
        variantIds: ['var-9999-1111'],
      });

      renderWithClient(<CreateProductPage />);

      fireEvent.change(screen.getByPlaceholderText(/Ej\. Monitor Curvo/i), {
        target: { value: 'Monitor 4K HDR' },
      });
      fireEvent.change(screen.getByPlaceholderText('0.00'), {
        target: { value: '1500000' },
      });
      fireEvent.change(screen.getByPlaceholderText('SKU-REF-01'), {
        target: { value: 'MON-4K-01' },
      });

      const submitBtn = screen.getByRole('button', {
        name: /Publicar en Catálogo del Vendedor/i,
      });
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(createSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            name: 'Monitor 4K HDR',
            priceAmount: 1500000,
            type: ProductType.Physical,
            category: 'tecnologia',
          }),
        );
      });

      expect(
        await screen.findByText('¡Producto Registrado con Éxito!'),
      ).toBeInTheDocument();
      expect(screen.getByText(/prod-9999-9999/)).toBeInTheDocument();
    });

    it('permite seleccionar categoría personalizada al crear producto (audio, hogar, moda...)', async () => {
      const createSpy = vi.spyOn(appServices.api, 'createProduct').mockResolvedValue({
        productId: 'prod-aud-2222',
        variantIds: ['var-aud-1111'],
      });

      renderWithClient(<CreateProductPage />);

      fireEvent.change(screen.getByPlaceholderText(/Ej\. Monitor Curvo/i), {
        target: { value: 'Audífonos Noise Cancelling' },
      });
      fireEvent.change(
        screen.getByRole('combobox', { name: /Categoría del Producto/i }),
        {
          target: { value: 'audio' },
        },
      );
      fireEvent.change(screen.getByPlaceholderText('0.00'), {
        target: { value: '800000' },
      });
      fireEvent.change(screen.getByPlaceholderText('SKU-REF-01'), {
        target: { value: 'AUD-NC-01' },
      });

      const submitBtn = screen.getByRole('button', {
        name: /Publicar en Catálogo del Vendedor/i,
      });
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(createSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            name: 'Audífonos Noise Cancelling',
            category: 'audio',
            priceAmount: 800000,
          }),
        );
      });
    });

    it('permite crear productos de tipo digital', async () => {
      const createSpy = vi.spyOn(appServices.api, 'createProduct').mockResolvedValue({
        productId: 'prod-dig-1111',
        variantIds: [],
      });

      renderWithClient(<CreateProductPage />);

      // Seleccionar tipo digital
      const digitalCard = screen.getByText('Digital');
      fireEvent.click(digitalCard);

      fireEvent.change(screen.getByPlaceholderText(/Ej\. Monitor Curvo/i), {
        target: { value: 'Licencia Software Pro' },
      });
      fireEvent.change(screen.getByPlaceholderText('0.00'), {
        target: { value: '250000' },
      });

      const submitBtn = screen.getByRole('button', {
        name: /Publicar en Catálogo del Vendedor/i,
      });
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(createSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            name: 'Licencia Software Pro',
            type: ProductType.Digital,
          }),
        );
      });

      expect(
        await screen.findByText('¡Producto Registrado con Éxito!'),
      ).toBeInTheDocument();
    });

    it('muestra alerta cuando la mutación createProduct falla', async () => {
      vi.spyOn(appServices.api, 'createProduct').mockRejectedValue(
        new Error('SKU duplicado en base de datos'),
      );
      renderWithClient(<CreateProductPage />);

      fireEvent.change(screen.getByPlaceholderText(/Ej\. Monitor Curvo/i), {
        target: { value: 'Monitor 4K HDR' },
      });
      fireEvent.change(screen.getByPlaceholderText('0.00'), {
        target: { value: '1500000' },
      });
      fireEvent.change(screen.getByPlaceholderText('SKU-REF-01'), {
        target: { value: 'MON-4K-01' },
      });

      const submitBtn = screen.getByRole('button', {
        name: /Publicar en Catálogo del Vendedor/i,
      });
      fireEvent.click(submitBtn);

      expect(
        await screen.findByText('SKU duplicado en base de datos'),
      ).toBeInTheDocument();
    });
  });

  // ── 5. SellerProductDetailPage ───────────────────────────────────────
  describe('SellerProductDetailPage', () => {
    it('muestra ficha técnica y tabla de variantes del producto y permite suspender', async () => {
      mockParams = { productId: 'prod-1111-1111' };
      const suspendSpy = vi
        .spyOn(appServices.api, 'suspendProduct')
        .mockResolvedValue(undefined);
      renderWithClient(<SellerProductDetailPage />);

      expect(await screen.findByText('Teclado Mecánico RGB')).toBeInTheDocument();
      expect(screen.getByText(/KB-RGB-01/i)).toBeInTheDocument();
      expect(screen.getByText(/KB-RGB-02/i)).toBeInTheDocument();

      const toggleBtn = screen.getByRole('button', { name: /Suspender Venta/i });
      fireEvent.click(toggleBtn);
      await waitFor(() => {
        expect(suspendSpy).toHaveBeenCalledWith('prod-1111-1111');
      });
    });

    it('permite alternar producto de suspendido a publicado y soporta producto Digital', async () => {
      mockParams = { productId: 'prod-2222-2222' };
      vi.spyOn(appServices.api, 'getProductById').mockResolvedValue({
        ...mockProduct2,
        type: ProductType.Digital,
        description: '',
        variants: [],
      });
      const publishSpy = vi
        .spyOn(appServices.api, 'publishProduct')
        .mockResolvedValue(undefined);

      renderWithClient(<SellerProductDetailPage />);

      expect(await screen.findByText('Mouse Inalámbrico Pro')).toBeInTheDocument();

      const toggleBtn = screen.getByRole('button', { name: /Publicar Producto/i });
      fireEvent.click(toggleBtn);

      await waitFor(() => {
        expect(publishSpy).toHaveBeenCalledWith('prod-2222-2222');
      });
    });

    it('muestra alerta de error si el producto no se encuentra', async () => {
      mockParams = { productId: 'prod-inexistente' };
      vi.spyOn(appServices.api, 'getProductById').mockRejectedValue(
        new Error('No encontrado'),
      );

      renderWithClient(<SellerProductDetailPage />);

      expect(await screen.findByText('Error al cargar el producto')).toBeInTheDocument();
      expect(screen.getByText('No encontrado')).toBeInTheDocument();
    });

    it('permite editar el producto validando campos y guardar cambios', async () => {
      mockParams = { productId: 'prod-1111-1111' };
      const updateSpy = vi
        .spyOn(appServices.api, 'updateProduct')
        .mockResolvedValue(undefined);

      renderWithClient(<SellerProductDetailPage />);
      expect(await screen.findByText('Teclado Mecánico RGB')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /Editar/i }));

      const nameInput = screen.getByLabelText(/Nombre/i);
      fireEvent.change(nameInput, { target: { value: '   ' } });
      fireEvent.click(screen.getByRole('button', { name: /Guardar Cambios/i }));
      expect(
        await screen.findByText('El nombre del producto es obligatorio.'),
      ).toBeInTheDocument();

      fireEvent.change(nameInput, { target: { value: 'Teclado Pro V2' } });
      fireEvent.change(screen.getByLabelText(/Precio base \(COP\)/i), {
        target: { value: '0' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Guardar Cambios/i }));
      expect(
        await screen.findByText('El precio debe ser un valor positivo.'),
      ).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText(/Precio base \(COP\)/i), {
        target: { value: '390000' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Guardar Cambios/i }));

      await waitFor(() => {
        expect(updateSpy).toHaveBeenCalledWith(
          'prod-1111-1111',
          expect.objectContaining({
            name: 'Teclado Pro V2',
            priceAmount: 390000,
          }),
        );
      });
    });

    it('permite agregar una nueva variante validando SKU duplicado y atributos', async () => {
      mockParams = { productId: 'prod-1111-1111' };
      const addVarSpy = vi
        .spyOn(appServices.api, 'addProductVariant')
        .mockResolvedValue('var-new-1');

      renderWithClient(<SellerProductDetailPage />);
      expect(await screen.findByText('Teclado Mecánico RGB')).toBeInTheDocument();

      const submitBtn = screen.getByRole('button', {
        name: /Crear Variante con Precio/i,
      });

      // SKU duplicado existente (KB-RGB-01)
      fireEvent.change(screen.getByLabelText(/Código SKU/i), {
        target: { value: 'KB-RGB-01' },
      });
      fireEvent.click(submitBtn);
      expect(
        await screen.findByText(/Ya existe una variante con el SKU "KB-RGB-01"/i),
      ).toBeInTheDocument();

      // Atributos obligatorios
      fireEvent.change(screen.getByLabelText(/Código SKU/i), {
        target: { value: 'KB-RGB-99' },
      });
      fireEvent.click(submitBtn);
      expect(
        await screen.findByText(/Debe definir al menos un atributo/i),
      ).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText(/Atributo/i), {
        target: { value: 'Switch' },
      });
      fireEvent.change(screen.getByLabelText(/Valor/i), {
        target: { value: 'Tactile Brown' },
      });
      fireEvent.change(screen.getByLabelText(/Código SKU/i), {
        target: { value: 'KB-RGB-99' },
      });
      fireEvent.change(screen.getByLabelText(/Precio SKU/i), {
        target: { value: '375000' },
      });
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(addVarSpy).toHaveBeenCalledWith('prod-1111-1111', {
          sku: 'KB-RGB-99',
          attributes: [{ name: 'Switch', value: 'Tactile Brown' }],
          priceAmount: 375000,
        });
      });
    });

    it('cubre campos opcionales, cancelación, regeneración de SKU y errores de API', async () => {
      mockParams = { productId: 'prod-1111-1111' };
      vi.spyOn(appServices.api, 'updateProduct').mockRejectedValue(
        new Error('Error actualizando producto'),
      );
      vi.spyOn(appServices.api, 'addProductVariant').mockRejectedValue(
        Object.assign(new Error('Fallo variante'), {
          userMessage: 'SKU rechazado por backend',
        }),
      );

      renderWithClient(<SellerProductDetailPage />);
      expect(await screen.findByText('Teclado Mecánico RGB')).toBeInTheDocument();

      // Edición: cambiar descripción, imagen, categoría, guardar (falla) y cancelar
      fireEvent.click(screen.getByRole('button', { name: /Editar/i }));
      fireEvent.change(screen.getByLabelText(/Descripción/i), {
        target: { value: 'Nueva descripción' },
      });
      fireEvent.change(screen.getByLabelText(/Imagen URL/i), {
        target: { value: 'https://cdn.test/kb.jpg' },
      });
      fireEvent.change(screen.getByLabelText(/Categoría/i), {
        target: { value: 'Periféricos' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Guardar Cambios/i }));
      expect(await screen.findByText('Error actualizando producto')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Cancelar/i }));

      // Variante: regenerar SKU y manejar error de API
      fireEvent.change(screen.getByLabelText(/Atributo/i), {
        target: { value: 'Color' },
      });
      fireEvent.change(screen.getByLabelText(/Valor/i), { target: { value: 'Negro' } });
      const regenBtn = screen.queryByRole('button', { name: /Regenerar|Auto/i });
      if (regenBtn) fireEvent.click(regenBtn);
      fireEvent.change(screen.getByLabelText(/Código SKU/i), {
        target: { value: 'KB-ERR-01' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Crear Variante con Precio/i }));
      expect(await screen.findByText('SKU rechazado por backend')).toBeInTheDocument();
    });
  });

  // ── 6. SellerInventoryPage ───────────────────────────────────────────
  describe('SellerInventoryPage', () => {
    it('muestra posiciones de existencias y formulario para ingresar stock', async () => {
      renderWithClient(<SellerInventoryPage />);

      expect(await screen.findByText('Existencias y Abastecimiento')).toBeInTheDocument();
      expect(screen.getAllByText('Bodega Central Fontibón')[0]).toBeInTheDocument();
      expect(screen.getByText('45')).toBeInTheDocument(); // disponible
      expect(screen.getByText('5')).toBeInTheDocument(); // reservado

      expect(screen.getByText('Ingreso de Stock')).toBeInTheDocument();
    });

    it('permite filtrar por bodega física y buscar por SKU', async () => {
      renderWithClient(<SellerInventoryPage />);

      expect(await screen.findByText('Existencias y Abastecimiento')).toBeInTheDocument();

      const warehouseSelect = screen.getByLabelText(/Filtrar por bodega/i);
      fireEvent.change(warehouseSelect, { target: { value: 'wh-2222-2222' } });

      expect(
        await screen.findByText('No hay existencias registradas'),
      ).toBeInTheDocument();
    });

    it('permite abastecer stock en bodega validando cantidad mayor a cero', async () => {
      const addStockSpy = vi
        .spyOn(appServices.api, 'addStock')
        .mockResolvedValue('inv-new');
      renderWithClient(<SellerInventoryPage />);

      expect(await screen.findByText('Ingreso de Stock')).toBeInTheDocument();

      // Completar formulario
      const variantSelect = screen.getByLabelText(/Seleccionar variante de producto/i);
      fireEvent.change(variantSelect, { target: { value: 'var-1111-1111' } });

      const warehouseSelect = screen.getByLabelText(/Seleccionar bodega/i);
      fireEvent.change(warehouseSelect, { target: { value: 'wh-1111-1111' } });

      const quantityInput = screen.getByDisplayValue('1');
      fireEvent.change(quantityInput, { target: { value: '25' } });

      const submitBtn = screen.getByRole('button', { name: /Ingresar Existencias/i });
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(addStockSpy).toHaveBeenCalledWith({
          variantId: 'var-1111-1111',
          warehouseId: 'wh-1111-1111',
          quantity: 25,
        });
      });

      expect(
        await screen.findByText(/Ingreso de 25 unidades registrado/i),
      ).toBeInTheDocument();
    });

    it('filtra inventario por término de búsqueda y bodega, y permite refrescar', async () => {
      renderWithClient(<SellerInventoryPage />);

      expect(await screen.findByText('Existencias y Abastecimiento')).toBeInTheDocument();

      // Buscar por texto
      const searchInput = screen.getByPlaceholderText(/Buscar.*producto.*SKU/i);
      fireEvent.change(searchInput, { target: { value: 'SKU-TEST-1' } });
      expect(await screen.findByText(/SKU-TEST-1/i)).toBeInTheDocument();

      // Filtrar por bodega
      const whFilter = screen.getByLabelText(/Filtrar por bodega/i);
      fireEvent.change(whFilter, { target: { value: 'wh-1111-1111' } });
      expect(await screen.findByText(/SKU-TEST-1/i)).toBeInTheDocument();

      // Botón refrescar
      const refreshBtn = screen.getByRole('button', { name: /Refrescar/i });
      fireEvent.click(refreshBtn);
    });

    it('muestra error de validación cuando falta variante, bodega o cantidad es inválida', async () => {
      renderWithClient(<SellerInventoryPage />);

      const submitBtn = await screen.findByRole('button', {
        name: /Ingresar Existencias/i,
      });

      // 1. Sin variante
      fireEvent.click(submitBtn);
      expect(
        await screen.findByText('Debe especificar el identificador de la variante.'),
      ).toBeInTheDocument();

      // 2. Con variante pero sin bodega
      const customVariantInput = screen.getByPlaceholderText('ID de Variante (UUID)');
      fireEvent.change(customVariantInput, { target: { value: 'var-9999-9999' } });
      fireEvent.click(submitBtn);
      expect(
        await screen.findByText('Debe seleccionar una bodega de destino.'),
      ).toBeInTheDocument();

      // 3. Con bodega pero cantidad menor o igual a cero
      const warehouseSelect = screen.getByLabelText(/Seleccionar bodega/i);
      fireEvent.change(warehouseSelect, { target: { value: 'wh-1111-1111' } });

      const qtyInput = screen.getByDisplayValue('1');
      fireEvent.change(qtyInput, { target: { value: '0' } });
      fireEvent.click(submitBtn);
      expect(
        await screen.findByText(
          'La cantidad a ingresar debe ser mayor que cero (INV-01).',
        ),
      ).toBeInTheDocument();
    });

    it('muestra error y permite reintentar cuando falla la carga', async () => {
      vi.spyOn(appServices.api, 'listInventoriesPaged').mockRejectedValue(
        new Error('Fallo de inventario'),
      );
      renderWithClient(<SellerInventoryPage />);

      expect(
        await screen.findByText('Error al cargar el inventario'),
      ).toBeInTheDocument();
      expect(screen.getByText('Fallo de inventario')).toBeInTheDocument();
      const retryBtn = screen.getByRole('button', { name: /Reintentar/i });
      expect(retryBtn).toBeInTheDocument();
    });

    it('muestra alerta cuando la mutación addStock falla y cubre filtros, estados vacíos y fallbacks de mapeo', async () => {
      vi.spyOn(appServices.api, 'listInventoriesPaged').mockImplementation(
        async (params) => {
          if (params?.search === 'Inexistente') {
            return { items: [], page: 1, size: 20, totalItems: 0, totalPages: 1 };
          }
          return {
            items: [
              {
                id: 'inv-unknown-1',
                variantId: 'var-unknown-9999',
                warehouseId: 'wh-unknown-9999',
                availableQuantity: 10,
                reservedQuantity: 0,
                usedQuantity: 0,
                damagedQuantity: 0,
                productName: '',
                sku: 'SKU-HUERFANO',
              },
            ],
            page: 1,
            size: 20,
            totalItems: 1,
            totalPages: 1,
          };
        },
      );
      vi.spyOn(appServices.api, 'addStock').mockRejectedValue(
        new ApiError(400, 'Capacidad excedida en bodega'),
      );
      renderWithClient(<SellerInventoryPage />);

      expect(await screen.findByText('Variante Registrada')).toBeInTheDocument();
      expect(screen.getByText('Bodega Física')).toBeInTheDocument();

      // Escribir ID de variante en el input manual
      fireEvent.change(screen.getByPlaceholderText(/ID de Variante \(UUID\)/i), {
        target: { value: 'var-1111-1111' },
      });

      const warehouseSelect = screen.getByLabelText(/Seleccionar bodega/i);
      fireEvent.change(warehouseSelect, { target: { value: 'wh-1111-1111' } });

      const submitBtn = screen.getByRole('button', { name: /Ingresar Existencias/i });
      fireEvent.click(submitBtn);

      expect(await screen.findByText('Capacidad excedida en bodega')).toBeInTheDocument();

      // Filtrar por texto y por bodega para estado vacío con filtros
      fireEvent.change(screen.getByPlaceholderText(/Buscar.*producto.*SKU/i), {
        target: { value: 'Inexistente' },
      });
      expect(
        await screen.findByText(
          'No hay inventarios que coincidan con los filtros aplicados.',
        ),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Refrescar/i }));
    });

    it('muestra mensaje vacío inicial cuando no existen posiciones de inventario', async () => {
      vi.spyOn(appServices.api, 'listInventoriesPaged').mockResolvedValue({
        items: [],
        page: 0,
        size: 20,
        totalItems: 0,
        totalPages: 0,
      });
      renderWithClient(<SellerInventoryPage />);

      expect(
        await screen.findByText(
          'Aún no has registrado existencias de tus variantes en ninguna bodega física.',
        ),
      ).toBeInTheDocument();
    });
  });

  // ── 7. SellerOrdersPage ──────────────────────────────────────────────
  describe('SellerOrdersPage', () => {
    it('muestra pedidos con SellerOrderView sin PII del comprador (ADR-0013)', async () => {
      renderWithClient(<SellerOrdersPage />);

      expect(await screen.findByText('Pedidos Recibidos')).toBeInTheDocument();
      expect(screen.getByText(/#order-11/i)).toBeInTheDocument();

      // Ficha de liquidación en el frame derecho
      expect(screen.getByText('Detalle de Liquidación')).toBeInTheDocument();
      expect(screen.getByText('Subtotal Vendedor')).toBeInTheDocument();
      expect(screen.getAllByText(/ADR-0013/i).length).toBeGreaterThanOrEqual(1);
    });

    it('permite seleccionar otro pedido del listado y soporta vendorSubtotal y líneas vacías', async () => {
      vi.spyOn(appServices.api, 'getOrderById').mockResolvedValue({
        id: 'order-2222-2222',
        status: OrderStatus.Paid,
        currency: 'COP',
        vendorSubtotal: 120000,
        items: [],
        createdAt: new Date().toISOString(),
      } as unknown as Order);

      renderWithClient(<SellerOrdersPage />);

      expect(await screen.findByText('Pedidos Recibidos')).toBeInTheDocument();

      const secondOrderCard = screen.getByText(/#order-22/i);
      fireEvent.click(secondOrderCard);

      expect(
        await screen.findByText('Sin líneas de variantes especificadas.'),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Refrescar/i }));
    });

    it('permite filtrar pedidos por estado, buscar por texto y ver estado vacío sin filtros', async () => {
      const { unmount } = renderWithClient(<SellerOrdersPage />);

      expect(await screen.findByText('Pedidos Recibidos')).toBeInTheDocument();

      fireEvent.change(screen.getByPlaceholderText(/Buscar por ID de pedido/i), {
        target: { value: 'order-11' },
      });

      const filterSelect = screen.getByLabelText(/Filtrar por estado del pedido/i);
      fireEvent.change(filterSelect, { target: { value: OrderStatus.Cancelled } });

      expect(await screen.findByText('No hay pedidos registrados')).toBeInTheDocument();
      expect(
        screen.getByText('Selecciona un pedido para inspeccionar su liquidación.'),
      ).toBeInTheDocument();

      unmount();
      vi.spyOn(appServices.api, 'listOrdersPaged').mockResolvedValue({
        items: [],
        page: 0,
        size: 20,
        totalItems: 0,
        totalPages: 0,
      });
      renderWithClient(<SellerOrdersPage />);
      expect(
        await screen.findByText(
          'Aún no se han recibido compras que contengan productos de tu catálogo.',
        ),
      ).toBeInTheDocument();
    });

    it('muestra error y permite reintentar cuando falla la carga', async () => {
      vi.spyOn(appServices.api, 'listOrdersPaged').mockRejectedValue(
        new Error('Fallo de pedidos'),
      );
      renderWithClient(<SellerOrdersPage />);

      expect(await screen.findByText('Error al cargar pedidos')).toBeInTheDocument();
      expect(screen.getByText('Fallo de pedidos')).toBeInTheDocument();
      const retryBtn = screen.getByRole('button', { name: /Reintentar/i });
      fireEvent.click(retryBtn);
    });
  });

  // ── 8. SellerFulfillmentsPage ────────────────────────────────────────
  describe('SellerFulfillmentsPage', () => {
    it('muestra cola de despachos, permite empacar y despachar, y oculta la entrega', async () => {
      const packSpy = vi
        .spyOn(appServices.api, 'packFulfillment')
        .mockResolvedValue(undefined);
      const dispatchSpy = vi
        .spyOn(appServices.api, 'dispatchFulfillment')
        .mockResolvedValue(undefined);

      renderWithClient(<SellerFulfillmentsPage />);

      expect(await screen.findByText('Cola de Despachos Propios')).toBeInTheDocument();

      // Primer despacho en PendingPack
      const packBtn = screen.getByRole('button', { name: /Registrar Empaque/i });
      expect(packBtn).toBeInTheDocument();
      fireEvent.click(packBtn);
      await waitFor(() => {
        expect(packSpy).toHaveBeenCalledWith('ful-1111-1111');
      });

      // Segundo despacho en Packed
      const packedOrder = screen.getByText(/Despacho #ful-2222/i);
      fireEvent.click(packedOrder);

      const dispatchBtn = await screen.findByRole('button', {
        name: /Despachar Paquete/i,
      });
      fireEvent.click(dispatchBtn);
      await waitFor(() => {
        expect(dispatchSpy).toHaveBeenCalledWith('ful-2222-2222');
      });

      // Tercer despacho en Dispatched
      const dispatchedOrder = screen.getByText(/Despacho #ful-3333/i);
      fireEvent.click(dispatchedOrder);

      expect(
        await screen.findByText('En Tránsito hacia el Comprador'),
      ).toBeInTheDocument();

      // Cuarto despacho en Delivered
      const deliveredOrder = screen.getByText(/Despacho #ful-4444/i);
      fireEvent.click(deliveredOrder);
      expect(await screen.findByText('Entrega Certificada')).toBeInTheDocument();

      // Quinto despacho en Cancelled
      const cancelledOrder = screen.getByText(/Despacho #ful-5555/i);
      fireEvent.click(cancelledOrder);
      expect(await screen.findByText('Despacho Cancelado')).toBeInTheDocument();

      // Invariante de seguridad: NO debe existir botón para certificar entrega
      expect(screen.queryByRole('button', { name: /Entregar/i })).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: /Certificar Entrega/i }),
      ).not.toBeInTheDocument();
    });

    it('permite reportar quiebre por stock fantasma (cancel-ghost-stock)', async () => {
      const ghostSpy = vi
        .spyOn(appServices.api, 'cancelGhostStock')
        .mockResolvedValue(true);
      renderWithClient(<SellerFulfillmentsPage />);

      expect(await screen.findByText('Cola de Despachos Propios')).toBeInTheDocument();

      const openGhostBtn = await screen.findByRole('button', {
        name: /Reportar Quiebre de Stock Fantasma/i,
      });
      fireEvent.click(openGhostBtn);

      expect(screen.getByText('Reporte de Stock Fantasma')).toBeInTheDocument();

      // Completar formulario de quiebre
      const variantInput = screen.getByPlaceholderText(/UUID de la variante/i);
      fireEvent.change(variantInput, { target: { value: 'var-1111-1111' } });

      const warehouseSelect = screen.getByLabelText(
        /Seleccionar bodega física del quiebre/i,
      );
      fireEvent.change(warehouseSelect, { target: { value: 'wh-1111-1111' } });

      const confirmBtn = screen.getByRole('button', { name: /Confirmar Quiebre/i });
      fireEvent.click(confirmBtn);

      await waitFor(() => {
        expect(ghostSpy).toHaveBeenCalledWith({
          fulfillmentOrderId: 'ful-1111-1111',
          variantId: 'var-1111-1111',
          warehouseId: 'wh-1111-1111',
          quantityToCancel: 1,
        });
      });

      expect(
        await screen.findByText(/Quiebre de stock fantasma reportado/i),
      ).toBeInTheDocument();
    });

    it('valida campos obligatorios y permite cancelar el modal de stock fantasma', async () => {
      renderWithClient(<SellerFulfillmentsPage />);

      expect(await screen.findByText('Cola de Despachos Propios')).toBeInTheDocument();

      // Abrir modal
      const openGhostBtn = await screen.findByRole('button', {
        name: /Reportar Quiebre de Stock Fantasma/i,
      });
      fireEvent.click(openGhostBtn);
      expect(screen.getByText('Reporte de Stock Fantasma')).toBeInTheDocument();

      // Click botón 'Cancelar'
      const cancelBtn = screen.getByRole('button', { name: 'Cancelar' });
      fireEvent.click(cancelBtn);
      expect(screen.queryByText('Reporte de Stock Fantasma')).not.toBeInTheDocument();

      // Reabrir modal y cerrar mediante el boton de cierre
      fireEvent.click(
        screen.getByRole('button', { name: /Reportar Quiebre de Stock Fantasma/i }),
      );
      const closeBtn = screen.getByRole('button', { name: '✕' });
      fireEvent.click(closeBtn);
      expect(screen.queryByText('Reporte de Stock Fantasma')).not.toBeInTheDocument();

      // Abrir de nuevo y enviar sin variante
      fireEvent.click(
        screen.getByRole('button', { name: /Reportar Quiebre de Stock Fantasma/i }),
      );
      const confirmBtn = screen.getByRole('button', { name: /Confirmar Quiebre/i });
      fireEvent.click(confirmBtn);
      expect(
        await screen.findByText(
          'Debe especificar la variante que presenta quiebre de stock.',
        ),
      ).toBeInTheDocument();

      // Completar variante pero sin bodega
      const variantInput = screen.getByPlaceholderText(/UUID de la variante/i);
      fireEvent.change(variantInput, { target: { value: 'var-1111-1111' } });
      fireEvent.click(confirmBtn);
      expect(
        await screen.findByText('Debe especificar la bodega física del quiebre.'),
      ).toBeInTheDocument();

      // Seleccionar bodega pero cantidad 0
      const warehouseSelect = screen.getByLabelText(
        /Seleccionar bodega física del quiebre/i,
      );
      fireEvent.change(warehouseSelect, { target: { value: 'wh-1111-1111' } });
      const qtyInput = screen.getByDisplayValue('1');
      fireEvent.change(qtyInput, { target: { value: '0' } });
      fireEvent.click(confirmBtn);
      expect(
        await screen.findByText('La cantidad a cancelar debe ser mayor que cero.'),
      ).toBeInTheDocument();

      // Filtrar por texto y estado para cubrir estados vacíos y sin selección
      fireEvent.change(
        screen.getByPlaceholderText(/Buscar por ID de despacho o pedido/i),
        {
          target: { value: 'Inexistente' },
        },
      );
      fireEvent.change(screen.getByLabelText(/Filtrar por estado de despacho/i), {
        target: { value: FulfillmentStatus.Packed },
      });
      expect(
        await screen.findByText(
          'No hay despachos que coincidan con los filtros aplicados.',
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByText('Selecciona un despacho para operar o verificar su estado.'),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Refrescar/i }));
    });

    it('maneja error cuando la API falla al reportar stock fantasma y lista vacía inicial', async () => {
      vi.spyOn(appServices.api, 'cancelGhostStock').mockRejectedValue(
        new Error('Fallo al cancelar por quiebre'),
      );
      const { unmount } = renderWithClient(<SellerFulfillmentsPage />);

      const openGhostBtn = await screen.findByRole('button', {
        name: /Reportar Quiebre de Stock Fantasma/i,
      });
      fireEvent.click(openGhostBtn);

      const variantInput = screen.getByPlaceholderText(/UUID de la variante/i);
      fireEvent.change(variantInput, { target: { value: 'var-1111-1111' } });

      const warehouseSelect = screen.getByLabelText(
        /Seleccionar bodega física del quiebre/i,
      );
      fireEvent.change(warehouseSelect, { target: { value: 'wh-1111-1111' } });

      const confirmBtn = screen.getByRole('button', { name: /Confirmar Quiebre/i });
      fireEvent.click(confirmBtn);

      expect(
        await screen.findByText('Fallo al cancelar por quiebre'),
      ).toBeInTheDocument();

      unmount();
      vi.spyOn(appServices.api, 'listFulfillmentsPaged').mockResolvedValue({
        items: [],
        page: 0,
        size: 20,
        totalItems: 0,
        totalPages: 0,
      });
      renderWithClient(<SellerFulfillmentsPage />);
      expect(
        await screen.findByText('No tienes órdenes de despacho activas en este momento.'),
      ).toBeInTheDocument();
    });

    it('muestra error y permite reintentar cuando falla la carga', async () => {
      vi.spyOn(appServices.api, 'listFulfillmentsPaged').mockRejectedValue(
        new Error('Fallo de logística'),
      );
      renderWithClient(<SellerFulfillmentsPage />);

      expect(await screen.findByText('Error al cargar despachos')).toBeInTheDocument();
      expect(screen.getByText('Fallo de logística')).toBeInTheDocument();
      const retryBtn = screen.getByRole('button', { name: /Reintentar/i });
      fireEvent.click(retryBtn);
    });
  });

  // ── 9. SellerReturnsPage ─────────────────────────────────────────────
  describe('SellerReturnsPage', () => {
    it('muestra devoluciones con dictamen físico y permite aprobar (ADR-0006) o rechazar', async () => {
      const approveSpy = vi
        .spyOn(appServices.api, 'approveReturn')
        .mockResolvedValue(undefined);
      renderWithClient(<SellerReturnsPage />);

      expect(
        await screen.findByText('Resolución de Devoluciones', {}, { timeout: 10000 }),
      ).toBeInTheDocument();
      expect(
        await screen.findByText('Dictamen Favorable', {}, { timeout: 10000 }),
      ).toBeInTheDocument();
      expect(
        (await screen.findAllByText(/ADR-0006/i, {}, { timeout: 10000 })).length,
      ).toBeGreaterThanOrEqual(1);

      // Botón aprobar
      const approveBtn = screen.getByRole('button', { name: /Aprobar Devolución/i });
      fireEvent.click(approveBtn);

      await waitFor(() => {
        expect(approveSpy).toHaveBeenCalledWith('ret-1111-1111');
      });

      expect(
        await screen.findByText(/Devolución aprobada exitosamente/i),
      ).toBeInTheDocument();
    });

    it('permite seleccionar una devolución con dictamen desfavorable y rechazarla comercialmente', async () => {
      const rejectSpy = vi
        .spyOn(appServices.api, 'rejectReturn')
        .mockResolvedValue(undefined);
      renderWithClient(<SellerReturnsPage />);

      expect(
        await screen.findByText('Resolución de Devoluciones', {}, { timeout: 10000 }),
      ).toBeInTheDocument();

      // Seleccionar la segunda devolución
      const secondReturnCard = screen.getByText(/Devolución #ret-2222/i);
      fireEvent.click(secondReturnCard);

      expect(
        await screen.findByText('Dictamen Desfavorable', {}, { timeout: 10000 }),
      ).toBeInTheDocument();

      const rejectBtn = screen.getByRole('button', { name: /Rechazar Devolución/i });
      fireEvent.click(rejectBtn);

      await waitFor(() => {
        expect(rejectSpy).toHaveBeenCalledWith('ret-2222-2222');
      });

      expect(
        await screen.findByText(/Solicitud de devolución rechazada comercialmente/i),
      ).toBeInTheDocument();
    });

    it('exhibe estados aprobados, reembolsados, rechazados, filtros y bandeja vacía', async () => {
      const { unmount } = renderWithClient(<SellerReturnsPage />);

      expect(await screen.findByText('Resolución de Devoluciones')).toBeInTheDocument();

      // Tercera devolución: Approved
      const approvedCard = screen.getByText(/Devolución #ret-3333/i);
      fireEvent.click(approvedCard);
      expect(await screen.findByText('Devolución Aprobada')).toBeInTheDocument();

      // Cuarta devolución: Refunded
      const refundedCard = screen.getByText(/Devolución #ret-4444/i);
      fireEvent.click(refundedCard);
      expect(await screen.findByText('Reembolsada al Comprador')).toBeInTheDocument();

      // Quinta devolución: Rejected
      const rejectedCard = screen.getByText(/Devolución #ret-5555/i);
      fireEvent.click(rejectedCard);
      expect(await screen.findByText('Devolución Rechazada')).toBeInTheDocument();

      // Filtrar por texto y estado para cubrir estado vacío con filtros
      fireEvent.change(screen.getByPlaceholderText(/Buscar por ID, pedido o variante/i), {
        target: { value: 'Inexistente' },
      });
      fireEvent.change(screen.getByLabelText(/Filtrar por estado de devolución/i), {
        target: { value: ReturnStatus.Approved },
      });
      expect(
        await screen.findByText(
          'No hay solicitudes de devolución que coincidan con los filtros aplicados.',
        ),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Refrescar/i }));

      unmount();
      vi.spyOn(appServices.api, 'listReturnsPaged').mockResolvedValue({
        items: [],
        page: 0,
        size: 20,
        totalItems: 0,
        totalPages: 0,
      });
      renderWithClient(<SellerReturnsPage />);
      expect(
        await screen.findByText(
          'Ningún comprador ha solicitado devolución para tus productos.',
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          'Selecciona una solicitud para dictaminar su aprobación o rechazo.',
        ),
      ).toBeInTheDocument();
    });

    it('muestra error y permite reintentar cuando falla la carga', async () => {
      vi.spyOn(appServices.api, 'listReturnsPaged').mockRejectedValue(
        new Error('Fallo de devoluciones'),
      );
      renderWithClient(<SellerReturnsPage />);

      expect(await screen.findByText('Error al cargar devoluciones')).toBeInTheDocument();
      expect(screen.getByText('Fallo de devoluciones')).toBeInTheDocument();
      const retryBtn = screen.getByRole('button', { name: /Reintentar/i });
      fireEvent.click(retryBtn);
    });
  });

  // ── 10. SellerProfilePage (/seller/perfil) ───────────────────────────
  describe('SellerProfilePage (Mi Tienda y Marca - Sprint 2)', () => {
    beforeEach(() => {
      localStorage.clear();
    });

    it('renderiza formulario minimalista con avatar circular, badge de verificación y nombre comercial', async () => {
      renderWithClient(<SellerProfilePage />);

      expect(
        await screen.findByRole('heading', { name: /Mi Tienda y Marca/i }),
      ).toBeInTheDocument();
      expect(screen.getByText(/Sin Verificar/i)).toBeInTheDocument();
      expect(
        screen.getByLabelText(/Nombre Comercial Oficial de la Tienda/i),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /Guardar Cambios de Tienda/i }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /Cambiar foto o logotipo de la tienda/i }),
      ).toBeInTheDocument();
    });

    it('permite actualizar el nombre comercial de la tienda y persiste los cambios', async () => {
      renderWithClient(<SellerProfilePage />);

      const inputName = await screen.findByLabelText(
        /Nombre Comercial Oficial de la Tienda/i,
      );
      fireEvent.change(inputName, { target: { value: 'Zentric MegaStore Colombia' } });

      const submitBtn = screen.getByRole('button', {
        name: /Guardar Cambios de Tienda/i,
      });
      fireEvent.click(submitBtn);

      expect(
        await screen.findByText(/¡Perfil de tienda y marca actualizado exitosamente!/i),
      ).toBeInTheDocument();
    });
  });

  // ── 11. SellerPayoutsPage (/seller/pagos) ────────────────────────────
  describe('SellerPayoutsPage (Saldo y Billetera Comercial - Sprint 2)', () => {
    beforeEach(() => {
      localStorage.clear();
    });

    it('renderiza tarjetas de saldo con crédito a favor Zentric, tabla de movimientos y sin formularios bancarios externos', async () => {
      renderWithClient(<SellerPayoutsPage />);

      expect(
        await screen.findByRole('heading', { name: /Saldo y Billetera Comercial/i }),
      ).toBeInTheDocument();
      expect(screen.getByText(/Crédito a Favor Zentric/i)).toBeInTheDocument();
      expect(screen.getByText(/Ventas Netas Liquidadas/i)).toBeInTheDocument();
      expect(screen.getByText(/Crédito Aplicado a Compras/i)).toBeInTheDocument();
      expect(screen.getByText(/Historial de Movimientos de Saldo/i)).toBeInTheDocument();

      // CERO formularios de bancos externos
      expect(screen.queryByLabelText(/Cuenta Bancaria/i)).not.toBeInTheDocument();
      expect(screen.queryByLabelText(/Bancolombia/i)).not.toBeInTheDocument();
      expect(screen.queryByLabelText(/Nequi/i)).not.toBeInTheDocument();
    });

    it('muestra alerta si falla la sincronización remota y limpia el error al reintentar con éxito', async () => {
      const summarySpy = vi
        .spyOn(sellerApi, 'getSellerPayoutsSummary')
        .mockRejectedValueOnce(new Error('503'))
        .mockResolvedValueOnce({
          availableBalance: 250000,
          totalSettledSales: 300000,
          totalConvertedToCredit: 50000,
          currency: 'COP',
        });
      const historySpy = vi
        .spyOn(sellerApi, 'getSellerPayoutsHistory')
        .mockRejectedValueOnce(new Error('503'))
        .mockResolvedValueOnce([]);

      try {
        renderWithClient(<SellerPayoutsPage />);

        expect(
          await screen.findByText('No se pudo sincronizar tu saldo'),
        ).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /Reintentar/i }));

        await waitFor(() => {
          expect(
            screen.queryByText('No se pudo sincronizar tu saldo'),
          ).not.toBeInTheDocument();
        });
        expect(screen.getByText(/250\.000|250,000/)).toBeInTheDocument();
      } finally {
        summarySpy.mockRestore();
        historySpy.mockRestore();
      }
    });
  });
});
