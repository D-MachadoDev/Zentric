import { describe, expect, it } from 'vitest';
import { MemorySessionAdapter } from '../../session/MemorySessionAdapter';
import { ProblemDetailsError, ProductType, UserRole, WarehouseType } from '../../types';
import { HttpClient } from '../HttpClient';

describe('HttpClient — transporte, autenticación, reintentos y endpoints', () => {
  const BASE_URL = 'http://api.zentric.test';

  function createTestClient(
    responder: (url: string, init: RequestInit) => Response | Promise<Response>,
    token: string | null = 'test-token',
  ) {
    const session = new MemorySessionAdapter();
    if (token) session.setAccessToken(token);

    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return responder(url, init);
    }) as typeof fetch;

    const client = new HttpClient({
      session,
      baseUrl: BASE_URL,
      fetchImpl,
      timeoutMs: 5000,
    });

    return { client, session, calls };
  }

  it('reuses one payment idempotency key after a lost response, scoped to its order', async () => {
    let attempts = 0;
    const { client, calls } = createTestClient(() => {
      attempts += 1;
      if (attempts === 1) throw new TypeError('Response lost after commit');
      return new Response(null, { status: 200 });
    });

    await expect(client.payOrder('order-a')).rejects.toThrow(
      'No se pudo contactar con el servidor.',
    );
    await client.payOrder('order-a');
    await client.payOrder('order-b');

    const keys = calls.map(({ init }) =>
      new Headers(init.headers).get('Idempotency-Key'),
    );
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
    expect(calls).toHaveLength(3);
  });

  it('does not turn a real payment conflict into a success or resend it', async () => {
    const { client, calls } = createTestClient(
      () =>
        new Response(
          JSON.stringify({ title: 'Conflict', detail: 'Order is not pending payment.' }),
          {
            status: 409,
            headers: { 'Content-Type': 'application/problem+json' },
          },
        ),
    );

    await expect(client.payOrder('order-a')).rejects.toThrow(ProblemDetailsError);
    expect(calls).toHaveLength(1);
    expect(new Headers(calls[0]!.init.headers).get('Idempotency-Key')).toBeTruthy();
  });

  it('inyecta cabecera Bearer token y elimina cabeceras forjables', async () => {
    const { client, calls } = createTestClient(
      () => new Response(JSON.stringify([]), { status: 200 }),
    );

    await client.listUsers();

    expect(calls.length).toBe(1);
    const headers = new Headers(calls[0]!.init.headers);
    expect(headers.get('Authorization')).toBe('Bearer test-token');
    expect(headers.get('Accept')).toBe('application/json');
    expect(headers.get('X-Buyer-Id')).toBeNull();
    expect(headers.get('X-User-Id')).toBeNull();
    expect(headers.get('X-Role')).toBeNull();
  });

  it('no inyecta cabecera Authorization en getHealth ni en login', async () => {
    const { client, calls } = createTestClient(
      () =>
        new Response(JSON.stringify({ status: 'healthy', database: 'up' }), {
          status: 200,
        }),
    );

    await client.getHealth();
    expect(new Headers(calls[0]!.init.headers).get('Authorization')).toBeNull();

    await client.login({ email: 'u@test.com', password: 'pwd' });
    expect(new Headers(calls[1]!.init.headers).get('Authorization')).toBeNull();
  });

  it('limpia la sesión en RAM ante 401 si se envió un token (Fail-Closed)', async () => {
    const { client, session } = createTestClient(
      () =>
        new Response(
          JSON.stringify({
            status: 401,
            title: 'Unauthorized',
            detail: 'Token expirado',
          }),
          { status: 401, headers: { 'Content-Type': 'application/problem+json' } },
        ),
    );

    expect(session.getAccessToken()).toBe('test-token');

    await expect(client.getCurrentUser()).rejects.toThrow(ProblemDetailsError);
    expect(session.getAccessToken()).toBeNull();
  });

  it('no limpia la sesión ante 401 si durante la petición se almacenó un token más reciente', async () => {
    const { client, session } = createTestClient(() => {
      // Simula que otro flujo renovó/inició sesión mientras la petición anterior estaba en vuelo
      session.setAccessToken('newer-token');
      return new Response(
        JSON.stringify({
          status: 401,
          title: 'Unauthorized',
          detail: 'Token anterior caducado',
        }),
        { status: 401, headers: { 'Content-Type': 'application/problem+json' } },
      );
    }, 'stale-token');

    await expect(client.getCurrentUser()).rejects.toThrow(ProblemDetailsError);
    expect(session.getAccessToken()).toBe('newer-token');
  });

  it('no limpia la sesión ante 401 en endpoints públicos sin autenticación (login)', async () => {
    const { client, session } = createTestClient(
      () =>
        new Response(
          JSON.stringify({
            status: 401,
            title: 'Authentication failed',
            detail: 'Invalid email or password.',
          }),
          { status: 401, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      'existing-token',
    );

    await expect(client.login({ email: 'a@b.co', password: 'bad' })).rejects.toThrow(
      ProblemDetailsError,
    );
    expect(session.getAccessToken()).toBe('existing-token');
  });

  it('reintenta una sola vez en GET ante fallo 500 y luego arroja ProblemDetailsError', async () => {
    let attempts = 0;
    const { client } = createTestClient(() => {
      attempts += 1;
      return new Response(JSON.stringify({ status: 500, detail: 'Error interno' }), {
        status: 500,
      });
    });

    await expect(client.getOrderById('o-1')).rejects.toThrow(ProblemDetailsError);
    expect(attempts).toBe(2);
  });

  it('no reintenta ante errores 4xx', async () => {
    let attempts = 0;
    const { client } = createTestClient(() => {
      attempts += 1;
      return new Response(JSON.stringify({ status: 404, detail: 'No encontrado' }), {
        status: 404,
      });
    });

    await expect(client.getProductById('p-none')).rejects.toThrow(ProblemDetailsError);
    expect(attempts).toBe(1);
  });

  it('no reintenta ante errores en operaciones POST de mutación', async () => {
    let attempts = 0;
    const { client } = createTestClient(() => {
      attempts += 1;
      return new Response(JSON.stringify({ status: 500, detail: 'Error en checkout' }), {
        status: 500,
      });
    });

    await expect(client.checkoutOrder('o-1')).rejects.toThrow(ProblemDetailsError);
    expect(attempts).toBe(1);
  });

  it('desenvuelve GUIDs correctamente tanto en JSON con comillas como en texto plano sin comillas', async () => {
    const { client: jsonClient } = createTestClient(
      () =>
        new Response(JSON.stringify('3de3d5d4-0000-0000-0000-000000000000'), {
          status: 200,
        }),
    );
    expect(await jsonClient.createCart()).toBe('3de3d5d4-0000-0000-0000-000000000000');

    const { client: rawClient } = createTestClient(
      () => new Response('3de3d5d4-1111-2222-3333-444444444444', { status: 200 }),
    );
    expect(await rawClient.createCart()).toBe('3de3d5d4-1111-2222-3333-444444444444');
  });

  it('approveReturn envía { returnRequestId: id } en el cuerpo', async () => {
    const { client, calls } = createTestClient(() => new Response(null, { status: 200 }));

    await client.approveReturn('ret-123');

    expect(calls[0]!.url).toBe(`${BASE_URL}/api/Returns/ret-123/approve`);
    expect(calls[0]!.init.body).toBe(JSON.stringify({ returnRequestId: 'ret-123' }));
  });

  it('desenvuelve la página en los listados planos, arreglos legados y páginas con items nulos', async () => {
    const page = {
      items: [{ id: 'ord-1' }],
      page: 0,
      size: 100,
      totalItems: 1,
      totalPages: 1,
    };
    const { client, calls } = createTestClient(
      () => new Response(JSON.stringify(page), { status: 200 }),
    );

    const orders = await client.listOrders('Paid');

    expect(orders).toEqual([{ id: 'ord-1' }]);
    expect(calls[0]!.url).toContain('/api/Orders?');
    expect(calls[0]!.url).toContain('status=Paid');
    expect(calls[0]!.url).toContain('size=100');

    const { client: legacyArrayClient } = createTestClient(
      () => new Response(JSON.stringify([{ id: 'u-legacy' }]), { status: 200 }),
    );
    expect(await legacyArrayClient.listUsers()).toEqual([{ id: 'u-legacy' }]);

    const { client: emptyItemsClient } = createTestClient(
      () =>
        new Response(JSON.stringify({ page: 0, size: 100, totalItems: 0 }), {
          status: 200,
        }),
    );
    expect(await emptyItemsClient.listInventories()).toEqual([]);
  });

  it('mapea /ready en getHealth distinguiendo estado saludable, degradado y base de datos caída', async () => {
    const { client: healthyClient } = createTestClient(
      () =>
        new Response(
          JSON.stringify({
            status: 'healthy',
            timestamp: '2026-12-04T20:00:00Z',
            checks: [{ name: 'Database', status: 'Healthy' }],
          }),
          { status: 200 },
        ),
    );
    expect(await healthyClient.getHealth()).toEqual({
      status: 'healthy',
      database: 'up',
      timestamp: '2026-12-04T20:00:00Z',
    });

    const { client: degradedClient } = createTestClient(
      () =>
        new Response(
          JSON.stringify({
            status: 'degraded',
            checks: [{ name: 'database', status: 'Unhealthy' }],
          }),
          { status: 200 },
        ),
    );
    const degraded = await degradedClient.getHealth();
    expect(degraded.status).toBe('degraded');
    expect(degraded.database).toBe('down');
    expect(typeof degraded.timestamp).toBe('string');

    const { client: missingChecksClient } = createTestClient(
      () => new Response(JSON.stringify({ status: 'healthy' }), { status: 200 }),
    );
    const noChecks = await missingChecksClient.getHealth();
    expect(noChecks.status).toBe('healthy');
    expect(noChecks.database).toBe('down');
  });

  it('acota maxItems en getRecentlyViewed al rango [1, 50] con valor por defecto 20', async () => {
    const { client, calls } = createTestClient(
      () => new Response(JSON.stringify([]), { status: 200 }),
    );

    await client.getRecentlyViewed();
    await client.getRecentlyViewed(0);
    await client.getRecentlyViewed(120);

    expect(calls[0]!.url).toBe(
      `${BASE_URL}/api/Catalog/products/recently-viewed?maxItems=20`,
    );
    expect(calls[1]!.url).toBe(
      `${BASE_URL}/api/Catalog/products/recently-viewed?maxItems=1`,
    );
    expect(calls[2]!.url).toBe(
      `${BASE_URL}/api/Catalog/products/recently-viewed?maxItems=50`,
    );
  });

  it('solicita Accept application/pdf en getInvoicePdf y retorna un Blob', async () => {
    const { client, calls } = createTestClient(
      () =>
        new Response(new Uint8Array([37, 80, 68, 70]), {
          status: 200,
          headers: { 'Content-Type': 'application/pdf' },
        }),
    );

    const pdfBlob = await client.getInvoicePdf('inv-99');

    expect(calls[0]!.url).toBe(`${BASE_URL}/api/Billing/invoices/inv-99/pdf`);
    expect(new Headers(calls[0]!.init.headers).get('Accept')).toBe('application/pdf');
    expect(pdfBlob).toBeDefined();
    expect(pdfBlob.size).toBe(4);
    expect(pdfBlob.type).toBe('application/pdf');
    expect(new Uint8Array(await pdfBlob.arrayBuffer())).toEqual(
      new Uint8Array([37, 80, 68, 70]),
    );
  });

  it('ejecuta los endpoints de los 10 módulos del sistema (45+ métodos y variantes paginadas)', async () => {
    const { client, calls } = createTestClient((url) => {
      if (url.includes('generate'))
        return new Response(JSON.stringify(true), { status: 200 });
      if (url.includes('cancel-ghost-stock'))
        return new Response(JSON.stringify(true), { status: 200 });
      if (url.includes('paged') || url.includes('page='))
        return new Response(
          JSON.stringify({ items: [], page: 0, size: 10, totalItems: 0, totalPages: 0 }),
          { status: 200 },
        );
      return new Response(JSON.stringify([]), { status: 200 });
    });

    await client.currentUser();
    await client.createUser({
      identityDocument: '123456',
      fullName: 'Ana Gómez',
      email: 'ana@zentric.co',
      password: 'Password123!',
      role: UserRole.Buyer,
    });
    await client.listUsers('Seller');
    await client.listUsersPaged({ role: UserRole.Seller, page: 1, size: 10 });
    await client.getUser('u-1');
    await client.blockUser('u-1');
    await client.activateUser('u-1');
    await client.getUserProfile();
    await client.updateUserProfile({ fullName: 'Ana Gómez', phone: '3001234567' });

    await client.createWarehouse({
      name: 'Bodega Central',
      location: 'Bogotá',
      capacity: 100,
      type: WarehouseType.Marketplace,
      vendorId: null,
    });
    await client.updateWarehouse('wh-1', {
      name: 'Bodega Norte',
      location: 'Bogotá',
      capacity: 150,
      isActive: true,
    });
    await client.listWarehouses('v-1');
    await client.listWarehousesPaged({ vendorId: 'v-1', page: 1, size: 10 });
    await client.getWarehouseById('wh-1');

    await client.addStock({ variantId: 'var-1', warehouseId: 'wh-1', quantity: 5 });
    await client.listInventories();
    await client.listInventoriesPaged({
      page: 1,
      size: 10,
      warehouseId: 'wh-1',
      search: '  SKU  ',
    });
    await client.listInventoryByVariant('var-1');
    await client.adjustInventory('inv-1', {
      countedQuantity: 3,
      reason: 'Conteo físico',
    });
    await client.deleteInventory('inv-1');

    await client.createProduct({
      name: 'Teclado',
      description: 'Mecánico',
      priceAmount: 100,
      priceCurrency: 'COP',
      type: ProductType.Digital,
    });
    await client.addProductVariant('prod-1', {
      sku: 'SKU-1',
      attributes: [{ name: 'Color', value: 'Negro' }],
      priceAmount: 100,
    });
    await client.updateProduct('prod-1', {
      name: 'Teclado Pro',
      description: 'Actualizado',
      priceAmount: 120,
      priceCurrency: 'COP',
    });
    await client.listCategories();
    await client.listHeroProducts(4);
    await client.trackProductView('prod-1');
    await client.listProductsPaged({
      vendorId: 'v-1',
      page: 1,
      size: 5,
      category: 'Audio',
      search: 'Audífono',
      sort: 'price-asc',
      type: ProductType.Physical,
    });
    await client.getProduct('prod-1');
    await client.publishProduct('prod-1');
    await client.suspendProduct('prod-1');

    await client.addCartItem({ orderId: 'ord-1', variantId: 'var-1', quantity: 2 });
    await client.removeCartItem('ord-1', 'var-1');
    await client.updateCartItemQuantity('ord-1', 'var-1', 3);
    await client.cancelOrder('ord-1');
    await client.listOrders('Paid');
    await client.listOrdersPaged({ status: 'Paid', page: 1, size: 10 });
    await client.getOrder('ord-1');
    await client.payOrder('ord-1');

    await client.createFulfillment({ customerOrderId: 'ord-1', vendorId: 'v-1' });
    await client.listFulfillments('Packed');
    await client.listFulfillmentsPaged({ status: 'Packed', page: 1, size: 10 });
    await client.getFulfillment('ful-1');
    await client.packFulfillment('ful-1');
    await client.dispatchFulfillment('ful-1');
    await client.deliverFulfillment('ful-1');
    await client.cancelGhostStock({
      fulfillmentOrderId: 'ful-1',
      variantId: 'var-1',
      warehouseId: 'wh-1',
      quantityToCancel: 2,
    });

    await client.requestReturn({
      customerOrderId: 'ord-1',
      variantId: 'var-1',
      quantity: 1,
    });
    await client.listReturns('Requested');
    await client.listReturnsPaged({ status: 'Requested', page: 1, size: 10 });
    await client.getReturn('ret-1');
    await client.inspectReturn('ret-1', { isGoodCondition: true });
    await client.rejectReturn('ret-1');
    await client.refundReturn('ret-1');

    await client.generateInvoices('ord-1');
    await client.annulInvoices('ord-1', { reason: 'Anulación de prueba' });
    await client.listInvoices();
    await client.listInvoicesPaged({ page: 1, size: 10 });
    await client.getInvoicesByOrder('ord-1');

    await client.getFavorites();
    await client.addFavorite('prod-1');
    await client.removeFavorite('prod-1');

    expect(calls.length).toBeGreaterThanOrEqual(55);
  });
});
