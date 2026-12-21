using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Npgsql;
using Testcontainers.PostgreSql;
using Xunit;
using Zentric.Application.Billing.Commands;
using Zentric.Application.Common.Messaging;
using Zentric.Application.Common.Models;
using Zentric.Application.Common.Ports;
using Zentric.Application.Logistics.Queries;
using Zentric.Application.Orders.Commands;
using Zentric.Domain.Common.Ports;
using Zentric.Domain.Inventories;
using Zentric.Domain.Inventories.Ports;
using Zentric.Domain.Inventories.Services;
using Zentric.Domain.Logistics;
using Zentric.Domain.Logistics.Enums;
using Zentric.Domain.Logistics.Ports;
using Zentric.Domain.Orders;
using Zentric.Domain.Orders.Enums;
using Zentric.Domain.Orders.Ports;
using Zentric.Domain.Payments.Enums;
using Zentric.Domain.Payments.Ports;
using Zentric.Domain.Products;
using Zentric.Domain.Products.Enums;
using Zentric.Domain.Products.ValueObjects;
using Zentric.Domain.Users.Enums;
using Zentric.Infrastructure.BackgroundServices;
using Zentric.Infrastructure.Persistence;
using Zentric.Infrastructure.Persistence.Repositories;

namespace Zentric.Tests.Application.Orders;

public sealed class CancelPaymentPostgresTests
{
    [Fact]
    public async Task A_committed_payment_cannot_be_overwritten_by_cancellation()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:16.15-alpine").Build();
        await postgres.StartAsync();
        var connectionString = postgres.GetConnectionString();
        var options = new DbContextOptionsBuilder<ZentricDbContext>().UseNpgsql(connectionString).Options;
        var order = await SeedAsync(options);

        using var services = new ServiceCollection()
            .AddScoped(_ => new ZentricDbContext(options))
            .AddScoped<ICustomerOrderRepository, CustomerOrderRepository>()
            .AddScoped<IInventoryRepository, InventoryRepository>()
            .AddScoped<IFulfillmentOrderRepository, FulfillmentOrderRepository>()
            .AddScoped<IUnitOfWork, ProbeUnitOfWork>()
            .AddScoped<IPaymentTransaction, PaymentTransaction>()
            .BuildServiceProvider();
        using var cancellationScope = services.CreateScope();
        var cancel = ActivatorUtilities.CreateInstance<CancelOrderCommandHandler>(cancellationScope.ServiceProvider);
        using var bounded = new CancellationTokenSource(TimeSpan.FromSeconds(25));
        await using var paymentDb = new ZentricDbContext(options);
        var gateway = new BlockingGateway();
        var pay = CreatePayment(paymentDb, gateway, failAfterBilling: false);
        var command = new PayOrderCommand(order.Id, order.BuyerId, "review-synthetic-key");

        var payment = pay.Handle(command, bounded.Token);
        await gateway.Entered.Task.WaitAsync(bounded.Token);
        var cancellation = CancelByBuyerAsync(cancel, order, bounded.Token);
        try
        {
            await WaitForOrderWriterAsync(connectionString, bounded.Token);
        }
        finally
        {
            gateway.Release.TrySetResult();
        }

        var paid = await payment.WaitAsync(bounded.Token);
        Assert.True(paid.IsSuccess, paid.Error);
        var cancelled = await cancellation.WaitAsync(bounded.Token);
        await using var check = new ZentricDbContext(options);
        var status = await check.CustomerOrders.Select(row => row.Status).SingleAsync(bounded.Token);
        var receiptStatus = await check.PaymentReceipts.Select(row => row.Status).SingleAsync(bounded.Token);
        var invoices = await check.Invoices.CountAsync(bounded.Token);
        var stock = await check.Inventories.SingleAsync(bounded.Token);
        var replay = await CreatePayment(check, gateway, failAfterBilling: false).Handle(command, bounded.Token);
        Assert.True(status == OrderStatus.Paid && receiptStatus == PaymentStatus.Approved &&
            cancelled == 0 && stock.AvailableQuantity == 9 && stock.ReservedQuantity == 1 && invoices == 3,
            $"cancelled={cancelled}; status={status}; receipt={receiptStatus}; invoices={invoices}; available/reserved={stock.AvailableQuantity}/{stock.ReservedQuantity}; replay={replay.IsSuccess}");
    }

    [Fact]
    public async Task Concurrent_cancellations_return_both_reservations_to_shared_inventory()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:16.15-alpine").Build();
        await postgres.StartAsync();
        var connectionString = postgres.GetConnectionString();
        var options = new DbContextOptionsBuilder<ZentricDbContext>().UseNpgsql(connectionString).Options;
        var variantId = Guid.NewGuid();
        var inventory = new Inventory(variantId, Guid.NewGuid(), 8, 2, 0);
        var orders = Enumerable.Range(0, 2).Select(_ =>
        {
            var order = new CustomerOrder(Guid.NewGuid());
            order.AddItem(variantId, Guid.NewGuid(), 1, new Money(50, "COP"));
            order.Checkout();
            return order;
        }).ToArray();
        await using (var seed = new ZentricDbContext(options))
        {
            await seed.Database.EnsureCreatedAsync();
            foreach (var order in orders) await new CustomerOrderRepository(seed).AddAsync(order);
            await new InventoryRepository(seed).AddAsync(inventory);
            await seed.SaveChangesAsync();
        }

        using var bounded = new CancellationTokenSource(TimeSpan.FromSeconds(25));
        await using var blocker = new ZentricDbContext(options);
        await using var block = await blocker.Database.BeginTransactionAsync(bounded.Token);
        await blocker.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM \"Inventories\" WHERE \"Id\" = {inventory.Id} FOR UPDATE", bounded.Token);
        async Task<Result> CancelAsync(CustomerOrder order)
        {
            await using var db = new ZentricDbContext(options);
            var handler = new CancelOrderCommandHandler(new CustomerOrderRepository(db), new InventoryRepository(db),
                new FulfillmentOrderRepository(db), new ProbeUnitOfWork(db), new PaymentTransaction(db));
            return await handler.Handle(new CancelOrderCommand(order.Id, order.BuyerId), bounded.Token);
        }
        var cancellations = orders.Select(CancelAsync).ToArray();
        try
        {
            await using var connection = new NpgsqlConnection(connectionString);
            await connection.OpenAsync(bounded.Token);
            while (true)
            {
                await using var command = new NpgsqlCommand(
                    "SELECT COUNT(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query ILIKE '%Inventories%' AND pid <> pg_backend_pid()", connection);
                if (Convert.ToInt32(await command.ExecuteScalarAsync(bounded.Token)) >= 2) break;
                await Task.Delay(50, bounded.Token);
            }
        }
        finally
        {
            await block.CommitAsync(bounded.Token);
        }

        var results = await Task.WhenAll(cancellations).WaitAsync(bounded.Token);
        Assert.All(results, result => Assert.True(result.IsSuccess, result.Error));
        await using var check = new ZentricDbContext(options);
        var stock = await check.Inventories.AsNoTracking().SingleAsync(bounded.Token);
        Assert.Equal(10, stock.AvailableQuantity);
        Assert.Equal(0, stock.ReservedQuantity);
        Assert.Equal(2, await check.CustomerOrders.CountAsync(row => row.Status == OrderStatus.Cancelled, bounded.Token));
        Assert.Empty(await check.PaymentReceipts.ToListAsync(bounded.Token));
    }

    [Fact]
    public async Task Checkout_and_release_lock_shared_inventory_in_the_same_id_order()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:16.15-alpine").Build();
        await postgres.StartAsync();
        var connectionString = postgres.GetConnectionString();
        var options = new DbContextOptionsBuilder<ZentricDbContext>().UseNpgsql(connectionString).Options;

        // A (Id menor) tiene menos stock disponible que B (Id mayor). La reserva de checkout
        // elige primero B por AvailableQuantity DESC; la liberacion bloquea A y luego B por Id.
        var lowInventoryId = Guid.Parse("00000000-0000-0000-0000-000000000001");
        var highInventoryId = Guid.Parse("00000000-0000-0000-0000-000000000002");
        var vendorId = Guid.NewGuid();
        var product = new Product(
            "Producto Dos Bodegas",
            "Prueba determinista de orden de bloqueo entre reserva y liberacion",
            new Money(50_000m, "COP"),
            vendorId,
            ProductType.Physical,
            new (string Sku, IEnumerable<VariantAttribute> Attributes)[]
            {
                ($"TWO-{Guid.NewGuid():N}"[..14], new[] { new VariantAttribute("Color", "Negro") })
            });
        var variantId = product.Variants.Single().Id;
        var orderToCheckout = new CustomerOrder(Guid.NewGuid());
        orderToCheckout.AddItem(variantId, vendorId, 12, new Money(50_000m, "COP"));
        var orderToRelease = new CustomerOrder(Guid.NewGuid());
        orderToRelease.AddItem(variantId, vendorId, 2, new Money(50_000m, "COP"));
        orderToRelease.Checkout();
        var lowStock = new Inventory(variantId, Guid.NewGuid(), 2, 1, 0) { Id = lowInventoryId };
        var highStock = new Inventory(variantId, Guid.NewGuid(), 10, 1, 0) { Id = highInventoryId };

        await using (var seed = new ZentricDbContext(options))
        {
            await seed.Database.EnsureCreatedAsync();
            await new ProductRepository(seed).AddAsync(product);
            await new CustomerOrderRepository(seed).AddAsync(orderToCheckout);
            await new CustomerOrderRepository(seed).AddAsync(orderToRelease);
            await new InventoryRepository(seed).AddAsync(lowStock);
            await new InventoryRepository(seed).AddAsync(highStock);
            await seed.SaveChangesAsync();
        }

        using var bounded = new CancellationTokenSource(TimeSpan.FromSeconds(30));
        var readyForCancel = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var releaseCheckout = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

        await using var checkoutDb = new ZentricDbContext(options);
        var checkoutInventory = new LockOrderProbeInventoryRepository(
            new InventoryRepository(checkoutDb), readyForCancel, releaseCheckout, highInventoryId);
        var checkoutProductRepo = new ProductRepository(checkoutDb);
        var checkoutHandler = new CheckoutOrderCommandHandler(
            new CustomerOrderRepository(checkoutDb),
            checkoutProductRepo,
            new FulfillmentOrderRepository(checkoutDb),
            new InventoryReservationService(checkoutInventory, checkoutProductRepo),
            new UserRepository(checkoutDb),
            new ProbeUnitOfWork(checkoutDb),
            new PaymentTransaction(checkoutDb));

        await using var cancelDb = new ZentricDbContext(options);
        var cancelHandler = new CancelOrderCommandHandler(
            new CustomerOrderRepository(cancelDb),
            new InventoryRepository(cancelDb),
            new FulfillmentOrderRepository(cancelDb),
            new ProbeUnitOfWork(cancelDb),
            new PaymentTransaction(cancelDb));

        var checkoutTask = checkoutHandler.Handle(new CheckoutOrderCommand(orderToCheckout.Id, orderToCheckout.BuyerId), bounded.Token);
        await readyForCancel.Task.WaitAsync(bounded.Token);
        var cancelTask = cancelHandler.Handle(new CancelOrderCommand(orderToRelease.Id, orderToRelease.BuyerId), bounded.Token);
        if (checkoutInventory.Paused)
        {
            // La reserva sin bloqueo previo quedo detenida tras escribir la bodega de mayor stock.
            // Solo se reanuda cuando la liberacion ya esta esperando ese mismo bloqueo tras tomar el de Id menor.
            await WaitForInventoryLockWaiterAsync(connectionString, bounded.Token);
            releaseCheckout.TrySetResult();
        }

        var checkoutResult = await checkoutTask.WaitAsync(bounded.Token);
        var cancelResult = await cancelTask.WaitAsync(bounded.Token);
        Assert.True(checkoutResult.IsSuccess, checkoutResult.Error);
        Assert.True(cancelResult.IsSuccess, cancelResult.Error);

        await using var check = new ZentricDbContext(options);
        var stockLow = await check.Inventories.AsNoTracking().SingleAsync(i => i.Id == lowInventoryId, bounded.Token);
        var stockHigh = await check.Inventories.AsNoTracking().SingleAsync(i => i.Id == highInventoryId, bounded.Token);
        var checkoutStatus = await check.CustomerOrders.AsNoTracking().Where(o => o.Id == orderToCheckout.Id).Select(o => o.Status).SingleAsync(bounded.Token);
        var releaseStatus = await check.CustomerOrders.AsNoTracking().Where(o => o.Id == orderToRelease.Id).Select(o => o.Status).SingleAsync(bounded.Token);

        Assert.Equal(OrderStatus.PendingPayment, checkoutStatus);
        Assert.Equal(OrderStatus.Cancelled, releaseStatus);
        Assert.Equal(0, stockLow.AvailableQuantity);
        Assert.Equal(3, stockLow.ReservedQuantity);
        Assert.Equal(2, stockHigh.AvailableQuantity);
        Assert.Equal(9, stockHigh.ReservedQuantity);
        Assert.Equal(14, stockLow.AvailableQuantity + stockLow.ReservedQuantity + stockHigh.AvailableQuantity + stockHigh.ReservedQuantity);
    }

    [Fact]
    public async Task Checkout_racing_with_expiry_does_not_deadlock_across_two_warehouses()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:16.15-alpine").Build();
        await postgres.StartAsync();
        var connectionString = postgres.GetConnectionString();
        var options = new DbContextOptionsBuilder<ZentricDbContext>().UseNpgsql(connectionString).Options;

        // A (Id menor) tiene menos stock disponible que B (Id mayor). La reserva de checkout
        // elige primero B por AvailableQuantity DESC; la expiracion bloquea por Id y libera
        // despues de reservar, igual que la cancelacion.
        var lowInventoryId = Guid.Parse("00000000-0000-0000-0000-000000000001");
        var highInventoryId = Guid.Parse("00000000-0000-0000-0000-000000000002");
        var vendorId = Guid.NewGuid();
        var product = new Product(
            "Producto Dos Bodegas Expiracion",
            "Prueba determinista de orden de bloqueo entre reserva y expiracion",
            new Money(50_000m, "COP"),
            vendorId,
            ProductType.Physical,
            new (string Sku, IEnumerable<VariantAttribute> Attributes)[]
            {
                ($"EXP-{Guid.NewGuid():N}"[..14], new[] { new VariantAttribute("Color", "Blanco") })
            });
        var variantId = product.Variants.Single().Id;
        var orderToCheckout = new CustomerOrder(Guid.NewGuid());
        orderToCheckout.AddItem(variantId, vendorId, 12, new Money(50_000m, "COP"));
        var orderToExpire = new CustomerOrder(Guid.NewGuid());
        orderToExpire.AddItem(variantId, vendorId, 1, new Money(50_000m, "COP"));
        orderToExpire.Checkout();
        var lowStock = new Inventory(variantId, Guid.NewGuid(), 2, 1, 0) { Id = lowInventoryId };
        var highStock = new Inventory(variantId, Guid.NewGuid(), 10, 0, 0) { Id = highInventoryId };

        await using (var seed = new ZentricDbContext(options))
        {
            await seed.Database.EnsureCreatedAsync();
            await new ProductRepository(seed).AddAsync(product);
            await new CustomerOrderRepository(seed).AddAsync(orderToCheckout);
            await new CustomerOrderRepository(seed).AddAsync(orderToExpire);
            await new InventoryRepository(seed).AddAsync(lowStock);
            await new InventoryRepository(seed).AddAsync(highStock);
            await seed.SaveChangesAsync();
            await seed.CustomerOrders
                .Where(o => o.Id == orderToExpire.Id)
                .ExecuteUpdateAsync(set => set.SetProperty(o => o.CheckoutStartedAt, DateTime.UtcNow.AddMinutes(-16)));
        }

        using var bounded = new CancellationTokenSource(TimeSpan.FromSeconds(30));
        var readyForExpiry = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var releaseCheckout = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

        await using var checkoutDb = new ZentricDbContext(options);
        var checkoutInventory = new LockOrderProbeInventoryRepository(
            new InventoryRepository(checkoutDb), readyForExpiry, releaseCheckout, highInventoryId);
        var checkoutProductRepo = new ProductRepository(checkoutDb);
        var checkoutHandler = new CheckoutOrderCommandHandler(
            new CustomerOrderRepository(checkoutDb),
            checkoutProductRepo,
            new FulfillmentOrderRepository(checkoutDb),
            new InventoryReservationService(checkoutInventory, checkoutProductRepo),
            new UserRepository(checkoutDb),
            new ProbeUnitOfWork(checkoutDb),
            new PaymentTransaction(checkoutDb));

        using var services = new ServiceCollection()
            .AddScoped(_ => new ZentricDbContext(options))
            .AddScoped<ICustomerOrderRepository, CustomerOrderRepository>()
            .AddScoped<IInventoryRepository, InventoryRepository>()
            .AddScoped<IFulfillmentOrderRepository, FulfillmentOrderRepository>()
            .AddScoped<IUnitOfWork, ProbeUnitOfWork>()
            .BuildServiceProvider();
        using var expiry = new CheckoutTimeoutService(services, NullLogger<CheckoutTimeoutService>.Instance, new AdvancedClock());

        var checkoutTask = checkoutHandler.Handle(new CheckoutOrderCommand(orderToCheckout.Id, orderToCheckout.BuyerId), bounded.Token);
        await readyForExpiry.Task.WaitAsync(bounded.Token);
        var expiryTask = expiry.ProcessExpiredOrdersAsync(bounded.Token);
        if (checkoutInventory.Paused)
        {
            // La reserva sin bloqueo previo quedo detenida tras escribir la bodega de mayor stock.
            // Solo se reanuda cuando la expiracion ya esta esperando ese mismo bloqueo tras tomar el de Id menor.
            await WaitForInventoryLockWaiterAsync(connectionString, bounded.Token);
            releaseCheckout.TrySetResult();
        }

        var checkoutResult = await checkoutTask.WaitAsync(bounded.Token);
        var expiredCount = await expiryTask.WaitAsync(bounded.Token);
        Assert.True(checkoutResult.IsSuccess, checkoutResult.Error);
        Assert.Equal(1, expiredCount);

        await using var check = new ZentricDbContext(options);
        var low = await check.Inventories.AsNoTracking().SingleAsync(i => i.Id == lowInventoryId, bounded.Token);
        var high = await check.Inventories.AsNoTracking().SingleAsync(i => i.Id == highInventoryId, bounded.Token);
        var checkoutStatus = await check.CustomerOrders.AsNoTracking().Where(o => o.Id == orderToCheckout.Id).Select(o => o.Status).SingleAsync(bounded.Token);
        var expireStatus = await check.CustomerOrders.AsNoTracking().Where(o => o.Id == orderToExpire.Id).Select(o => o.Status).SingleAsync(bounded.Token);

        Assert.Equal(OrderStatus.PendingPayment, checkoutStatus);
        Assert.Equal(OrderStatus.Cancelled, expireStatus);
        Assert.True(low.AvailableQuantity >= 0 && low.ReservedQuantity >= 0 && high.AvailableQuantity >= 0 && high.ReservedQuantity >= 0);
        Assert.Equal(1, low.AvailableQuantity + high.AvailableQuantity);
        Assert.Equal(12, low.ReservedQuantity + high.ReservedQuantity);
        Assert.Equal(13, low.AvailableQuantity + low.ReservedQuantity + high.AvailableQuantity + high.ReservedQuantity);
    }

    [Fact]
    public async Task Foreign_buyer_cannot_cancel_or_release_stock()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:16.15-alpine").Build();
        await postgres.StartAsync();
        var options = new DbContextOptionsBuilder<ZentricDbContext>().UseNpgsql(postgres.GetConnectionString()).Options;
        var order = await SeedAsync(options);
        await using (var db = new ZentricDbContext(options))
        {
            var handler = new CancelOrderCommandHandler(new CustomerOrderRepository(db), new InventoryRepository(db), new FulfillmentOrderRepository(db), new ProbeUnitOfWork(db), new PaymentTransaction(db));
            var result = await handler.Handle(new CancelOrderCommand(order.Id, Guid.NewGuid()), CancellationToken.None);
            Assert.True(result.IsFailure);
        }
        await using var check = new ZentricDbContext(options);
        Assert.Equal(OrderStatus.PendingPayment, await check.CustomerOrders.Select(x => x.Status).SingleAsync());
        var inventory = await check.Inventories.SingleAsync();
        Assert.Equal(9, inventory.AvailableQuantity);
        Assert.Equal(1, inventory.ReservedQuantity);
        Assert.Empty(await check.PaymentReceipts.ToListAsync());
    }

    [Fact]
    public async Task Manual_cancellation_of_pending_payment_cancels_pending_pack_fulfillments_and_excludes_from_logistics_list()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:16.15-alpine").Build();
        await postgres.StartAsync();
        var options = new DbContextOptionsBuilder<ZentricDbContext>().UseNpgsql(postgres.GetConnectionString()).Options;
        var order = await SeedAsync(options);

        var fulfillment1 = new FulfillmentOrder(order.Id, Guid.NewGuid());
        var fulfillment2 = new FulfillmentOrder(order.Id, Guid.NewGuid());
        await using (var seedDb = new ZentricDbContext(options))
        {
            var fulfillmentRepo = new FulfillmentOrderRepository(seedDb);
            await fulfillmentRepo.AddAsync(fulfillment1);
            await fulfillmentRepo.AddAsync(fulfillment2);
            await seedDb.SaveChangesAsync();
        }

        await using (var db = new ZentricDbContext(options))
        {
            var handler = new CancelOrderCommandHandler(
                new CustomerOrderRepository(db),
                new InventoryRepository(db),
                new FulfillmentOrderRepository(db),
                new ProbeUnitOfWork(db),
                new PaymentTransaction(db));
            var result = await handler.Handle(new CancelOrderCommand(order.Id, order.BuyerId), CancellationToken.None);
            Assert.True(result.IsSuccess, result.Error);
        }

        await using var check = new ZentricDbContext(options);
        var persistedOrder = await check.CustomerOrders.AsNoTracking().SingleAsync(o => o.Id == order.Id);
        var persistedFulfillments = await check.FulfillmentOrders.AsNoTracking()
            .Where(f => f.CustomerOrderId == order.Id)
            .ToListAsync();
        var inventory = await check.Inventories.AsNoTracking().SingleAsync();
        var refundAudits = await check.RefundAudits.CountAsync();
        var returnRequests = await check.ReturnRequests.CountAsync();
        var logisticsList = await new GetFulfillmentsQueryHandler(new FulfillmentOrderRepository(check))
            .Handle(new GetFulfillmentsQuery(Guid.NewGuid(), UserRole.LogisticsOperator, null), CancellationToken.None);

        Assert.Equal(OrderStatus.Cancelled, persistedOrder.Status);
        Assert.Equal(2, persistedFulfillments.Count);
        Assert.All(persistedFulfillments, f =>
        {
            Assert.Equal(FulfillmentStatus.Cancelled, f.Status);
            Assert.Equal("Cancelled by buyer.", f.CancellationReason);
        });
        Assert.Equal(10, inventory.AvailableQuantity);
        Assert.Equal(0, inventory.ReservedQuantity);
        Assert.Equal(0, refundAudits);
        Assert.Equal(0, returnRequests);
        Assert.True(logisticsList.IsSuccess);
        Assert.Empty(logisticsList.Value!.Items);
    }

    private static async Task<CustomerOrder> SeedAsync(DbContextOptions<ZentricDbContext> options)
    {
        var variantId = Guid.NewGuid();
        var order = new CustomerOrder(Guid.NewGuid());
        order.AddItem(variantId, Guid.NewGuid(), 1, new Money(50, "COP"));
        order.Checkout();
        await using var db = new ZentricDbContext(options);
        await db.Database.EnsureCreatedAsync();
        await new CustomerOrderRepository(db).AddAsync(order);
        await new InventoryRepository(db).AddAsync(new Inventory(variantId, Guid.NewGuid(), 9, 1, 0));
        await db.SaveChangesAsync();
        return order;
    }

    private static async Task<int> CancelByBuyerAsync(CancelOrderCommandHandler handler, CustomerOrder order, CancellationToken token)
        => (await handler.Handle(new CancelOrderCommand(order.Id, order.BuyerId), token)).IsSuccess ? 1 : 0;

    private static async Task WaitForOrderWriterAsync(string connectionString, CancellationToken token)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync(token);
        while (true)
        {
            await using var command = new NpgsqlCommand(
                "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query LIKE '%CustomerOrders%FOR UPDATE%')", connection);
            if ((bool)(await command.ExecuteScalarAsync(token))!) return;
            await Task.Delay(50, token);
        }
    }

    private static PayOrderCommandHandler CreatePayment(ZentricDbContext db, IPaymentGatewayService gateway, bool failAfterBilling)
        => new(new PaymentTransaction(db), new RealBillingMediator(db, failAfterBilling), new CustomerOrderRepository(db),
            new ProbeUnitOfWork(db), gateway, new PaymentReceiptRepository(db), new FakeProductRepositoryForPay());

    private sealed class RealBillingMediator(ZentricDbContext db, bool failAfterBilling) : IMediator
    {
        public async Task<TResponse> Send<TResponse>(IRequest<TResponse> request, CancellationToken cancellationToken = default)
        {
            Assert.IsType<GenerateInvoicesCommand>(request);
            var handler = new GenerateInvoicesCommandHandler(new InvoiceRepository(db), new CustomerOrderRepository(db), new ProbeUnitOfWork(db));
            var result = await handler.Handle((GenerateInvoicesCommand)(object)request, cancellationToken);
            if (failAfterBilling)
            {
                Assert.True(result.IsSuccess, result.Error);
                Assert.Equal(3, await db.Invoices.CountAsync(cancellationToken));
                result = Result<bool>.Failure("review failure after invoice save");
            }
            return (TResponse)(object)result;
        }

        public Task Publish(object notification, CancellationToken cancellationToken = default) => Task.CompletedTask;
    }

    private sealed class BlockingGateway : ISimulatedPaymentGateway
    {
        public TaskCompletionSource Entered { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public TaskCompletionSource Release { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public async Task<PaymentResult> ChargeAsync(Guid orderId, Money amount, CancellationToken cancellationToken = default)
        {
            Entered.TrySetResult();
            await Release.Task.WaitAsync(cancellationToken);
            return PaymentResult.Success($"SIM-{orderId:N}");
        }
    }

    private sealed class ProbeUnitOfWork(ZentricDbContext db) : IUnitOfWork
    {
        public Task<int> SaveChangesAsync(CancellationToken cancellationToken = default) => db.SaveChangesAsync(cancellationToken);
    }

    /// <summary>
    /// Wrapper de la reserva sobre PostgreSQL real: si el codigo no adquiere el bloqueo por Id
    /// antes de reservar, pausa tras el primer UPDATE (bodega de mayor stock) hasta que la
    /// liberacion haya intentado bloquear, forzando el cruce de orden. Con el bloqueo previo
    /// por Id, la senal de salida se emite al adquirirlo y ya no se pausa ninguna reserva.
    /// </summary>
    private sealed class LockOrderProbeInventoryRepository(
        IInventoryRepository inner,
        TaskCompletionSource readyForCancel,
        TaskCompletionSource releaseCheckout,
        Guid firstReservationTarget) : IInventoryRepository
    {
        private bool _locked;
        private bool _paused;

        public bool Paused => _paused;

        public async Task LockByVariantIdsAsync(IReadOnlyCollection<Guid> variantIds, CancellationToken cancellationToken = default)
        {
            await inner.LockByVariantIdsAsync(variantIds, cancellationToken);
            _locked = true;
            readyForCancel.TrySetResult();
        }

        public async Task<bool> TryReserveStockAsync(Guid inventoryId, int quantity, CancellationToken cancellationToken = default)
        {
            var reserved = await inner.TryReserveStockAsync(inventoryId, quantity, cancellationToken);
            if (!_locked && !_paused && inventoryId == firstReservationTarget)
            {
                _paused = true;
                readyForCancel.TrySetResult();
                await releaseCheckout.Task.WaitAsync(cancellationToken);
            }
            return reserved;
        }

        public Task<IReadOnlyList<Inventory>> GetListAsync(Guid? vendorId, CancellationToken cancellationToken = default) => inner.GetListAsync(vendorId, cancellationToken);
        public Task<(IReadOnlyList<InventoryListRow> Items, int TotalItems)> GetPagedAsync(Guid? vendorId, Guid? warehouseId, string? search, int skip, int take, CancellationToken cancellationToken = default) => inner.GetPagedAsync(vendorId, warehouseId, search, skip, take, cancellationToken);
        public Task<Inventory?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default) => inner.GetByIdAsync(id, cancellationToken);
        public Task<Inventory?> GetByVariantAndWarehouseAsync(Guid variantId, Guid warehouseId, CancellationToken cancellationToken = default) => inner.GetByVariantAndWarehouseAsync(variantId, warehouseId, cancellationToken);
        public Task<IEnumerable<Inventory>> GetByVariantIdAsync(Guid variantId, CancellationToken cancellationToken = default) => inner.GetByVariantIdAsync(variantId, cancellationToken);
        public Task<int> GetTotalAvailableStockAsync(Guid variantId, CancellationToken cancellationToken = default) => inner.GetTotalAvailableStockAsync(variantId, cancellationToken);
        public Task<IReadOnlyDictionary<Guid, int>> GetTotalAvailableStockByVariantIdsAsync(IEnumerable<Guid> variantIds, CancellationToken cancellationToken = default) => inner.GetTotalAvailableStockByVariantIdsAsync(variantIds, cancellationToken);
        public Task AddAsync(Inventory inventory, CancellationToken cancellationToken = default) => inner.AddAsync(inventory, cancellationToken);
        public Task UpdateAsync(Inventory inventory, CancellationToken cancellationToken = default) => inner.UpdateAsync(inventory, cancellationToken);
        public Task<Inventory> LoadWithHistoryAsync(Guid id, CancellationToken cancellationToken = default) => inner.LoadWithHistoryAsync(id, cancellationToken);
        public Task SaveAdjustmentAsync(Inventory inventory, StockAdjustmentRecord record, CancellationToken cancellationToken = default) => inner.SaveAdjustmentAsync(inventory, record, cancellationToken);
        public Task ReleaseReservedStockAsync(Guid inventoryId, int quantity, CancellationToken cancellationToken = default) => inner.ReleaseReservedStockAsync(inventoryId, quantity, cancellationToken);
    }

    private static async Task WaitForInventoryLockWaiterAsync(string connectionString, CancellationToken token)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync(token);
        while (true)
        {
            await using var command = new NpgsqlCommand(
                "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query ILIKE '%Inventories%FOR UPDATE%' AND pid <> pg_backend_pid())", connection);
            if ((bool)(await command.ExecuteScalarAsync(token))!) return;
            await Task.Delay(50, token);
        }
    }

    private sealed class AdvancedClock : IClock
    {
        // orderToExpire ya se siembra 16 min en el pasado; adelantar el reloj otros 16 min
        // hacia que orderToCheckout tambien pareciera vencida si commiteaba antes de la consulta.
        public DateTimeOffset UtcNow => DateTimeOffset.UtcNow;
    }
}
