import { describe, expect, it } from 'vitest';
import { ProblemDetailsError, ProductType, UserRole, WarehouseType } from '../../types';
import { MockZentricApiAdapter } from '../MockZentricApiAdapter';

describe('MockZentricApiAdapter', () => {
  it('creates lightweight buyer accounts and rejects duplicate emails', async () => {
    const api = new MockZentricApiAdapter();
    const id = await api.createUser({
      email: '  Buyer.New@Zentric.Local  ',
      password: 'Password123!',
      role: UserRole.Buyer,
    });

    expect(id).toMatch(/^user-/);
    const users = await api.listUsers(UserRole.Buyer);
    const created = users.find((u) => u.id === id);
    expect(created).toBeDefined();
    expect(created?.name).toBe('buyer.new');
    expect(created?.identityDocument).toBeNull();

    await expect(
      api.createUser({
        email: 'buyer.new@zentric.local',
        password: 'Password123!',
        role: UserRole.Buyer,
      }),
    ).rejects.toThrow(/already exists/i);
  });

  it('lists users and warehouses with optional filters and pagination', async () => {
    const api = new MockZentricApiAdapter();
    const allUsers = await api.listUsers();
    expect(allUsers.length).toBeGreaterThan(0);

    const pagedUsers = await api.listUsersPaged({
      role: UserRole.Buyer,
      page: 0,
      size: 1,
    });
    expect(pagedUsers.items.length).toBeLessThanOrEqual(1);

    const defaultPagedUsers = await api.listUsersPaged();
    expect(defaultPagedUsers.items.length).toBeGreaterThan(0);

    const whId = await api.createWarehouse({
      name: 'Bodega Test',
      location: 'Cali',
      capacity: 50,
      type: WarehouseType.Vendor,
      vendorId: 'vendor-test-1',
    });
    expect(whId).toBeTruthy();

    const filteredWh = await api.listWarehouses('vendor-test-1');
    expect(filteredWh.some((w) => w.id === whId)).toBe(true);
    const allWh = await api.listWarehouses();
    expect(allWh.length).toBeGreaterThanOrEqual(filteredWh.length);

    const pagedWh = await api.listWarehousesPaged({
      vendorId: 'vendor-test-1',
      page: 0,
      size: 5,
    });
    expect(pagedWh.items.length).toBeGreaterThanOrEqual(1);
    const defaultPagedWh = await api.listWarehousesPaged();
    expect(defaultPagedWh.items.length).toBeGreaterThanOrEqual(1);
  });

  it('adds stock and filters paged inventories by warehouse and search', async () => {
    const api = new MockZentricApiAdapter();
    const product = await api.createProduct({
      name: 'Teclado Mecánico',
      description: 'Switch rojo',
      priceAmount: 250000,
      priceCurrency: 'COP',
      type: ProductType.Digital,
    });
    expect(product.productId).toBeTruthy();

    await api.addStock({
      variantId: 'var-mock-1',
      warehouseId: 'wh-mock-1',
      quantity: 12,
    });

    const all = await api.listInventoriesPaged();
    expect(all.items.length).toBeGreaterThan(0);

    const filtered = await api.listInventoriesPaged({
      warehouseId: 'wh-mock-1',
      search: '   ',
      page: 1,
      size: 10,
    });
    expect(filtered.items.every((i) => i.warehouseId === 'wh-mock-1')).toBe(true);
  });

  it('throws 404 ProblemDetailsError for unknown returns and invoices', async () => {
    const api = new MockZentricApiAdapter();

    await expect(api.approveReturn('missing-ret')).rejects.toBeInstanceOf(
      ProblemDetailsError,
    );
    await expect(api.rejectReturn('missing-ret')).rejects.toBeInstanceOf(
      ProblemDetailsError,
    );
    await expect(api.refundReturn('missing-ret')).rejects.toBeInstanceOf(
      ProblemDetailsError,
    );
    await expect(api.getReturnById('missing-ret')).rejects.toBeInstanceOf(
      ProblemDetailsError,
    );
    await expect(
      api.annulInvoices('missing-order', { reason: 'Prueba' }),
    ).rejects.toBeInstanceOf(ProblemDetailsError);

    const pagedReturns = await api.listReturnsPaged({ page: 0, size: 5 });
    expect(Array.isArray(pagedReturns.items)).toBe(true);
    const pagedInvoices = await api.listInvoicesPaged({ page: 0, size: 5 });
    expect(Array.isArray(pagedInvoices.items)).toBe(true);
  });
});
