using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Zentric.Application.Common.Ports;
using Zentric.Application.Returns.Commands;
using Zentric.Domain.Buyers.Ports;
using Zentric.Domain.Inventories;
using Zentric.Domain.Inventories.Ports;
using Zentric.Domain.Orders.Enums;
using Zentric.Domain.Orders.Ports;
using Zentric.Domain.Products;
using Zentric.Domain.Products.Enums;
using Zentric.Domain.Products.Ports;
using Zentric.Domain.Products.ValueObjects;
using Zentric.Domain.Returns;
using Zentric.Domain.Returns.Enums;
using Zentric.Domain.Returns.Ports;
using Zentric.Domain.Returns.Services;
using Zentric.Domain.Users.Enums;
using Zentric.Domain.Users.Ports;
using Zentric.Domain.Warehouses.Enum;
using Zentric.Domain.Warehouses.Ports;
using Zentric.Infrastructure.BackgroundServices;
using Zentric.Infrastructure.Persistence;
using Zentric.Infrastructure.Persistence.Models;
using Zentric.Infrastructure.Security;
using Zentric.Tests.Security;

namespace Zentric.Tests.E2E
{
    /// <summary>
    /// Pruebas E2E reales de expiración temporal, cancelación cooperativa en PostgreSQL/EF Core
    /// y resiliencia ante timeouts HTTP reales en envío transaccional de correos.
    /// </summary>
    [Collection(ApiCollection.Name)]
    public sealed class TimeoutAndCancellationE2ETests
    {
        private readonly ZentricApiFactory _factory;

        public TimeoutAndCancellationE2ETests(ZentricApiFactory factory) => _factory = factory;

        /// <summary>
        /// Objetivo: Verificar que CheckoutTimeoutService.ProcessExpiredOrdersAsync contra PostgreSQL real cancela
        /// únicamente pedidos cuyo CheckoutStartedAt supera 15 minutos (16m), devuelve el stock reservado entre
        /// múltiples bodegas hacia AvailableQuantity y deja intactos pedidos activos (10m).
        /// Entradas: Dos bodegas con stock reservado (3 y 2), un pedido expirado hace 16 minutos (qty=4) y otro activo hace 10 minutos (qty=1).
        /// Aserciones: El pedido de 16m pasa a Cancelled, el de 10m sigue PendingPayment, y el stock se restituye (8/0 y 3/1) de forma idempotente.
        /// </summary>
        [Fact(DisplayName = "1. CheckoutTimeoutService.ProcessExpiredOrdersAsync expira pedidos >15m, deja activos los de 10m y restituye stock multibodega en PostgreSQL")]
        public async Task CheckoutTimeoutService_ProcessExpiredOrdersAsync_Expires16MinOrderReturnsMultiWarehouseStockAndKeeps10MinActive()
        {
            var now = new DateTime(2026, 12, 4, 15, 0, 0, DateTimeKind.Utc);
            var variantId = Guid.NewGuid();
            var vendorId = Guid.NewGuid();
            var buyerId = Guid.NewGuid();

            var inv1 = new Inventory(variantId, Guid.NewGuid(), availableQuantity: 5, reservedQuantity: 3, damagedQuantity: 0);
            var inv2 = new Inventory(variantId, Guid.NewGuid(), availableQuantity: 2, reservedQuantity: 2, damagedQuantity: 0);

            var expiredOrderId = Guid.NewGuid();
            var activeOrderId = Guid.NewGuid();

            using (var setupScope = _factory.Services.CreateScope())
            {
                var db = setupScope.ServiceProvider.GetRequiredService<ZentricDbContext>();
                var invRepo = setupScope.ServiceProvider.GetRequiredService<IInventoryRepository>();

                await invRepo.AddAsync(inv1);
                await invRepo.AddAsync(inv2);

                db.CustomerOrders.AddRange(
                    new CustomerOrderDbModel
                    {
                        Id = expiredOrderId,
                        BuyerId = buyerId,
                        Status = OrderStatus.PendingPayment,
                        CreatedAt = now.AddMinutes(-20),
                        UpdatedAt = now.AddMinutes(-16),
                        CheckoutStartedAt = now.AddMinutes(-16),
                        Items = new List<OrderItemDbModel>
                        {
                            new()
                            {
                                Id = Guid.NewGuid(),
                                CustomerOrderId = expiredOrderId,
                                VariantId = variantId,
                                VendorId = vendorId,
                                Quantity = 4,
                                UnitPrice = new MoneyDbModel { Amount = 30_000m, Currency = "COP" }
                            }
                        }
                    },
                    new CustomerOrderDbModel
                    {
                        Id = activeOrderId,
                        BuyerId = buyerId,
                        Status = OrderStatus.PendingPayment,
                        CreatedAt = now.AddMinutes(-12),
                        UpdatedAt = now.AddMinutes(-10),
                        CheckoutStartedAt = now.AddMinutes(-10),
                        Items = new List<OrderItemDbModel>
                        {
                            new()
                            {
                                Id = Guid.NewGuid(),
                                CustomerOrderId = activeOrderId,
                                VariantId = variantId,
                                VendorId = vendorId,
                                Quantity = 1,
                                UnitPrice = new MoneyDbModel { Amount = 30_000m, Currency = "COP" }
                            }
                        }
                    });

                await db.SaveChangesAsync();
            }

            try
            {
                var clock = new ManualClock(new DateTimeOffset(now, TimeSpan.Zero));
                using var service = new CheckoutTimeoutService(
                    _factory.Services,
                    NullLogger<CheckoutTimeoutService>.Instance,
                    clock);

                var processed = await service.ProcessExpiredOrdersAsync(CancellationToken.None);
                Assert.True(processed >= 1);

                using (var verifyScope = _factory.Services.CreateScope())
                {
                    var db = verifyScope.ServiceProvider.GetRequiredService<ZentricDbContext>();

                    var expiredDb = await db.CustomerOrders.AsNoTracking().SingleAsync(o => o.Id == expiredOrderId);
                    var activeDb = await db.CustomerOrders.AsNoTracking().SingleAsync(o => o.Id == activeOrderId);

                    Assert.Equal(OrderStatus.Cancelled, expiredDb.Status);
                    Assert.Equal(OrderStatus.PendingPayment, activeDb.Status);

                    var inv1Db = await db.Inventories.AsNoTracking().SingleAsync(i => i.Id == inv1.Id);
                    var inv2Db = await db.Inventories.AsNoTracking().SingleAsync(i => i.Id == inv2.Id);

                    // 4 unidades restituidas: 3 desde inv1 (5+3=8, 0) y 1 desde inv2 (2+1=3, 1)
                    Assert.Equal(8, inv1Db.AvailableQuantity);
                    Assert.Equal(0, inv1Db.ReservedQuantity);
                    Assert.Equal(3, inv2Db.AvailableQuantity);
                    Assert.Equal(1, inv2Db.ReservedQuantity);
                }

                // Segunda pasada idempotente: no vuelve a tocar el pedido activo ni el stock ya devuelto
                await service.ProcessExpiredOrdersAsync(CancellationToken.None);

                using (var idempotentScope = _factory.Services.CreateScope())
                {
                    var db = idempotentScope.ServiceProvider.GetRequiredService<ZentricDbContext>();
                    var activeDb = await db.CustomerOrders.AsNoTracking().SingleAsync(o => o.Id == activeOrderId);
                    var inv1Db = await db.Inventories.AsNoTracking().SingleAsync(i => i.Id == inv1.Id);
                    var inv2Db = await db.Inventories.AsNoTracking().SingleAsync(i => i.Id == inv2.Id);

                    Assert.Equal(OrderStatus.PendingPayment, activeDb.Status);
                    Assert.Equal(8, inv1Db.AvailableQuantity);
                    Assert.Equal(0, inv1Db.ReservedQuantity);
                    Assert.Equal(3, inv2Db.AvailableQuantity);
                    Assert.Equal(1, inv2Db.ReservedQuantity);
                }
            }
            finally
            {
                using var cleanupScope = _factory.Services.CreateScope();
                var db = cleanupScope.ServiceProvider.GetRequiredService<ZentricDbContext>();
                var ordIds = new[] { expiredOrderId, activeOrderId };
                await db.CustomerOrders.Where(o => ordIds.Contains(o.Id)).ExecuteDeleteAsync();
                var invIds = new[] { inv1.Id, inv2.Id };
                await db.Inventories.Where(i => invIds.Contains(i.Id)).ExecuteDeleteAsync();
            }
        }

        /// <summary>
        /// Objetivo: Verificar que CancellationToken cancelado sobre consultas y escrituras EF Core contra PostgreSQL real
        /// lanza OperationCanceledException limpiamente sin persistir cambios parciales ni corromper el estado.
        /// Entradas: CancellationTokenSource cancelado pasado a ProductRepository.GetPagedAsync, CustomerOrderRepository.GetExpiredOrdersAsync
        /// y UnitOfWork.SaveChangesAsync tras agregar un producto.
        /// Aserciones: Todas las llamadas lanzan OperationCanceledException y el producto no queda persistido en PostgreSQL.
        /// </summary>
        [Fact(DisplayName = "2. CancellationToken cancelado en EF Core/PostgreSQL lanza OperationCanceledException y no persiste cambios parciales")]
        public async Task CancellationToken_CancelledOnPostgresQueriesAndSaveChanges_ThrowsOperationCanceledWithoutPersisting()
        {
            var cancelledProduct = new Product(
                "Producto Cancelado E2E",
                "No debe guardarse al cancelar",
                new Money(15_000m, "COP"),
                Guid.NewGuid(),
                ProductType.Digital);

            using var cts = new CancellationTokenSource();
            cts.Cancel();

            using (var scope = _factory.Services.CreateScope())
            {
                var productRepo = scope.ServiceProvider.GetRequiredService<IProductRepository>();
                var orderRepo = scope.ServiceProvider.GetRequiredService<ICustomerOrderRepository>();
                var uow = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();

                await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
                    productRepo.GetPagedAsync(null, ProductStatus.Published, 0, 10, cts.Token));

                await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
                    orderRepo.GetExpiredOrdersAsync(DateTime.UtcNow, cts.Token));

                await productRepo.AddAsync(cancelledProduct, CancellationToken.None);
                await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
                    uow.SaveChangesAsync(cts.Token));
            }

            using var verifyScope = _factory.Services.CreateScope();
            var db = verifyScope.ServiceProvider.GetRequiredService<ZentricDbContext>();
            var exists = await db.Products.AsNoTracking().AnyAsync(p => p.Id == cancelledProduct.Id);
            Assert.False(exists);
        }

        /// <summary>
        /// Objetivo: Verificar que ResendEmailSender con un HttpClient.Timeout real corto (50ms) frente a un HttpMessageHandler lento
        /// absorbe la expiración (TaskCanceledException), registra el error de transporte y mantiene intacto el flujo best-effort
        /// de ApproveReturnCommandHandler contra PostgreSQL real.
        /// Entradas: SlowDelayMessageHandler (5s), HttpClient.Timeout=50ms, ResendEmailSender con ApiKey activa y ApproveReturnCommand real.
        /// Aserciones: Los envíos directos y ApproveReturnCommandHandler completan sin lanzar excepción, registran LogLevel.Error y persisten ReturnStatus.Approved.
        /// </summary>
        [Fact(DisplayName = "3. ResendEmailSender con HttpClient.Timeout corto frente a handler lento degrada best-effort y no falla ApproveReturn")]
        public async Task ResendEmailSender_ShortHttpClientTimeoutAgainstSlowHandler_LogsErrorAndPreservesBestEffortApproveReturn()
        {
            var handler = new SlowDelayMessageHandler(TimeSpan.FromSeconds(5));
            using var httpClient = new HttpClient(handler)
            {
                Timeout = TimeSpan.FromMilliseconds(50)
            };

            var config = new ConfigurationBuilder()
                .AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["Resend:ApiKey"] = "re_timeout_e2e_key",
                    ["Resend:FromEmail"] = "Zentric <no-reply@zentric.me>",
                    ["Frontend:BaseUrl"] = "http://localhost:15434"
                })
                .Build();

            var logger = new CapturingLogger<ResendEmailSender>();
            var emailSender = new ResendEmailSender(httpClient, config, logger);

            var resetEx = await Record.ExceptionAsync(() =>
                emailSender.SendPasswordResetEmailAsync("buyer-timeout@zentric-e2e.test", "http://localhost:15434/reset?t=1"));
            var refundEx = await Record.ExceptionAsync(() =>
                emailSender.SendRefundProcessedEmailAsync("buyer-timeout@zentric-e2e.test", "Comprador Timeout", "Producto Test", "ORD12345", 50_000m, "COP"));

            Assert.Null(resetEx);
            Assert.Null(refundEx);
            Assert.Equal(2, handler.CallCount);
            Assert.Equal(2, logger.ErrorLogs.Count);
            Assert.All(logger.ErrorLogs, entry => Assert.IsType<TaskCanceledException>(entry.Exception));

            // Verificación integrada con PostgreSQL real: ApproveReturnCommandHandler debe aprobar y persistir aunque el correo expire
            var vendorId = Guid.NewGuid();
            var buyerId = Guid.NewGuid();
            var warehouseId = Guid.NewGuid();
            var product = new Product(
                "Producto Timeout Devolucion",
                "Prueba best-effort de correo",
                new Money(60_000m, "COP"),
                vendorId,
                ProductType.Physical,
                new (string Sku, IEnumerable<VariantAttribute> Attributes)[]
                {
                    ($"TO-{Guid.NewGuid():N}"[..14], new[] { new VariantAttribute("Color", "Gris") })
                });
            var variantId = product.Variants.Single().Id;
            var returnReq = new ReturnRequest(Guid.NewGuid(), variantId, warehouseId, 1, ProductType.Physical);

            using (var setupScope = _factory.Services.CreateScope())
            {
                var db = setupScope.ServiceProvider.GetRequiredService<ZentricDbContext>();
                var productRepo = setupScope.ServiceProvider.GetRequiredService<IProductRepository>();
                var returnRepo = setupScope.ServiceProvider.GetRequiredService<IReturnRequestRepository>();

                await productRepo.AddAsync(product);
                await returnRepo.AddAsync(returnReq);

                db.Warehouses.Add(new WarehouseDbModel
                {
                    Id = warehouseId,
                    Name = "Bodega Timeout",
                    Location = "Medellin",
                    Capacity = 100,
                    Type = WarehouseType.Vendor,
                    VendorId = vendorId,
                    IsActive = true,
                    CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow
                });
                db.CustomerOrders.Add(new CustomerOrderDbModel
                {
                    Id = returnReq.CustomerOrderId,
                    BuyerId = buyerId,
                    Status = OrderStatus.Delivered,
                    CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow
                });
                db.Users.Add(new UserDbModel
                {
                    Id = buyerId,
                    IdentityDocument = $"DOC-TO-{Guid.NewGuid():N}"[..16],
                    FirstName = "Comprador",
                    LastName = "Timeout",
                    Email = $"timeout-{Guid.NewGuid():N}@zentric-e2e.test",
                    PasswordHash = "hash",
                    Role = UserRole.Buyer,
                    Status = UserStatus.Active,
                    CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow
                });
                db.Buyers.Add(new BuyerDbModel
                {
                    UserId = buyerId,
                    MainAddress = new AddressDbModel
                    {
                        Street = "Calle 1",
                        City = "Bogota",
                        State = "Cundinamarca",
                        ZipCode = "110111",
                        Country = "Colombia"
                    },
                    IsActiveForCommerce = true,
                    CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow
                });

                await db.SaveChangesAsync();
            }

            try
            {
                using (var execScope = _factory.Services.CreateScope())
                {
                    var sp = execScope.ServiceProvider;
                    var approveHandler = new ApproveReturnCommandHandler(
                        sp.GetRequiredService<IReturnRequestRepository>(),
                        sp.GetRequiredService<IUnitOfWork>(),
                        sp.GetRequiredService<ReturnsApprovalService>(),
                        sp.GetRequiredService<IProductRepository>(),
                        sp.GetRequiredService<IWarehouseRepository>(),
                        sp.GetRequiredService<ICustomerOrderRepository>(),
                        sp.GetRequiredService<IBuyerRepository>(),
                        sp.GetRequiredService<IUserRepository>(),
                        emailSender);

                    var result = await approveHandler.Handle(
                        new ApproveReturnCommand(returnReq.Id, vendorId, UserRole.Seller),
                        CancellationToken.None);

                    Assert.True(result.IsSuccess);
                }

                using var verifyScope = _factory.Services.CreateScope();
                var verifyRepo = verifyScope.ServiceProvider.GetRequiredService<IReturnRequestRepository>();
                var persisted = await verifyRepo.GetByIdAsync(returnReq.Id);

                Assert.NotNull(persisted);
                Assert.Equal(ReturnStatus.Approved, persisted.Status);
                Assert.Equal(3, handler.CallCount);
                Assert.Equal(3, logger.ErrorLogs.Count);
            }
            finally
            {
                using var cleanupScope = _factory.Services.CreateScope();
                var db = cleanupScope.ServiceProvider.GetRequiredService<ZentricDbContext>();
                await db.ReturnRequests.Where(r => r.Id == returnReq.Id).ExecuteDeleteAsync();
                await db.CustomerOrders.Where(o => o.Id == returnReq.CustomerOrderId).ExecuteDeleteAsync();
                await db.Buyers.Where(b => b.UserId == buyerId).ExecuteDeleteAsync();
                await db.Users.Where(u => u.Id == buyerId).ExecuteDeleteAsync();
                await db.Warehouses.Where(w => w.Id == warehouseId).ExecuteDeleteAsync();
                await db.Products.Where(p => p.Id == product.Id).ExecuteDeleteAsync();
            }
        }

        private sealed class SlowDelayMessageHandler : HttpMessageHandler
        {
            private readonly TimeSpan _delay;
            private int _callCount;

            public SlowDelayMessageHandler(TimeSpan delay) => _delay = delay;

            public int CallCount => Volatile.Read(ref _callCount);

            protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
            {
                Interlocked.Increment(ref _callCount);
                await Task.Delay(_delay, cancellationToken);
                return new HttpResponseMessage(System.Net.HttpStatusCode.OK);
            }
        }

        private sealed class CapturingLogger<T> : ILogger<T>
        {
            public List<(LogLevel Level, string Message, Exception? Exception)> ErrorLogs { get; } = new();

            public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

            public bool IsEnabled(LogLevel logLevel) => true;

            public void Log<TState>(
                LogLevel logLevel,
                EventId eventId,
                TState state,
                Exception? exception,
                Func<TState, Exception?, string> formatter)
            {
                if (logLevel >= LogLevel.Error)
                {
                    ErrorLogs.Add((logLevel, formatter(state, exception), exception));
                }
            }
        }
    }
}
