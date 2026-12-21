using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Moq;
using Xunit;
using Zentric.Application.Common.Messaging;
using Zentric.Application.Common.Models;
using Zentric.Application.Common.Ports;
using Zentric.Domain.Common.Ports;
using Zentric.Domain.Inventories;
using Zentric.Domain.Inventories.Events;
using Zentric.Domain.Inventories.Ports;
using Zentric.Domain.Orders;
using Zentric.Domain.Orders.Enums;
using Zentric.Domain.Orders.Ports;
using Zentric.Domain.Products.ValueObjects;
using Zentric.Infrastructure.BackgroundServices;
using Zentric.Infrastructure.Persistence;
using Zentric.Infrastructure.Persistence.Repositories;
using Zentric.Tests.Security;

namespace Zentric.Tests.BackgroundServices
{
    [Collection(CheckoutTimeoutPostgresFixture.CollectionName)]
    public class CheckoutTimeoutServiceTests
    {
        private readonly CheckoutTimeoutPostgresFixture _fixture;
        private readonly Mock<IDomainEventDispatcher> _dispatcherMock = new();
        private readonly Mock<ILogger<CheckoutTimeoutService>> _loggerMock = new();
        private readonly ManualClock _clock = new(new DateTimeOffset(2026, 10, 16, 12, 0, 0, TimeSpan.Zero));

        public CheckoutTimeoutServiceTests(CheckoutTimeoutPostgresFixture fixture)
        {
            _fixture = fixture;
        }

        private ServiceProvider CreateServiceProvider(
            CheckoutTimeoutPostgresFixture.OrderRepoCallLog? orderLog = null,
            CheckoutTimeoutPostgresFixture.InventoryRepoCallLog? inventoryLog = null,
            CheckoutTimeoutPostgresFixture.UnitOfWorkCallLog? uowLog = null,
            bool registerDispatcher = true)
        {
            return _fixture.CreateServiceProvider(services =>
            {
                if (orderLog != null)
                {
                    services.AddScoped<ICustomerOrderRepository>(sp =>
                        new CheckoutTimeoutPostgresFixture.RecordingOrderRepository(
                            new CustomerOrderRepository(sp.GetRequiredService<ZentricDbContext>()),
                            orderLog));
                }

                if (inventoryLog != null)
                {
                    services.AddScoped<IInventoryRepository>(sp =>
                        new CheckoutTimeoutPostgresFixture.RecordingInventoryRepository(
                            new InventoryRepository(sp.GetRequiredService<ZentricDbContext>()),
                            inventoryLog));
                }

                if (uowLog != null)
                {
                    services.AddScoped<IUnitOfWork>(sp =>
                        new CheckoutTimeoutPostgresFixture.RecordingUnitOfWork(
                            new CheckoutTimeoutPostgresFixture.SaveChangesUnitOfWork(sp.GetRequiredService<ZentricDbContext>()),
                            uowLog));
                }

                if (registerDispatcher)
                {
                    services.AddScoped(_ => _dispatcherMock.Object);
                }
            });
        }

        private static CustomerOrder CreateSampleOrder(Guid buyerId, Guid variantId, int quantity)
        {
            var order = new CustomerOrder(buyerId);
            order.AddItem(variantId, Guid.NewGuid(), quantity, new Money(50_000m, "COP"));
            order.Checkout();
            return order;
        }

        [Fact]
        public async Task ProcessExpiredOrders_15MinuteCutoff_QueriesUsingInjectedClockThreshold()
        {
            await _fixture.ResetAsync();

            var orderLog = new CheckoutTimeoutPostgresFixture.OrderRepoCallLog();
            using var sp = CreateServiceProvider(orderLog: orderLog);
            using var service = new CheckoutTimeoutService(sp, _loggerMock.Object, _clock, _dispatcherMock.Object);

            var processed = await service.ProcessExpiredOrdersAsync(CancellationToken.None);

            Assert.Equal(0, processed);
            var expectedThreshold = _clock.UtcNow.AddMinutes(-15).UtcDateTime;
            var capturedThreshold = Assert.Single(orderLog.ExpiredThresholds);
            Assert.Equal(expectedThreshold, capturedThreshold);
        }

        [Fact]
        public async Task ProcessExpiredOrders_InventoryRestitution_MatchesReservedStockAcrossWarehouses()
        {
            await _fixture.ResetAsync();

            // Pedido con item de cantidad 5
            var buyerId = Guid.NewGuid();
            var variantId = Guid.NewGuid();
            var order = CreateSampleOrder(buyerId, variantId, 5);

            // 2 bodegas distintas: Bodega A tiene 3 reservadas, Bodega B tiene 4 reservadas
            var warehouseA = Guid.NewGuid();
            var warehouseB = Guid.NewGuid();
            var inventoryA = new Inventory(variantId, warehouseA, availableQuantity: 10, reservedQuantity: 3, damagedQuantity: 0);
            var inventoryB = new Inventory(variantId, warehouseB, availableQuantity: 20, reservedQuantity: 4, damagedQuantity: 0);

            await _fixture.SeedExpiredOrderAsync(order, _clock.UtcNow, inventoryA, inventoryB);

            var orderLog = new CheckoutTimeoutPostgresFixture.OrderRepoCallLog();
            var inventoryLog = new CheckoutTimeoutPostgresFixture.InventoryRepoCallLog();
            var uowLog = new CheckoutTimeoutPostgresFixture.UnitOfWorkCallLog();

            using var sp = CreateServiceProvider(orderLog, inventoryLog, uowLog);
            using var service = new CheckoutTimeoutService(sp, _loggerMock.Object, _clock, _dispatcherMock.Object);

            var processed = await service.ProcessExpiredOrdersAsync(CancellationToken.None);

            Assert.Equal(1, processed);

            var reloadedOrder = await _fixture.ReloadOrderAsync(order.Id, buyerId);
            var reloadedInventoryA = await _fixture.ReloadInventoryAsync(inventoryA.Id);
            var reloadedInventoryB = await _fixture.ReloadInventoryAsync(inventoryB.Id);

            Assert.NotNull(reloadedOrder);
            Assert.NotNull(reloadedInventoryA);
            Assert.NotNull(reloadedInventoryB);

            Assert.Equal(OrderStatus.Cancelled, reloadedOrder.Status);
            Assert.Equal(OrderCancellationCause.PaymentTimeout, reloadedOrder.CancellationCause);
            Assert.False(string.IsNullOrWhiteSpace(reloadedOrder.CancellationReason));

            // Bodega B (tenia 4 reservadas) devolvio 4 a disponible -> disponible 24, reservado 0
            // Bodega A (tenia 3 reservadas) devolvio 1 restante -> disponible 11, reservado 2
            // Total retornado = 4 + 1 = 5
            Assert.Equal(0, reloadedInventoryB.ReservedQuantity);
            Assert.Equal(24, reloadedInventoryB.AvailableQuantity);
            Assert.Equal(2, reloadedInventoryA.ReservedQuantity);
            Assert.Equal(11, reloadedInventoryA.AvailableQuantity);

            Assert.Single(inventoryLog.UpdatedInventoryIds, id => id == inventoryB.Id);
            Assert.Single(inventoryLog.UpdatedInventoryIds, id => id == inventoryA.Id);
            Assert.Single(orderLog.UpdatedOrderIds, id => id == order.Id);
            Assert.Equal(1, uowLog.SaveCount);
        }

        [Fact]
        public async Task ProcessExpiredOrders_Idempotency_SecondRunDoesNotReProcess()
        {
            await _fixture.ResetAsync();

            var buyerId = Guid.NewGuid();
            var variantId = Guid.NewGuid();
            var order = CreateSampleOrder(buyerId, variantId, 2);
            var inventory = new Inventory(variantId, Guid.NewGuid(), availableQuantity: 10, reservedQuantity: 2, damagedQuantity: 0);

            await _fixture.SeedExpiredOrderAsync(order, _clock.UtcNow, inventory);

            var orderLog = new CheckoutTimeoutPostgresFixture.OrderRepoCallLog();
            var inventoryLog = new CheckoutTimeoutPostgresFixture.InventoryRepoCallLog();
            var uowLog = new CheckoutTimeoutPostgresFixture.UnitOfWorkCallLog();

            using var sp = CreateServiceProvider(orderLog, inventoryLog, uowLog);
            using var service = new CheckoutTimeoutService(sp, _loggerMock.Object, _clock, _dispatcherMock.Object);

            // Primera corrida
            var run1 = await service.ProcessExpiredOrdersAsync(CancellationToken.None);
            Assert.Equal(1, run1);

            var reloadedOrder = await _fixture.ReloadOrderAsync(order.Id, buyerId);
            var reloadedInventory = await _fixture.ReloadInventoryAsync(inventory.Id);
            Assert.NotNull(reloadedOrder);
            Assert.NotNull(reloadedInventory);
            Assert.Equal(OrderStatus.Cancelled, reloadedOrder.Status);
            Assert.Equal(OrderCancellationCause.PaymentTimeout, reloadedOrder.CancellationCause);
            Assert.Equal(0, reloadedInventory.ReservedQuantity);
            Assert.Equal(12, reloadedInventory.AvailableQuantity);

            // Segunda corrida (idempotencia)
            var run2 = await service.ProcessExpiredOrdersAsync(CancellationToken.None);
            Assert.Equal(0, run2);

            // Verificaciones: los repositorios solo se invocaron una vez en total
            Assert.Single(orderLog.UpdatedOrderIds, id => id == order.Id);
            Assert.Single(inventoryLog.UpdatedInventoryIds, id => id == inventory.Id);
            Assert.Equal(1, uowLog.SaveCount);
        }

        [Fact]
        public async Task ProcessExpiredOrders_RestartRecovery_ProcessesPendingExpiredOrdersAfterRestart()
        {
            await _fixture.ResetAsync();

            // Simula reinicio de proceso: una nueva instancia de CheckoutTimeoutService arranca
            // y recupera pedidos pendientes directamente de la base de datos persistida.
            var buyerId = Guid.NewGuid();
            var variantId = Guid.NewGuid();
            var order = CreateSampleOrder(buyerId, variantId, 1);
            var inventory = new Inventory(variantId, Guid.NewGuid(), availableQuantity: 5, reservedQuantity: 1, damagedQuantity: 0);

            await _fixture.SeedExpiredOrderAsync(order, _clock.UtcNow, inventory);

            var uowLog = new CheckoutTimeoutPostgresFixture.UnitOfWorkCallLog();
            using var sp = CreateServiceProvider(uowLog: uowLog);
            using var newServiceInstanceAfterRestart = new CheckoutTimeoutService(sp, _loggerMock.Object, _clock, _dispatcherMock.Object);

            var processed = await newServiceInstanceAfterRestart.ProcessExpiredOrdersAsync(CancellationToken.None);

            Assert.Equal(1, processed);

            var reloadedOrder = await _fixture.ReloadOrderAsync(order.Id, buyerId);
            var reloadedInventory = await _fixture.ReloadInventoryAsync(inventory.Id);
            Assert.NotNull(reloadedOrder);
            Assert.NotNull(reloadedInventory);
            Assert.Equal(OrderStatus.Cancelled, reloadedOrder.Status);
            Assert.Equal(OrderCancellationCause.PaymentTimeout, reloadedOrder.CancellationCause);
            Assert.Equal(0, reloadedInventory.ReservedQuantity);
            Assert.Equal(6, reloadedInventory.AvailableQuantity);
            Assert.Equal(1, uowLog.SaveCount);
        }

        [Fact]
        public async Task ProcessExpiredOrders_DispatchesCartExpiredDomainEvent()
        {
            await _fixture.ResetAsync();

            var buyerId = Guid.NewGuid();
            var variantId = Guid.NewGuid();
            var order = CreateSampleOrder(buyerId, variantId, 1);
            var inventory = new Inventory(variantId, Guid.NewGuid(), availableQuantity: 5, reservedQuantity: 1, damagedQuantity: 0);

            await _fixture.SeedExpiredOrderAsync(order, _clock.UtcNow, inventory);

            using var sp = CreateServiceProvider();
            using var service = new CheckoutTimeoutService(sp, _loggerMock.Object, _clock, _dispatcherMock.Object);

            var processed = await service.ProcessExpiredOrdersAsync(CancellationToken.None);

            Assert.Equal(1, processed);

            var reloadedOrder = await _fixture.ReloadOrderAsync(order.Id, buyerId);
            var reloadedInventory = await _fixture.ReloadInventoryAsync(inventory.Id);
            Assert.NotNull(reloadedOrder);
            Assert.NotNull(reloadedInventory);
            Assert.Equal(OrderStatus.Cancelled, reloadedOrder.Status);
            Assert.Equal(OrderCancellationCause.PaymentTimeout, reloadedOrder.CancellationCause);
            Assert.Equal(6, reloadedInventory.AvailableQuantity);
            Assert.Equal(0, reloadedInventory.ReservedQuantity);

            _dispatcherMock.Verify(
                d => d.AddEvent(It.Is<CartExpiredDomainEvent>(e => e.OrderId == order.Id && e.ExpiredAt == _clock.UtcNow)),
                Times.Once);

            _dispatcherMock.Verify(d => d.DispatchEventsAsync(It.IsAny<CancellationToken>()), Times.Once);
        }

        [Fact]
        public async Task ProcessExpiredOrders_ErrorInOneOrder_DoesNotAbortRemainingOrdersInBatch()
        {
            await _fixture.ResetAsync();

            var buyerId = Guid.NewGuid();
            var variantId = Guid.NewGuid();

            var failingOrder = CreateSampleOrder(buyerId, variantId, 1);
            var successfulOrder = CreateSampleOrder(buyerId, variantId, 1);
            var inventory = new Inventory(variantId, Guid.NewGuid(), availableQuantity: 10, reservedQuantity: 2, damagedQuantity: 0);

            await _fixture.SeedExpiredOrderAsync(failingOrder, _clock.UtcNow, inventory);
            await _fixture.SeedExpiredOrderAsync(successfulOrder, _clock.UtcNow);

            var orderLog = new CheckoutTimeoutPostgresFixture.OrderRepoCallLog
            {
                BeforeUpdateAsync = (order, _) =>
                {
                    if (order.Id == failingOrder.Id)
                    {
                        throw new InvalidOperationException("Simulated database failure for order 1");
                    }

                    return Task.CompletedTask;
                }
            };
            var uowLog = new CheckoutTimeoutPostgresFixture.UnitOfWorkCallLog();

            using var sp = CreateServiceProvider(orderLog: orderLog, uowLog: uowLog);
            using var service = new CheckoutTimeoutService(sp, _loggerMock.Object, _clock, _dispatcherMock.Object);

            var processed = await service.ProcessExpiredOrdersAsync(CancellationToken.None);

            // Solo 1 orden se proceso con exito, pero el lote no se aborto
            Assert.Equal(1, processed);

            var reloadedFailing = await _fixture.ReloadOrderAsync(failingOrder.Id, buyerId);
            var reloadedSuccessful = await _fixture.ReloadOrderAsync(successfulOrder.Id, buyerId);
            var reloadedInventory = await _fixture.ReloadInventoryAsync(inventory.Id);

            Assert.NotNull(reloadedFailing);
            Assert.NotNull(reloadedSuccessful);
            Assert.NotNull(reloadedInventory);

            Assert.Equal(OrderStatus.PendingPayment, reloadedFailing.Status);
            Assert.Null(reloadedFailing.CancellationCause);
            Assert.Equal(OrderStatus.Cancelled, reloadedSuccessful.Status);
            Assert.Equal(OrderCancellationCause.PaymentTimeout, reloadedSuccessful.CancellationCause);
            Assert.Equal(11, reloadedInventory.AvailableQuantity);
            Assert.Equal(1, reloadedInventory.ReservedQuantity);

            Assert.Single(orderLog.UpdatedOrderIds, id => id == successfulOrder.Id);
            Assert.DoesNotContain(failingOrder.Id, orderLog.UpdatedOrderIds);
            Assert.Equal(1, uowLog.SaveCount);
        }

        [Fact]
        public async Task BackgroundService_ExecuteAsync_StartsAndStopsGracefully()
        {
            await _fixture.ResetAsync();

            using var sp = CreateServiceProvider();
            using var service = new CheckoutTimeoutService(sp, _loggerMock.Object, _clock, _dispatcherMock.Object);

            using var cts = new CancellationTokenSource();
            var startTask = service.StartAsync(cts.Token);
            cts.Cancel();
            var stopTask = service.StopAsync(CancellationToken.None);
            await stopTask;
            await startTask;
            Assert.True(stopTask.IsCompletedSuccessfully);
        }

        [Fact]
        public async Task BackgroundService_StopAndDispose_AreIdempotent()
        {
            await _fixture.ResetAsync();

            using var sp = CreateServiceProvider();
            using var service = new CheckoutTimeoutService(sp, _loggerMock.Object, _clock, _dispatcherMock.Object);

            await service.StartAsync(CancellationToken.None);

            await service.StopAsync(CancellationToken.None);
            var firstStopTask = service.StopAsync(CancellationToken.None);
            await firstStopTask;
            var secondStopTask = service.StopAsync(CancellationToken.None);
            await secondStopTask;
            service.Dispose();
            service.Dispose();
            Assert.True(firstStopTask.IsCompletedSuccessfully);
            Assert.True(secondStopTask.IsCompletedSuccessfully);
        }

        /// <summary>
        /// Objetivo: Verificar que el constructor público de CheckoutTimeoutService resuelva IDomainEventDispatcher desde IServiceProvider y complete sin error cuando no está registrado y el IUnitOfWork configurado no depende de él (SaveChangesUnitOfWork). No valida que el UnitOfWork de producción funcione sin dispatcher.
        /// Entradas: ServiceProvider sin IDomainEventDispatcher (con SaveChangesUnitOfWork) y orden expirada con stock reservado.
        /// Aserciones: Cancela la orden, devuelve el stock y completa sin lanzar excepción por dispatcher nulo.
        /// </summary>
        [Fact(DisplayName = "9. CheckoutTimeoutService: Constructor público sin dispatcher funciona cuando IUnitOfWork no depende de él")]
        public async Task ProcessExpiredOrders_PublicConstructorWithoutDispatcher_WithSaveChangesUnitOfWork_CancelsOrderCleanly()
        {
            await _fixture.ResetAsync();

            var buyerId = Guid.NewGuid();
            var variantId = Guid.NewGuid();
            var order = CreateSampleOrder(buyerId, variantId, 2);
            var inventory = new Inventory(variantId, Guid.NewGuid(), availableQuantity: 3, reservedQuantity: 2, damagedQuantity: 0);

            await _fixture.SeedExpiredOrderAsync(order, _clock.UtcNow, inventory);

            var uowLog = new CheckoutTimeoutPostgresFixture.UnitOfWorkCallLog();
            using var sp = CreateServiceProvider(uowLog: uowLog, registerDispatcher: false);

            using var service = new CheckoutTimeoutService(sp, _loggerMock.Object, _clock);
            var processed = await service.ProcessExpiredOrdersAsync(CancellationToken.None);

            Assert.Equal(1, processed);

            var reloadedOrder = await _fixture.ReloadOrderAsync(order.Id, buyerId);
            var reloadedInventory = await _fixture.ReloadInventoryAsync(inventory.Id);
            Assert.NotNull(reloadedOrder);
            Assert.NotNull(reloadedInventory);
            Assert.Equal(OrderStatus.Cancelled, reloadedOrder.Status);
            Assert.Equal(OrderCancellationCause.PaymentTimeout, reloadedOrder.CancellationCause);
            Assert.Equal(5, reloadedInventory.AvailableQuantity);
            Assert.Equal(0, reloadedInventory.ReservedQuantity);
            Assert.Equal(1, uowLog.SaveCount);
        }

        /// <summary>
        /// Objetivo: Verificar que un fallo en UnitOfWork.SaveChangesAsync de una orden aislada se capture y no aborte el resto del lote.
        /// Entradas: Dos órdenes expiradas donde SaveChangesAsync falla en la primera y tiene éxito en la segunda.
        /// Aserciones: Retorna processed = 1 y registra LogError para la orden fallida.
        /// </summary>
        [Fact(DisplayName = "10. CheckoutTimeoutService: Fallo en SaveChangesAsync de una orden no aborta las siguientes del lote")]
        public async Task ProcessExpiredOrders_WhenSaveChangesThrowsOnFirstOrder_ContinuesWithNextOrder()
        {
            await _fixture.ResetAsync();

            var buyerId = Guid.NewGuid();
            var variantId = Guid.NewGuid();
            var order1 = CreateSampleOrder(buyerId, variantId, 1);
            var order2 = CreateSampleOrder(buyerId, variantId, 1);
            var inventory = new Inventory(variantId, Guid.NewGuid(), availableQuantity: 10, reservedQuantity: 2, damagedQuantity: 0);

            await _fixture.SeedExpiredOrderAsync(order1, _clock.UtcNow, inventory);
            await _fixture.SeedExpiredOrderAsync(order2, _clock.UtcNow);

            var uowLog = new CheckoutTimeoutPostgresFixture.UnitOfWorkCallLog
            {
                AfterSaveAsync = (attempt, _) =>
                {
                    if (attempt == 1)
                    {
                        throw new InvalidOperationException("Transient DB commit error");
                    }

                    return Task.CompletedTask;
                }
            };

            using var sp = CreateServiceProvider(uowLog: uowLog);
            using var service = new CheckoutTimeoutService(sp, _loggerMock.Object, _clock, _dispatcherMock.Object);

            var processed = await service.ProcessExpiredOrdersAsync(CancellationToken.None);

            Assert.Equal(1, processed);

            var reloaded1 = await _fixture.ReloadOrderAsync(order1.Id, buyerId);
            var reloaded2 = await _fixture.ReloadOrderAsync(order2.Id, buyerId);
            var reloadedInventory = await _fixture.ReloadInventoryAsync(inventory.Id);

            Assert.NotNull(reloaded1);
            Assert.NotNull(reloaded2);
            Assert.NotNull(reloadedInventory);

            var orders = new[] { reloaded1, reloaded2 };
            Assert.Single(orders, o => o.Status == OrderStatus.Cancelled && o.CancellationCause == OrderCancellationCause.PaymentTimeout);
            Assert.Single(orders, o => o.Status == OrderStatus.PendingPayment && o.CancellationCause == null);
            Assert.Equal(11, reloadedInventory.AvailableQuantity);
            Assert.Equal(1, reloadedInventory.ReservedQuantity);
            Assert.Equal(2, uowLog.SaveCount);

            _loggerMock.Verify(
                l => l.Log(
                    LogLevel.Error,
                    It.IsAny<EventId>(),
                    It.IsAny<It.IsAnyType>(),
                    It.IsAny<Exception>(),
                    It.IsAny<Func<It.IsAnyType, Exception?, string>>()),
                Times.Once);
        }

        /// <summary>
        /// Objetivo: Verificar la integración de CheckoutTimeoutService con UnitOfWork y DomainEventDispatcher reales de producción contra PostgreSQL.
        /// Entradas: Orden expirada con stock reservado y ServiceProvider con UnitOfWork, DomainEventDispatcher y un IMediator grabador.
        /// Aserciones: Cancela la orden con causa PaymentTimeout, restituye el stock y DomainEventDispatcher publica DomainEventNotification<CartExpiredDomainEvent>.
        /// </summary>
        [Fact(DisplayName = "11. CheckoutTimeoutService: Con UnitOfWork y DomainEventDispatcher reales cancela, persiste causa y publica evento")]
        public async Task ProcessExpiredOrders_WithProductionUnitOfWorkAndDomainEventDispatcher_CancelsOrderAndPublishesEvent()
        {
            await _fixture.ResetAsync();

            var buyerId = Guid.NewGuid();
            var variantId = Guid.NewGuid();
            var order = CreateSampleOrder(buyerId, variantId, 2);
            var inventory = new Inventory(variantId, Guid.NewGuid(), availableQuantity: 4, reservedQuantity: 2, damagedQuantity: 0);

            await _fixture.SeedExpiredOrderAsync(order, _clock.UtcNow, inventory);

            var mediator = new RecordingMediator();
            using var sp = _fixture.CreateServiceProvider(services =>
            {
                services.AddScoped<IMediator>(_ => mediator);
                services.AddScoped<IDomainEventDispatcher, DomainEventDispatcher>();
                services.AddScoped<IUnitOfWork, UnitOfWork>();
            });

            using var service = new CheckoutTimeoutService(sp, _loggerMock.Object, _clock);
            var processed = await service.ProcessExpiredOrdersAsync(CancellationToken.None);

            Assert.Equal(1, processed);

            var reloadedOrder = await _fixture.ReloadOrderAsync(order.Id, buyerId);
            var reloadedInventory = await _fixture.ReloadInventoryAsync(inventory.Id);
            Assert.NotNull(reloadedOrder);
            Assert.NotNull(reloadedInventory);
            Assert.Equal(OrderStatus.Cancelled, reloadedOrder.Status);
            Assert.Equal(OrderCancellationCause.PaymentTimeout, reloadedOrder.CancellationCause);
            Assert.False(string.IsNullOrWhiteSpace(reloadedOrder.CancellationReason));
            Assert.Equal(6, reloadedInventory.AvailableQuantity);
            Assert.Equal(0, reloadedInventory.ReservedQuantity);

            var notification = Assert.Single(
                mediator.PublishedNotifications.OfType<DomainEventNotification<CartExpiredDomainEvent>>());
            Assert.Equal(order.Id, notification.DomainEvent.OrderId);
            Assert.Equal(_clock.UtcNow, notification.DomainEvent.ExpiredAt);
        }

        private sealed class RecordingMediator : IMediator
        {
            public List<object> PublishedNotifications { get; } = new();

            public Task<TResponse> Send<TResponse>(IRequest<TResponse> request, CancellationToken cancellationToken = default)
                => throw new NotSupportedException($"Unexpected request {request.GetType().Name}.");

            public Task Publish(object notification, CancellationToken cancellationToken = default)
            {
                PublishedNotifications.Add(notification);
                return Task.CompletedTask;
            }
        }
    }
}
