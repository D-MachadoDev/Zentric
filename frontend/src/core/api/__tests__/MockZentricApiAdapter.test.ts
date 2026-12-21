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

  it('supports product catalog filtering, sorting, variants, and status transitions', async () => {
    const api = new MockZentricApiAdapter();
    const created = await api.createProduct({
      name: 'Monitor UltraWide',
      description: 'Pantalla IPS 34 pulgadas',
      priceAmount: 1800000,
      priceCurrency: 'COP',
      type: ProductType.Physical,
      variants: [{ sku: 'MON-34', attributes: [{ name: 'Tamaño', value: '34"' }] }],
    });
    expect(created.productId).toBeTruthy();

    await api.addProductVariant(created.productId, {
      sku: 'MON-34-PRO',
      attributes: [{ name: 'Panel', value: 'OLED' }],
    });
    await api.publishProduct(created.productId);
    await api.updateProduct(created.productId, {
      name: 'Monitor UltraWide Pro',
      description: 'Pantalla OLED 34 pulgadas',
      priceAmount: 2100000,
      priceCurrency: 'COP',
    });
    await api.suspendProduct(created.productId);

    const found = await api.getProductById(created.productId);
    expect(found.name).toBe('Monitor UltraWide Pro');
    await expect(api.getProductById('missing-prod')).rejects.toBeInstanceOf(
      ProblemDetailsError,
    );

    const bySearch = await api.listProductsPaged({
      search: 'ultrawide',
      category: 'all',
      type: ProductType.Physical,
      sort: 'price-asc',
      page: 0,
      size: 10,
    });
    expect(bySearch.totalItems).toBeGreaterThanOrEqual(1);

    const byDesc = await api.listProductsPaged({
      category: 'ultrawide',
      sort: 'price-desc',
      search: '   ',
      page: 0,
      size: 5,
    });
    expect(byDesc.items.length).toBeGreaterThanOrEqual(1);
    const defaultPaged = await api.listProductsPaged();
    expect(defaultPaged.items.length).toBeGreaterThan(0);

    const categories = await api.listCategories();
    expect(Array.isArray(categories)).toBe(true);
    const hero = await api.listHeroProducts(2);
    expect(hero.length).toBeLessThanOrEqual(2);
  });

  it('exercises inventory search, cart/order lifecycle, fulfillments, and returns', async () => {
    const api = new MockZentricApiAdapter();
    const invId = await api.addStock({
      variantId: 'var-life-1',
      warehouseId: 'wh-life-1',
      quantity: 5,
    });
    expect(invId).toBeTruthy();
    const invSearch = await api.listInventoriesPaged({
      search: 'no-match-xyz',
      page: 1,
      size: 10,
    });
    expect(invSearch.totalItems).toBe(0);

    const cartId = await api.createCart();
    await api.addCartItem({ orderId: cartId, variantId: 'var-life-1', quantity: 1 });
    await api.updateCartItemQuantity(cartId, 'var-life-1', 2);
    await expect(
      api.updateCartItemQuantity(cartId, 'var-life-1', 0),
    ).rejects.toBeInstanceOf(ProblemDetailsError);
    await api.checkoutOrder(cartId);
    await api.payOrder(cartId);
    await api.cancelOrder(cartId);

    const ordersPaged = await api.listOrdersPaged({ page: 0, size: 10 });
    expect(ordersPaged.items.length).toBeGreaterThan(0);
    const defaultOrdersPaged = await api.listOrdersPaged();
    expect(defaultOrdersPaged.items.length).toBeGreaterThan(0);

    const fulfillmentId = await api.createFulfillment({
      customerOrderId: cartId,
      vendorId: 'vendor-life-1',
    });
    await api.packFulfillment(fulfillmentId);
    await api.dispatchFulfillment(fulfillmentId);
    await api.deliverFulfillment(fulfillmentId);
    const ful = await api.getFulfillmentById(fulfillmentId);
    expect(ful.id).toBe(fulfillmentId);
    const fulPaged = await api.listFulfillmentsPaged({ page: 0, size: 10 });
    expect(fulPaged.items.length).toBeGreaterThan(0);
    await expect(api.getFulfillmentById('missing-ful')).rejects.toBeInstanceOf(
      ProblemDetailsError,
    );

    const returnId = await api.requestReturn({
      customerOrderId: cartId,
      variantId: 'var-life-1',
      quantity: 1,
    });
    await api.inspectReturn(returnId, { isGoodCondition: true });
    await api.approveReturn(returnId);
    await api.refundReturn(returnId);
    await api.rejectReturn(returnId);
    const ret = await api.getReturnById(returnId);
    expect(ret.id).toBe(returnId);
    const retPaged = await api.listReturnsPaged({ status: 'Rejected', page: 0, size: 5 });
    expect(retPaged.items.some((r) => r.id === returnId)).toBe(true);
  });

  it('covers remaining user, warehouse, inventory, cart, ghost-stock, and invoice methods', async () => {
    const api = new MockZentricApiAdapter();
    expect(await api.getHealth()).toBeDefined();
    expect(await api.getCurrentUser()).toBeDefined();
    expect(await api.currentUser()).toBeDefined();
    expect(await api.getUserProfile()).toBeDefined();
    const updatedProfile = await api.updateUserProfile({
      fullName: 'Buyer Updated',
    });
    expect(updatedProfile.fullName).toBe('Buyer Updated');

    const userId = await api.createUser({
      email: 'ops@zentric.local',
      password: 'Password123!',
      role: UserRole.LogisticsOperator,
      fullName: 'Ops User',
      identityDocument: '99887766',
    });
    expect((await api.getUserById(userId)).id).toBe(userId);
    expect((await api.getUser(userId)).id).toBe(userId);
    await api.blockUser(userId);
    await api.activateUser(userId);
    await expect(api.getUserById('missing-user')).rejects.toBeInstanceOf(
      ProblemDetailsError,
    );
    await expect(api.blockUser('missing-user')).rejects.toBeInstanceOf(
      ProblemDetailsError,
    );
    await expect(api.activateUser('missing-user')).rejects.toBeInstanceOf(
      ProblemDetailsError,
    );

    const whId = await api.createWarehouse({
      name: 'Bodega Central',
      location: 'Bogotá',
      capacity: 100,
      type: WarehouseType.Marketplace,
      vendorId: null,
    });
    expect((await api.getWarehouseById(whId)).id).toBe(whId);
    await api.updateWarehouse(whId, {
      name: 'Bodega Central 2',
      location: 'Bogotá',
      capacity: 120,
      isActive: true,
    });
    await expect(api.getWarehouseById('missing-wh')).rejects.toBeInstanceOf(
      ProblemDetailsError,
    );
    await expect(
      api.updateWarehouse('missing-wh', {
        name: 'X',
        location: 'Y',
        capacity: 1,
        isActive: true,
      }),
    ).rejects.toBeInstanceOf(ProblemDetailsError);

    const invId = await api.addStock({
      variantId: 'var-inv-1',
      warehouseId: whId,
      quantity: 3,
    });
    expect((await api.listInventories()).length).toBeGreaterThan(0);
    expect((await api.listInventoryByVariant('var-inv-1')).length).toBeGreaterThan(0);
    await api.adjustInventory(invId, { countedQuantity: 0, reason: 'Conteo' });
    await api.deleteInventory(invId);
    await expect(api.deleteInventory('missing-inv')).rejects.toBeInstanceOf(
      ProblemDetailsError,
    );

    const cartId = await api.createCart();
    await api.addCartItem({ orderId: cartId, variantId: 'var-rem-1', quantity: 1 });
    await api.removeCartItem(cartId, 'var-rem-1');
    await expect(api.removeCartItem('missing-order', 'v')).rejects.toBeInstanceOf(
      ProblemDetailsError,
    );
    expect(await api.getOrderById(cartId)).toBeDefined();
    expect(await api.getOrder(cartId)).toBeDefined();
    await expect(api.listOrders('Cart')).resolves.toBeInstanceOf(Array);
    await expect(api.listFulfillments()).resolves.toBeInstanceOf(Array);
    await expect(api.listReturns()).resolves.toBeInstanceOf(Array);
    await expect(
      api.cancelGhostStock({
        fulfillmentOrderId: 'ful-x',
        variantId: 'var-x',
        warehouseId: whId,
        quantityToCancel: 1,
      }),
    ).resolves.toBe(true);

    expect(await api.generateInvoices(cartId)).toBe(true);
    expect((await api.listInvoices()).length).toBeGreaterThan(0);
    expect((await api.getInvoicesByOrder(cartId)).length).toBeGreaterThan(0);
    await api.annulInvoices(cartId, { reason: 'Error de prueba' });
    expect(await api.getInvoicePdf('inv-1')).toBeInstanceOf(Blob);
    await expect(api.getRecentlyViewed(5)).resolves.toBeInstanceOf(Array);
    await api.trackProductView('prod-1');
  });
});
