using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Zentric.Domain.Billing.Enums;
using Zentric.Infrastructure.Persistence;
using Zentric.Infrastructure.Persistence.Models;

namespace Zentric.Tests.E2E
{
    /// <summary>
    /// Pruebas E2E reales de concurrencia sobre PostgreSQL usando barreras TaskCompletionSource
    /// y múltiples conexiones HTTP/DbContext simultáneas.
    /// </summary>
    [Collection(ApiCollection.Name)]
    public sealed class PostgresConcurrencyE2ETests
    {
        private readonly ZentricApiFactory _factory;

        public PostgresConcurrencyE2ETests(ZentricApiFactory factory) => _factory = factory;

        /// <summary>
        /// Objetivo: Verificar que dos checkouts concurrentes por HTTP real (POST /api/Orders/{orderId}/checkout)
        /// compitiendo por la última unidad de stock producen exactamente 1 éxito (200) y 1 rechazo limpio (400 ProblemDetails),
        /// preservando AvailableQuantity == 0 y ReservedQuantity == 1 en PostgreSQL.
        /// Entradas: Producto físico con 1 unidad en bodega y dos compradores con carritos listos detrás de una barrera TaskCompletionSource.
        /// Aserciones: 1x 200 OK, 1x 400 application/problem+json con detail, inventario en (Available=0, Reserved=1).
        /// </summary>
        [Fact(DisplayName = "1. Carrera concurrente de Checkout por última unidad: exactamente 1 gana (200) y 1 falla (400 ProblemDetails) sin stock negativo")]
        public async Task ConcurrentCheckoutRace_LastUnitOfStock_ExactlyOneSucceedsAndStockRemainsNonNegative()
        {
            await _factory.Actors.EnsureSeededAsync();

            var (sellerClient, _) = await CreateFreshUserClientAsync("Seller", "Vendedor Carrera");
            using (sellerClient)
            {
                var sku = $"RACE-{Guid.NewGuid():N}"[..16].ToUpperInvariant();
                using var prodResponse = await sellerClient.PostAsJsonAsync("/api/Catalog/products", new
                {
                    name = "Producto Carrera Checkout E2E",
                    description = "Prueba de concurrencia por última unidad",
                    priceAmount = 45_000m,
                    priceCurrency = "COP",
                    type = "Physical",
                    variants = new[]
                    {
                        new { sku, attributes = new[] { new { name = "Color", value = "Negro" } } },
                    },
                });
                prodResponse.EnsureSuccessStatusCode();

                Guid productId;
                using (var doc = JsonDocument.Parse(await prodResponse.Content.ReadAsStringAsync()))
                {
                    productId = doc.RootElement.GetProperty("productId").GetGuid();
                }

                using var readProdResponse = await sellerClient.GetAsync($"/api/Catalog/products/{productId}");
                readProdResponse.EnsureSuccessStatusCode();
                Guid variantId;
                Guid sellerId;
                using (var doc = JsonDocument.Parse(await readProdResponse.Content.ReadAsStringAsync()))
                {
                    sellerId = doc.RootElement.GetProperty("vendorId").GetGuid();
                    variantId = doc.RootElement.GetProperty("variants")[0].GetProperty("id").GetGuid();
                }

                using var adminClient = _factory.Actors.ClientFor("Admin");
                using var whResponse = await adminClient.PostAsJsonAsync("/api/warehouses", new
                {
                    name = $"Bodega Carrera {Guid.NewGuid():N}"[..24],
                    location = "Bogota",
                    capacity = 50,
                    type = "Vendor",
                    vendorId = sellerId,
                });
                whResponse.EnsureSuccessStatusCode();
                var warehouseId = Guid.Parse((await whResponse.Content.ReadAsStringAsync()).Trim('"'));

                using var stockResponse = await sellerClient.PostAsJsonAsync("/api/Inventories/stock", new
                {
                    variantId,
                    warehouseId,
                    quantity = 1,
                });
                stockResponse.EnsureSuccessStatusCode();

                var (buyerClient1, _) = await CreateFreshUserClientAsync("Buyer", "Comprador Carrera Uno");
                var (buyerClient2, _) = await CreateFreshUserClientAsync("Buyer", "Comprador Carrera Dos");
                using (buyerClient1)
                using (buyerClient2)
                {
                    var order1Id = await CreateCartWithItemAsync(buyerClient1, variantId, 1);
                    var order2Id = await CreateCartWithItemAsync(buyerClient2, variantId, 1);

                    var barrier = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

                    async Task<(HttpStatusCode Status, string? MediaType, string Body)> ExecuteCheckoutAsync(HttpClient client, Guid orderId)
                    {
                        await barrier.Task;
                        using var response = await client.PostAsync($"/api/Orders/{orderId}/checkout", content: null);
                        var body = await response.Content.ReadAsStringAsync();
                        return (response.StatusCode, response.Content.Headers.ContentType?.MediaType, body);
                    }

                    var t1 = ExecuteCheckoutAsync(buyerClient1, order1Id);
                    var t2 = ExecuteCheckoutAsync(buyerClient2, order2Id);

                    barrier.SetResult();
                    var results = await Task.WhenAll(t1, t2);

                    Assert.Equal(1, results.Count(r => r.Status == HttpStatusCode.OK));
                    var failed = Assert.Single(results, r => r.Status != HttpStatusCode.OK);
                    Assert.Equal(HttpStatusCode.BadRequest, failed.Status);
                    Assert.Equal("application/problem+json", failed.MediaType);

                    using var problemDoc = JsonDocument.Parse(failed.Body);
                    Assert.Equal(400, problemDoc.RootElement.GetProperty("status").GetInt32());
                    Assert.False(string.IsNullOrWhiteSpace(problemDoc.RootElement.GetProperty("detail").GetString()));
                }

                using var scope = _factory.Services.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<ZentricDbContext>();
                var inv = await db.Inventories
                    .AsNoTracking()
                    .SingleAsync(i => i.VariantId == variantId && i.WarehouseId == warehouseId);

                Assert.Equal(0, inv.AvailableQuantity);
                Assert.Equal(1, inv.ReservedQuantity);
            }
        }

        /// <summary>
        /// Objetivo: Verificar que solicitudes simultáneas de POST /api/buyer/favorites para el mismo (UserId, ProductId)
        /// nunca devuelven HTTP 500 y persisten como máximo 1 fila en buyer_favorites gracias al manejo de SQLSTATE 23505.
        /// Entradas: Un comprador nuevo y 6 peticiones concurrentes sobre el mismo producto detrás de TaskCompletionSource.
        /// Aserciones: Todas responden 200 OK y la tabla buyer_favorites contiene exactamente 1 registro para ese par.
        /// </summary>
        [Fact(DisplayName = "2. Carrera concurrente de AddFavorite: sin errores 500 y exactamente 1 fila en buyer_favorites")]
        public async Task ConcurrentAddFavorite_SameBuyerAndProduct_No500AndSingleRowPersisted()
        {
            await _factory.Actors.EnsureSeededAsync();
            var scenario = await _factory.PaidOrder.GetAsync();

            var (buyerClient, buyerId) = await CreateFreshUserClientAsync("Buyer", "Comprador Favoritos Carrera");
            using (buyerClient)
            {
                const int concurrency = 6;
                var barrier = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

                var tasks = Enumerable.Range(0, concurrency).Select(async _ =>
                {
                    using var perCallClient = _factory.CreateClient();
                    perCallClient.DefaultRequestHeaders.Authorization = buyerClient.DefaultRequestHeaders.Authorization;

                    await barrier.Task;
                    using var response = await perCallClient.PostAsJsonAsync("/api/buyer/favorites", new
                    {
                        productId = scenario.ProductId
                    });
                    var body = await response.Content.ReadAsStringAsync();
                    return (response.StatusCode, body);
                }).ToArray();

                barrier.SetResult();
                var results = await Task.WhenAll(tasks);

                Assert.All(results, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));
            }

            using var scope = _factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<ZentricDbContext>();
            var count = await db.BuyerFavorites
                .AsNoTracking()
                .CountAsync(f => f.UserId == buyerId && f.ProductId == scenario.ProductId);

            Assert.Equal(1, count);
        }

        /// <summary>
        /// Objetivo: Verificar que IdempotencyMiddleware maneja peticiones concurrentes y secuenciales con el mismo Idempotency-Key
        /// sin devolver 500 y reproduciendo exactamente el estado HTTP y cuerpo JSON de la respuesta ganadora.
        /// Entradas: 4 peticiones POST /api/orders/cart simultáneas con Idempotency-Key compartido y 1 repetición secuencial posterior.
        /// Aserciones: Todas devuelven 200 OK con idéntico cuerpo, 1 fila en IdempotencyKeys y la repetición secuencial no crea otro pedido.
        /// </summary>
        [Fact(DisplayName = "3. IdempotencyMiddleware ante Idempotency-Key duplicado concurrente y secuencial: sin 500 y replay exacto")]
        public async Task ConcurrentAndSequentialIdempotencyKey_DuplicateRequests_ReplaysWinningResponseWithout500()
        {
            await _factory.Actors.EnsureSeededAsync();
            var (buyerClient, buyerId) = await CreateFreshUserClientAsync("Buyer", "Comprador Idempotencia");
            using (buyerClient)
            {
                var idempotencyKey = $"idem-race-{Guid.NewGuid():N}";
                const int concurrency = 4;
                var barrier = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

                var tasks = Enumerable.Range(0, concurrency).Select(async _ =>
                {
                    using var perCallClient = _factory.CreateClient();
                    perCallClient.DefaultRequestHeaders.Authorization = buyerClient.DefaultRequestHeaders.Authorization;
                    perCallClient.DefaultRequestHeaders.Add("Idempotency-Key", idempotencyKey);

                    await barrier.Task;
                    using var response = await perCallClient.PostAsync("/api/orders/cart", content: null);
                    var body = await response.Content.ReadAsStringAsync();
                    return (response.StatusCode, body);
                }).ToArray();

                barrier.SetResult();
                var concurrentResults = await Task.WhenAll(tasks);

                Assert.All(concurrentResults, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));
                var winningBody = concurrentResults[0].body;
                Assert.False(string.IsNullOrWhiteSpace(winningBody));
                Assert.All(concurrentResults, r => Assert.Equal(winningBody, r.body));

                int ordersCountBeforeReplay;
                using (var scopeBefore = _factory.Services.CreateScope())
                {
                    var db = scopeBefore.ServiceProvider.GetRequiredService<ZentricDbContext>();
                    ordersCountBeforeReplay = await db.CustomerOrders.AsNoTracking().CountAsync(o => o.BuyerId == buyerId);
                    var keyRows = await db.IdempotencyKeys.AsNoTracking().CountAsync(k => k.Key == idempotencyKey);
                    Assert.Equal(1, keyRows);
                }

                using var replayClient = _factory.CreateClient();
                replayClient.DefaultRequestHeaders.Authorization = buyerClient.DefaultRequestHeaders.Authorization;
                replayClient.DefaultRequestHeaders.Add("Idempotency-Key", idempotencyKey);
                using var replayResponse = await replayClient.PostAsync("/api/orders/cart", content: null);
                var replayBody = await replayResponse.Content.ReadAsStringAsync();

                Assert.Equal(HttpStatusCode.OK, replayResponse.StatusCode);
                Assert.Equal(winningBody, replayBody);

                using var scopeAfter = _factory.Services.CreateScope();
                var dbAfter = scopeAfter.ServiceProvider.GetRequiredService<ZentricDbContext>();
                var ordersCountAfterReplay = await dbAfter.CustomerOrders.AsNoTracking().CountAsync(o => o.BuyerId == buyerId);
                Assert.Equal(ordersCountBeforeReplay, ordersCountAfterReplay);
            }
        }

        /// <summary>
        /// Objetivo: Verificar que solicitudes simultáneas de retiro (POST /api/seller/payouts/request) por el saldo total disponible
        /// están protegidas por transacción Serializable: como máximo 1 tiene éxito y los retiros no rechazados jamás superan totalSettled.
        /// Entradas: Vendedor con factura VendorDetail liquidada de 150.000 COP y 4 solicitudes concurrentes de retiro por 150.000 COP.
        /// Aserciones: Sin 500, exactamente 1 respuesta 200 OK, rechazos en 400/409 ProblemDetails y suma persistida &lt;= 150.000 COP.
        /// </summary>
        [Fact(DisplayName = "4. Carrera concurrente de RequestPayout: como máximo 1 retiro exitoso y el total jamás supera totalSettled")]
        public async Task ConcurrentRequestPayout_FullAvailableBalance_AtMostOneSucceedsAndNeverExceedsSettled()
        {
            await _factory.Actors.EnsureSeededAsync();
            var (sellerClient, sellerId) = await CreateFreshUserClientAsync("Seller", "Vendedor Retiro Carrera");
            using (sellerClient)
            {
                const decimal settledAmount = 150_000m;
                var invoiceId = Guid.NewGuid();

                using (var setupScope = _factory.Services.CreateScope())
                {
                    var db = setupScope.ServiceProvider.GetRequiredService<ZentricDbContext>();
                    db.Invoices.Add(new InvoiceDbModel
                    {
                        Id = invoiceId,
                        CustomerOrderId = Guid.NewGuid(),
                        Type = InvoiceType.VendorDetail,
                        VendorId = sellerId,
                        Status = InvoiceStatus.Issued,
                        TotalAmount = new MoneyDbModel { Amount = settledAmount, Currency = "COP" },
                        IssuedAt = DateTime.UtcNow
                    });
                    await db.SaveChangesAsync();
                }

                const int concurrency = 4;
                var barrier = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

                var tasks = Enumerable.Range(0, concurrency).Select(async _ =>
                {
                    using var perCallClient = _factory.CreateClient();
                    perCallClient.DefaultRequestHeaders.Authorization = sellerClient.DefaultRequestHeaders.Authorization;

                    await barrier.Task;
                    using var response = await perCallClient.PostAsJsonAsync("/api/seller/payouts/request", new
                    {
                        amount = settledAmount,
                        currency = "COP"
                    });
                    var body = await response.Content.ReadAsStringAsync();
                    return (response.StatusCode, response.Content.Headers.ContentType?.MediaType, body);
                }).ToArray();

                barrier.SetResult();
                var results = await Task.WhenAll(tasks);

                Assert.DoesNotContain(results, r => r.StatusCode == HttpStatusCode.InternalServerError);
                var okCount = results.Count(r => r.StatusCode == HttpStatusCode.OK);
                Assert.Equal(1, okCount);

                foreach (var rejected in results.Where(r => r.StatusCode != HttpStatusCode.OK))
                {
                    Assert.True(
                        rejected.StatusCode == HttpStatusCode.BadRequest || rejected.StatusCode == HttpStatusCode.Conflict,
                        $"Se esperaba 400 o 409 en rechazo concurrente de retiro, pero respondió {(int)rejected.StatusCode}: {rejected.body}");
                    Assert.Equal("application/problem+json", rejected.MediaType);
                }

                using var verifyScope = _factory.Services.CreateScope();
                var verifyDb = verifyScope.ServiceProvider.GetRequiredService<ZentricDbContext>();
                var activePayouts = await verifyDb.SellerPayouts
                    .AsNoTracking()
                    .Where(p => p.SellerId == sellerId && p.Status != "Rejected")
                    .ToListAsync();

                Assert.Single(activePayouts);
                Assert.True(activePayouts.Sum(p => p.Amount) <= settledAmount);
                Assert.Equal(settledAmount, activePayouts.Sum(p => p.Amount));
            }
        }

        private async Task<(HttpClient Client, Guid UserId)> CreateFreshUserClientAsync(string role, string fullName)
        {
            var email = $"e2e-conc-{Guid.NewGuid():N}@zentric-e2e.test";
            var document = $"DOC-{Guid.NewGuid():N}"[..18];

            using var registrationClient = string.Equals(role, "Buyer", StringComparison.OrdinalIgnoreCase)
                ? _factory.CreateClient()
                : _factory.Actors.ClientFor("Admin");

            using var createResp = await registrationClient.PostAsJsonAsync("/api/users", new
            {
                email,
                fullName,
                identityDocument = document,
                password = ZentricApiFactory.ActorPassword,
                role,
            });
            createResp.EnsureSuccessStatusCode();
            var userId = Guid.Parse((await createResp.Content.ReadAsStringAsync()).Trim('"'));

            using var loginClient = _factory.CreateClient();
            using var loginResp = await loginClient.PostAsJsonAsync("/api/auth/login", new
            {
                email,
                password = ZentricApiFactory.ActorPassword,
            });
            loginResp.EnsureSuccessStatusCode();
            var loginJson = await loginResp.Content.ReadFromJsonAsync<JsonElement>();
            var token = loginJson.GetProperty("token").GetString()!;

            var client = _factory.CreateClient();
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
            return (client, userId);
        }

        private static async Task<Guid> CreateCartWithItemAsync(HttpClient buyerClient, Guid variantId, int quantity)
        {
            using var cartResponse = await buyerClient.PostAsync("/api/orders/cart", content: null);
            cartResponse.EnsureSuccessStatusCode();
            var orderId = Guid.Parse((await cartResponse.Content.ReadAsStringAsync()).Trim('"'));

            using var addItemResponse = await buyerClient.PostAsJsonAsync("/api/orders/cart/items", new
            {
                orderId,
                variantId,
                quantity,
            });
            addItemResponse.EnsureSuccessStatusCode();

            return orderId;
        }
    }
}
