using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Moq;
using Xunit;
using Zentric.Application.Common.Ports;
using Zentric.Domain.Common.Ports;
using Zentric.Domain.Inventories;
using Zentric.Domain.Inventories.Events;
using Zentric.Domain.Inventories.Ports;
using Zentric.Domain.Orders;
using Zentric.Domain.Orders.Enums;
using Zentric.Domain.Orders.Events;
using Zentric.Domain.Orders.Ports;
using Zentric.Domain.Products.ValueObjects;
using Zentric.Infrastructure.BackgroundServices;
using Zentric.Infrastructure.Persistence;
using Zentric.Infrastructure.Persistence.Repositories;
using Zentric.Tests.Security;

namespace Zentric.Tests.BackgroundServices
{
    [Collection(CheckoutTimeoutPostgresFixture.CollectionName)]
    public class CheckoutTimeoutServiceChallengeTests
    {
        private readonly CheckoutTimeoutPostgresFixture _fixture;
        private readonly Mock<IDomainEventDispatcher> _dispatcherMock = new();
        private readonly Mock<ILogger<CheckoutTimeoutService>> _loggerMock = new();
        private readonly ManualClock _clock = new(new DateTimeOffset(2026, 10, 16, 15, 0, 0, TimeSpan.Zero));

        public CheckoutTimeoutServiceChallengeTests(CheckoutTimeoutPostgresFixture fixture)
        {
            _fixture = fixture;
        }

        private ServiceProvider CreateServiceProvider(
            CheckoutTimeoutPostgresFixture.OrderRepoCallLog? orderLog = null,
            CheckoutTimeoutPostgresFixture.InventoryRepoCallLog? inventoryLog = null,
            CheckoutTimeoutPostgresFixture.UnitOfWorkCallLog? uowLog = null)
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

                services.AddScoped(_ => _dispatcherMock.Object);
            });
        }

        [Fact]
        public async Task ProcessExpiredOrders_OrderWithZeroItems_CancelsOrderAndEmitsEvent()
        {
            await _fixture.ResetAsync();

            // Boundary condition 1: Expired PendingPayment order with 0 items
            var buyerId = Guid.NewGuid();
            var emptyOrder = new CustomerOrder(buyerId);
            await _fixture.SeedExpiredOrderAsync(emptyOrder, _clock.UtcNow);

            var orderLog = new CheckoutTimeoutPostgresFixture.OrderRepoCallLog();
            var inventoryLog = new CheckoutTimeoutPostgresFixture.InventoryRepoCallLog();
            var uowLog = new CheckoutTimeoutPostgresFixture.UnitOfWorkCallLog();

            using var sp = CreateServiceProvider(orderLog, inventoryLog, uowLog);
            using var service = new CheckoutTimeoutService(sp, _loggerMock.Object, _clock, _dispatcherMock.Object);

            var processed = await service.ProcessExpiredOrdersAsync(CancellationToken.None);

            Assert.Equal(1, processed);

            var reloadedOrder = await _fixture.ReloadOrderAsync(emptyOrder.Id, buyerId);
            Assert.NotNull(reloadedOrder);
            Assert.Equal(OrderStatus.Cancelled, reloadedOrder.Status);
            Assert.Equal(OrderCancellationCause.PaymentTimeout, reloadedOrder.CancellationCause);
            Assert.False(string.IsNullOrWhiteSpace(reloadedOrder.CancellationReason));

            Assert.Single(orderLog.UpdatedOrderIds, id => id == emptyOrder.Id);
            _dispatcherMock.Verify(d => d.AddEvent(It.Is<CartExpiredDomainEvent>(e => e.OrderId == emptyOrder.Id)), Times.Once);
            _dispatcherMock.Verify(d => d.DispatchEventsAsync(It.IsAny<CancellationToken>()), Times.Once);
            Assert.Equal(1, uowLog.SaveCount);
            Assert.Empty(inventoryLog.UpdatedInventoryIds);
        }

        [Fact]
        public async Task ProcessExpiredOrders_NoAvailableReservation_CancelsOrderWithoutThrowing()
        {
            await _fixture.ResetAsync();

            // Boundary condition 2: Expired order whose items have 0 reserved stock in inventory
            var buyerId = Guid.NewGuid();
            var variantId = Guid.NewGuid();
            var order = new CustomerOrder(buyerId);
            order.AddItem(variantId, Guid.NewGuid(), 5, new Money(20_000m, "COP"));
            order.Checkout();

            var warehouseId = Guid.NewGuid();
            var inventory = new Inventory(variantId, warehouseId, availableQuantity: 10, reservedQuantity: 0, damagedQuantity: 0);

            await _fixture.SeedExpiredOrderAsync(order, _clock.UtcNow, inventory);

            var orderLog = new CheckoutTimeoutPostgresFixture.OrderRepoCallLog();
            var inventoryLog = new CheckoutTimeoutPostgresFixture.InventoryRepoCallLog();
            var uowLog = new CheckoutTimeoutPostgresFixture.UnitOfWorkCallLog();

            using var sp = CreateServiceProvider(orderLog, inventoryLog, uowLog);
            using var service = new CheckoutTimeoutService(sp, _loggerMock.Object, _clock, _dispatcherMock.Object);

            var processed = await service.ProcessExpiredOrdersAsync(CancellationToken.None);

            Assert.Equal(1, processed);

            var reloadedOrder = await _fixture.ReloadOrderAsync(order.Id, buyerId);
            var reloadedInventory = await _fixture.ReloadInventoryAsync(inventory.Id);
            Assert.NotNull(reloadedOrder);
            Assert.NotNull(reloadedInventory);
            Assert.Equal(OrderStatus.Cancelled, reloadedOrder.Status);
            Assert.Equal(OrderCancellationCause.PaymentTimeout, reloadedOrder.CancellationCause);
            Assert.Equal(10, reloadedInventory.AvailableQuantity);
            Assert.Equal(0, reloadedInventory.ReservedQuantity);

            Assert.Empty(inventoryLog.UpdatedInventoryIds);
            Assert.Single(orderLog.UpdatedOrderIds, id => id == order.Id);
            Assert.Equal(1, uowLog.SaveCount);
        }

        [Fact]
        public async Task ProcessExpiredOrders_MultiWarehousePartialReservation_ReturnsAllAvailableReservationsAndCancels()
        {
            await _fixture.ResetAsync();

            // Boundary condition 3: Multi-warehouse partial returns
            // Item quantity is 10, but only 5 are reserved across two warehouses (WH1: 3, WH2: 2)
            var buyerId = Guid.NewGuid();
            var variantId = Guid.NewGuid();
            var order = new CustomerOrder(buyerId);
            order.AddItem(variantId, Guid.NewGuid(), 10, new Money(15_000m, "COP"));
            order.Checkout();

            var wh1 = Guid.NewGuid();
            var wh2 = Guid.NewGuid();
            var inv1 = new Inventory(variantId, wh1, availableQuantity: 5, reservedQuantity: 3, damagedQuantity: 0);
            var inv2 = new Inventory(variantId, wh2, availableQuantity: 8, reservedQuantity: 2, damagedQuantity: 0);

            await _fixture.SeedExpiredOrderAsync(order, _clock.UtcNow, inv1, inv2);

            var orderLog = new CheckoutTimeoutPostgresFixture.OrderRepoCallLog();
            var inventoryLog = new CheckoutTimeoutPostgresFixture.InventoryRepoCallLog();
            var uowLog = new CheckoutTimeoutPostgresFixture.UnitOfWorkCallLog();

            using var sp = CreateServiceProvider(orderLog, inventoryLog, uowLog);
            using var service = new CheckoutTimeoutService(sp, _loggerMock.Object, _clock, _dispatcherMock.Object);

            var processed = await service.ProcessExpiredOrdersAsync(CancellationToken.None);

            Assert.Equal(1, processed);

            var reloadedOrder = await _fixture.ReloadOrderAsync(order.Id, buyerId);
            var reloadedInv1 = await _fixture.ReloadInventoryAsync(inv1.Id);
            var reloadedInv2 = await _fixture.ReloadInventoryAsync(inv2.Id);
            Assert.NotNull(reloadedOrder);
            Assert.NotNull(reloadedInv1);
            Assert.NotNull(reloadedInv2);
            Assert.Equal(OrderStatus.Cancelled, reloadedOrder.Status);
            Assert.Equal(OrderCancellationCause.PaymentTimeout, reloadedOrder.CancellationCause);

            // inv1 had 3 reserved -> returned 3 -> reserved: 0, available: 8
            Assert.Equal(0, reloadedInv1.ReservedQuantity);
            Assert.Equal(8, reloadedInv1.AvailableQuantity);

            // inv2 had 2 reserved -> returned 2 -> reserved: 0, available: 10
            Assert.Equal(0, reloadedInv2.ReservedQuantity);
            Assert.Equal(10, reloadedInv2.AvailableQuantity);

            Assert.Single(inventoryLog.UpdatedInventoryIds, id => id == inv1.Id);
            Assert.Single(inventoryLog.UpdatedInventoryIds, id => id == inv2.Id);
            Assert.Single(orderLog.UpdatedOrderIds, id => id == order.Id);
            Assert.Equal(1, uowLog.SaveCount);
        }

        [Fact]
        public async Task ProcessExpiredOrders_MixedBatch_AllBoundaryOrdersProcessedIndependently()
        {
            await _fixture.ResetAsync();

            var buyerId = Guid.NewGuid();
            var variant1 = Guid.NewGuid();
            var variant2 = Guid.NewGuid();

            // Order 1: Expired PendingPayment with 0 items
            var orderZero = new CustomerOrder(buyerId);
            await _fixture.SeedExpiredOrderAsync(orderZero, _clock.UtcNow);

            // Order 2: No reservation in inventory
            var orderNoRes = new CustomerOrder(buyerId);
            orderNoRes.AddItem(variant1, Guid.NewGuid(), 2, new Money(10_000m, "COP"));
            orderNoRes.Checkout();
            var invNoRes = new Inventory(variant1, Guid.NewGuid(), availableQuantity: 5, reservedQuantity: 0, damagedQuantity: 0);
            await _fixture.SeedExpiredOrderAsync(orderNoRes, _clock.UtcNow, invNoRes);

            // Order 3: Multi-warehouse partial reservation
            var orderPartial = new CustomerOrder(buyerId);
            orderPartial.AddItem(variant2, Guid.NewGuid(), 8, new Money(12_000m, "COP"));
            orderPartial.Checkout();
            var invPartA = new Inventory(variant2, Guid.NewGuid(), availableQuantity: 2, reservedQuantity: 3, damagedQuantity: 0);
            var invPartB = new Inventory(variant2, Guid.NewGuid(), availableQuantity: 4, reservedQuantity: 1, damagedQuantity: 0);
            await _fixture.SeedExpiredOrderAsync(orderPartial, _clock.UtcNow, invPartA, invPartB);

            var uowLog = new CheckoutTimeoutPostgresFixture.UnitOfWorkCallLog();
            using var sp = CreateServiceProvider(uowLog: uowLog);
            using var service = new CheckoutTimeoutService(sp, _loggerMock.Object, _clock, _dispatcherMock.Object);

            var processed = await service.ProcessExpiredOrdersAsync(CancellationToken.None);

            Assert.Equal(3, processed);

            var reloadedZero = await _fixture.ReloadOrderAsync(orderZero.Id, buyerId);
            var reloadedNoRes = await _fixture.ReloadOrderAsync(orderNoRes.Id, buyerId);
            var reloadedPartial = await _fixture.ReloadOrderAsync(orderPartial.Id, buyerId);
            var reloadedInvNoRes = await _fixture.ReloadInventoryAsync(invNoRes.Id);
            var reloadedInvPartA = await _fixture.ReloadInventoryAsync(invPartA.Id);
            var reloadedInvPartB = await _fixture.ReloadInventoryAsync(invPartB.Id);

            Assert.NotNull(reloadedZero);
            Assert.NotNull(reloadedNoRes);
            Assert.NotNull(reloadedPartial);
            Assert.NotNull(reloadedInvNoRes);
            Assert.NotNull(reloadedInvPartA);
            Assert.NotNull(reloadedInvPartB);

            Assert.Equal(OrderStatus.Cancelled, reloadedZero.Status);
            Assert.Equal(OrderCancellationCause.PaymentTimeout, reloadedZero.CancellationCause);
            Assert.Equal(OrderStatus.Cancelled, reloadedNoRes.Status);
            Assert.Equal(OrderCancellationCause.PaymentTimeout, reloadedNoRes.CancellationCause);
            Assert.Equal(OrderStatus.Cancelled, reloadedPartial.Status);
            Assert.Equal(OrderCancellationCause.PaymentTimeout, reloadedPartial.CancellationCause);

            Assert.Equal(5, reloadedInvNoRes.AvailableQuantity);
            Assert.Equal(0, reloadedInvNoRes.ReservedQuantity);
            Assert.Equal(5, reloadedInvPartA.AvailableQuantity);
            Assert.Equal(0, reloadedInvPartA.ReservedQuantity);
            Assert.Equal(5, reloadedInvPartB.AvailableQuantity);
            Assert.Equal(0, reloadedInvPartB.ReservedQuantity);

            Assert.Equal(3, uowLog.SaveCount);
        }

        [Fact]
        public async Task ProcessExpiredOrders_MultiVariantOrder_MixedReservations_RestoresAvailableAndCancels()
        {
            await _fixture.ResetAsync();

            // Order with 2 variants:
            // Variant 1 has full reservation in WH1
            // Variant 2 has no reservation
            var buyerId = Guid.NewGuid();
            var variant1 = Guid.NewGuid();
            var variant2 = Guid.NewGuid();

            var order = new CustomerOrder(buyerId);
            order.AddItem(variant1, Guid.NewGuid(), 3, new Money(10_000m, "COP"));
            order.AddItem(variant2, Guid.NewGuid(), 2, new Money(15_000m, "COP"));
            order.Checkout();

            var invVar1 = new Inventory(variant1, Guid.NewGuid(), availableQuantity: 0, reservedQuantity: 3, damagedQuantity: 0);
            var invVar2 = new Inventory(variant2, Guid.NewGuid(), availableQuantity: 5, reservedQuantity: 0, damagedQuantity: 0);

            await _fixture.SeedExpiredOrderAsync(order, _clock.UtcNow, invVar1, invVar2);

            var orderLog = new CheckoutTimeoutPostgresFixture.OrderRepoCallLog();
            var inventoryLog = new CheckoutTimeoutPostgresFixture.InventoryRepoCallLog();
            var uowLog = new CheckoutTimeoutPostgresFixture.UnitOfWorkCallLog();

            using var sp = CreateServiceProvider(orderLog, inventoryLog, uowLog);
            using var service = new CheckoutTimeoutService(sp, _loggerMock.Object, _clock, _dispatcherMock.Object);

            var processed = await service.ProcessExpiredOrdersAsync(CancellationToken.None);

            Assert.Equal(1, processed);

            var reloadedOrder = await _fixture.ReloadOrderAsync(order.Id, buyerId);
            var reloadedInvVar1 = await _fixture.ReloadInventoryAsync(invVar1.Id);
            var reloadedInvVar2 = await _fixture.ReloadInventoryAsync(invVar2.Id);
            Assert.NotNull(reloadedOrder);
            Assert.NotNull(reloadedInvVar1);
            Assert.NotNull(reloadedInvVar2);

            Assert.Equal(OrderStatus.Cancelled, reloadedOrder.Status);
            Assert.Equal(OrderCancellationCause.PaymentTimeout, reloadedOrder.CancellationCause);

            // invVar1: restored 3 -> available: 3, reserved: 0
            Assert.Equal(3, reloadedInvVar1.AvailableQuantity);
            Assert.Equal(0, reloadedInvVar1.ReservedQuantity);
            Assert.Single(inventoryLog.UpdatedInventoryIds, id => id == invVar1.Id);

            // invVar2: never touched
            Assert.Equal(5, reloadedInvVar2.AvailableQuantity);
            Assert.Equal(0, reloadedInvVar2.ReservedQuantity);
            Assert.DoesNotContain(invVar2.Id, inventoryLog.UpdatedInventoryIds);

            Assert.Single(orderLog.UpdatedOrderIds, id => id == order.Id);
            Assert.Equal(1, uowLog.SaveCount);
        }
    }
}
