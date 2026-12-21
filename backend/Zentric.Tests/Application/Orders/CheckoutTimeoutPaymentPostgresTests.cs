using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Npgsql;
using Moq;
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
using Zentric.Domain.Inventories.Events;
using Zentric.Domain.Inventories.Ports;
using Zentric.Domain.Logistics;
using Zentric.Domain.Logistics.Enums;
using Zentric.Domain.Logistics.Events;
using Zentric.Domain.Logistics.Ports;
using Zentric.Domain.Orders;
using Zentric.Domain.Orders.Enums;
using Zentric.Domain.Orders.Ports;
using Zentric.Domain.Payments.Enums;
using Zentric.Domain.Payments.Ports;
using Zentric.Domain.Products.ValueObjects;
using Zentric.Domain.Users.Enums;
using Zentric.Infrastructure.BackgroundServices;
using Zentric.Infrastructure.Persistence;
using Zentric.Infrastructure.Persistence.Repositories;

namespace Zentric.Tests.Application.Orders;

public sealed class CheckoutTimeoutPaymentPostgresTests
{
    [Fact]
    public async Task Expiry_skips_payment_in_progress()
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
            .BuildServiceProvider();
        using var expiry = new CheckoutTimeoutService(services, NullLogger<CheckoutTimeoutService>.Instance, new AdvancedClock());
        using var bounded = new CancellationTokenSource(TimeSpan.FromSeconds(25));
        await using var paymentDb = new ZentricDbContext(options);
        var gateway = new BlockingGateway();
        var pay = CreatePayment(paymentDb, gateway, failAfterBilling: false);
        var command = new PayOrderCommand(order.Id, order.BuyerId, "review-synthetic-key");

        var payment = pay.Handle(command, bounded.Token);
        await gateway.Entered.Task.WaitAsync(bounded.Token);
        var cancellation = expiry.ProcessExpiredOrdersAsync(bounded.Token);
        int cancelled;
        try { cancelled = await cancellation.WaitAsync(TimeSpan.FromSeconds(5), bounded.Token); }
        finally { gateway.Release.TrySetResult(); }

        var paid = await payment.WaitAsync(bounded.Token);
        Assert.True(paid.IsSuccess, paid.Error);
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
    public async Task Concurrent_sweeps_release_stock_only_once()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:16.15-alpine").Build();
        await postgres.StartAsync();
        var options = new DbContextOptionsBuilder<ZentricDbContext>().UseNpgsql(postgres.GetConnectionString()).Options;
        await SeedAsync(options);
        using var services = new ServiceCollection()
            .AddScoped(_ => new ZentricDbContext(options))
            .AddScoped<ICustomerOrderRepository, CustomerOrderRepository>()
            .AddScoped<IInventoryRepository, InventoryRepository>()
            .AddScoped<IFulfillmentOrderRepository, FulfillmentOrderRepository>()
            .AddScoped<IUnitOfWork, ProbeUnitOfWork>().BuildServiceProvider();
        using var service = new CheckoutTimeoutService(services, NullLogger<CheckoutTimeoutService>.Instance, new AdvancedClock());
        var results = await Task.WhenAll(service.ProcessExpiredOrdersAsync(), service.ProcessExpiredOrdersAsync());
        Assert.Equal(1, results.Sum());
        await using var check = new ZentricDbContext(options);
        Assert.Equal(OrderStatus.Cancelled, await check.CustomerOrders.Select(x => x.Status).SingleAsync());
        var stock = await check.Inventories.SingleAsync();
        Assert.Equal(10, stock.AvailableQuantity);
        Assert.Equal(0, stock.ReservedQuantity);
    }

    [Fact]
    public async Task Expired_order_retains_timeout_cause_after_reload()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:16.15-alpine").Build();
        await postgres.StartAsync();
        var options = new DbContextOptionsBuilder<ZentricDbContext>().UseNpgsql(postgres.GetConnectionString()).Options;
        var order = await SeedAsync(options);
        using var services = new ServiceCollection().AddScoped(_ => new ZentricDbContext(options))
            .AddScoped<ICustomerOrderRepository, CustomerOrderRepository>().AddScoped<IInventoryRepository, InventoryRepository>()
            .AddScoped<IFulfillmentOrderRepository, FulfillmentOrderRepository>()
            .AddScoped<IUnitOfWork, ProbeUnitOfWork>().BuildServiceProvider();
        using var service = new CheckoutTimeoutService(services, NullLogger<CheckoutTimeoutService>.Instance, new AdvancedClock());
        Assert.Equal(1, await service.ProcessExpiredOrdersAsync());
        await using var check = new ZentricDbContext(options);
        var reloaded = await new CustomerOrderRepository(check).GetByIdForBuyerAsync(order.Id, order.BuyerId);
        Assert.NotNull(reloaded);
        Assert.Equal(OrderCancellationCause.PaymentTimeout, reloaded.CancellationCause);
    }

    [Fact]
    public async Task Failed_notification_does_not_undo_commit_or_count()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:16.15-alpine").Build();
        await postgres.StartAsync();
        var options = new DbContextOptionsBuilder<ZentricDbContext>().UseNpgsql(postgres.GetConnectionString()).Options;
        await SeedAsync(options);
        var dispatcher = new Mock<IDomainEventDispatcher>();
        dispatcher.Setup(x => x.DispatchEventsAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new InvalidOperationException("synthetic notification failure"));
        using var services = new ServiceCollection().AddScoped(_ => new ZentricDbContext(options))
            .AddScoped<ICustomerOrderRepository, CustomerOrderRepository>().AddScoped<IInventoryRepository, InventoryRepository>()
            .AddScoped<IFulfillmentOrderRepository, FulfillmentOrderRepository>()
            .AddScoped<IUnitOfWork, ProbeUnitOfWork>().AddScoped(_ => dispatcher.Object).BuildServiceProvider();
        using var service = new CheckoutTimeoutService(services, NullLogger<CheckoutTimeoutService>.Instance, new AdvancedClock());
        Assert.Equal(1, await service.ProcessExpiredOrdersAsync());
        await using var check = new ZentricDbContext(options);
        Assert.Equal(OrderStatus.Cancelled, await check.CustomerOrders.Select(x => x.Status).SingleAsync());
        var stock = await check.Inventories.SingleAsync();
        Assert.Equal(10, stock.AvailableQuantity);
        Assert.Equal(0, stock.ReservedQuantity);
        dispatcher.Verify(x => x.DispatchEventsAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Renewed_checkout_is_not_cancelled_after_discovery()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:16.15-alpine").Build();
        await postgres.StartAsync();
        var options = new DbContextOptionsBuilder<ZentricDbContext>().UseNpgsql(postgres.GetConnectionString()).Options;
        var order = await SeedAsync(options);
        var calls = 0;
        using var services = new ServiceCollection().AddScoped(_ => new ZentricDbContext(options))
            .AddScoped<ICustomerOrderRepository>(sp =>
            {
                var real = new CustomerOrderRepository(sp.GetRequiredService<ZentricDbContext>());
                if (Interlocked.Increment(ref calls) != 1) return real;
                var discovery = new Mock<ICustomerOrderRepository>();
                discovery.Setup(x => x.GetExpiredOrdersAsync(It.IsAny<DateTime>(), It.IsAny<CancellationToken>()))
                    .Returns(async (DateTime threshold, CancellationToken token) =>
                    {
                        var found = await real.GetExpiredOrdersAsync(threshold, token);
                        await using var updater = new ZentricDbContext(options);
                        await updater.CustomerOrders.Where(x => x.Id == order.Id).ExecuteUpdateAsync(
                            set => set.SetProperty(x => x.CheckoutStartedAt, DateTime.UtcNow.AddMinutes(16)), token);
                        return found;
                    });
                return discovery.Object;
            }).AddScoped<IInventoryRepository, InventoryRepository>().AddScoped<IFulfillmentOrderRepository, FulfillmentOrderRepository>().AddScoped<IUnitOfWork, ProbeUnitOfWork>().BuildServiceProvider();
        using var service = new CheckoutTimeoutService(services, NullLogger<CheckoutTimeoutService>.Instance, new AdvancedClock());
        Assert.Equal(0, await service.ProcessExpiredOrdersAsync());
        await using var check = new ZentricDbContext(options);
        Assert.Equal(OrderStatus.PendingPayment, await check.CustomerOrders.Select(x => x.Status).SingleAsync());
        var stock = await check.Inventories.SingleAsync();
        Assert.Equal(9, stock.AvailableQuantity);
        Assert.Equal(1, stock.ReservedQuantity);
    }

    [Fact]
    public async Task Failure_after_save_rolls_back_first_order_and_does_not_contaminate_second()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:16.15-alpine").Build();
        await postgres.StartAsync();
        var options = new DbContextOptionsBuilder<ZentricDbContext>().UseNpgsql(postgres.GetConnectionString()).Options;
        var first = await SeedAsync(options);
        var second = new CustomerOrder(Guid.NewGuid());
        var variant = Guid.NewGuid();
        second.AddItem(variant, Guid.NewGuid(), 1, new Money(50, "COP"));
        second.Checkout();
        await using (var db = new ZentricDbContext(options))
        {
            await new CustomerOrderRepository(db).AddAsync(second);
            await new InventoryRepository(db).AddAsync(new Inventory(variant, Guid.NewGuid(), 9, 1, 0));
            await db.SaveChangesAsync();
        }
        var saves = new SaveCounter();
        using var services = new ServiceCollection().AddScoped(_ => new ZentricDbContext(options))
            .AddScoped<ICustomerOrderRepository, CustomerOrderRepository>().AddScoped<IInventoryRepository, InventoryRepository>()
            .AddScoped<IFulfillmentOrderRepository, FulfillmentOrderRepository>()
            .AddScoped<IUnitOfWork>(sp => new FailFirstUnitOfWork(sp.GetRequiredService<ZentricDbContext>(), saves)).BuildServiceProvider();
        using var service = new CheckoutTimeoutService(services, NullLogger<CheckoutTimeoutService>.Instance, new AdvancedClock());
        Assert.Equal(1, await service.ProcessExpiredOrdersAsync());
        await using var check = new ZentricDbContext(options);
        var statuses = await check.CustomerOrders.Select(x => x.Status).ToListAsync();
        Assert.Single(statuses, x => x == OrderStatus.PendingPayment);
        Assert.Single(statuses, x => x == OrderStatus.Cancelled);
        var stock = await check.Inventories.ToListAsync();
        Assert.Single(stock, x => x.AvailableQuantity == 9 && x.ReservedQuantity == 1);
        Assert.Single(stock, x => x.AvailableQuantity == 10 && x.ReservedQuantity == 0);
        Assert.Equal(2, saves.Count);
        Assert.NotEqual(first.Id, second.Id);
    }

    [Fact]
    public async Task Expired_order_cancels_pending_pack_fulfillments_with_reason_and_no_refund_or_event()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:16.15-alpine").Build();
        await postgres.StartAsync();
        var options = new DbContextOptionsBuilder<ZentricDbContext>().UseNpgsql(postgres.GetConnectionString()).Options;
        var order = await SeedAsync(options);
        var fulfillment = new FulfillmentOrder(order.Id, Guid.NewGuid());
        await using (var db = new ZentricDbContext(options))
        {
            await new FulfillmentOrderRepository(db).AddAsync(fulfillment);
            await db.SaveChangesAsync();
        }

        var mediator = new RecordingMediator();
        using var services = new ServiceCollection()
            .AddScoped(_ => new ZentricDbContext(options))
            .AddScoped<ICustomerOrderRepository, CustomerOrderRepository>()
            .AddScoped<IInventoryRepository, InventoryRepository>()
            .AddScoped<IFulfillmentOrderRepository, FulfillmentOrderRepository>()
            .AddScoped<IMediator>(_ => mediator)
            .AddScoped<IDomainEventDispatcher, DomainEventDispatcher>()
            .AddScoped<IUnitOfWork, UnitOfWork>()
            .BuildServiceProvider();
        using var service = new CheckoutTimeoutService(services, NullLogger<CheckoutTimeoutService>.Instance, new AdvancedClock());

        Assert.Equal(1, await service.ProcessExpiredOrdersAsync());

        await using var check = new ZentricDbContext(options);
        var persistedOrder = await check.CustomerOrders.AsNoTracking().SingleAsync(o => o.Id == order.Id);
        var persistedFulfillment = await check.FulfillmentOrders.AsNoTracking().SingleAsync(f => f.Id == fulfillment.Id);
        var stock = await check.Inventories.AsNoTracking().SingleAsync();
        var refundAudits = await check.RefundAudits.CountAsync();
        var returnRequests = await check.ReturnRequests.CountAsync();
        var logisticsList = await new GetFulfillmentsQueryHandler(new FulfillmentOrderRepository(check))
            .Handle(new GetFulfillmentsQuery(Guid.NewGuid(), UserRole.LogisticsOperator, null), CancellationToken.None);

        Assert.Equal(OrderStatus.Cancelled, persistedOrder.Status);
        Assert.Equal(FulfillmentStatus.Cancelled, persistedFulfillment.Status);
        Assert.Equal("Checkout reservation expired.", persistedFulfillment.CancellationReason);
        Assert.Equal(10, stock.AvailableQuantity);
        Assert.Equal(0, stock.ReservedQuantity);
        Assert.Equal(0, refundAudits);
        Assert.Equal(0, returnRequests);
        Assert.Empty(mediator.PublishedNotifications.OfType<DomainEventNotification<PartialFulfillmentCancelledDomainEvent>>());
        Assert.Single(mediator.PublishedNotifications.OfType<DomainEventNotification<CartExpiredDomainEvent>>());
        Assert.True(logisticsList.IsSuccess);
        Assert.Empty(logisticsList.Value!.Items);
    }

    [Fact]
    public async Task Timeout_racing_with_winning_payment_leaves_fulfillment_in_pending_pack()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:16.15-alpine").Build();
        await postgres.StartAsync();
        var options = new DbContextOptionsBuilder<ZentricDbContext>().UseNpgsql(postgres.GetConnectionString()).Options;
        var order = await SeedAsync(options);
        var fulfillment = new FulfillmentOrder(order.Id, Guid.NewGuid());
        await using (var db = new ZentricDbContext(options))
        {
            await new FulfillmentOrderRepository(db).AddAsync(fulfillment);
            await db.SaveChangesAsync();
        }

        var mediator = new RecordingMediator();
        using var services = new ServiceCollection()
            .AddScoped(_ => new ZentricDbContext(options))
            .AddScoped<ICustomerOrderRepository, CustomerOrderRepository>()
            .AddScoped<IInventoryRepository, InventoryRepository>()
            .AddScoped<IFulfillmentOrderRepository, FulfillmentOrderRepository>()
            .AddScoped<IMediator>(_ => mediator)
            .AddScoped<IDomainEventDispatcher, DomainEventDispatcher>()
            .AddScoped<IUnitOfWork, UnitOfWork>()
            .BuildServiceProvider();
        using var expiry = new CheckoutTimeoutService(services, NullLogger<CheckoutTimeoutService>.Instance, new AdvancedClock());
        using var bounded = new CancellationTokenSource(TimeSpan.FromSeconds(25));
        await using var paymentDb = new ZentricDbContext(options);
        var gateway = new BlockingGateway();
        var pay = CreatePayment(paymentDb, gateway, failAfterBilling: false);
        var command = new PayOrderCommand(order.Id, order.BuyerId, "timeout-race-fulfillment-key");

        var payment = pay.Handle(command, bounded.Token);
        await gateway.Entered.Task.WaitAsync(bounded.Token);
        var expiryTask = expiry.ProcessExpiredOrdersAsync(bounded.Token);
        int cancelled;
        try { cancelled = await expiryTask.WaitAsync(TimeSpan.FromSeconds(5), bounded.Token); }
        finally { gateway.Release.TrySetResult(); }

        var paid = await payment.WaitAsync(bounded.Token);
        Assert.True(paid.IsSuccess, paid.Error);
        Assert.Equal(0, cancelled);

        await using var check = new ZentricDbContext(options);
        var persistedOrder = await check.CustomerOrders.AsNoTracking().SingleAsync(o => o.Id == order.Id, bounded.Token);
        var persistedFulfillment = await check.FulfillmentOrders.AsNoTracking().SingleAsync(f => f.Id == fulfillment.Id, bounded.Token);
        var refundAudits = await check.RefundAudits.CountAsync(bounded.Token);

        Assert.Equal(OrderStatus.Paid, persistedOrder.Status);
        Assert.Equal(FulfillmentStatus.PendingPack, persistedFulfillment.Status);
        Assert.Null(persistedFulfillment.CancellationReason);
        Assert.Equal(0, refundAudits);
        Assert.Empty(mediator.PublishedNotifications.OfType<DomainEventNotification<PartialFulfillmentCancelledDomainEvent>>());
    }

    [Fact]
    public async Task Failure_after_save_rolls_back_order_stock_and_fulfillment_atomically()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:16.15-alpine").Build();
        await postgres.StartAsync();
        var options = new DbContextOptionsBuilder<ZentricDbContext>().UseNpgsql(postgres.GetConnectionString()).Options;
        var order = await SeedAsync(options);
        var fulfillment = new FulfillmentOrder(order.Id, Guid.NewGuid());
        await using (var db = new ZentricDbContext(options))
        {
            await new FulfillmentOrderRepository(db).AddAsync(fulfillment);
            await db.SaveChangesAsync();
        }

        var saves = new SaveCounter();
        using var services = new ServiceCollection()
            .AddScoped(_ => new ZentricDbContext(options))
            .AddScoped<ICustomerOrderRepository, CustomerOrderRepository>()
            .AddScoped<IInventoryRepository, InventoryRepository>()
            .AddScoped<IFulfillmentOrderRepository, FulfillmentOrderRepository>()
            .AddScoped<IUnitOfWork>(sp => new FailFirstUnitOfWork(sp.GetRequiredService<ZentricDbContext>(), saves))
            .BuildServiceProvider();
        using var service = new CheckoutTimeoutService(services, NullLogger<CheckoutTimeoutService>.Instance, new AdvancedClock());

        Assert.Equal(0, await service.ProcessExpiredOrdersAsync());
        Assert.Equal(1, saves.Count);

        await using var check = new ZentricDbContext(options);
        var persistedOrder = await check.CustomerOrders.AsNoTracking().SingleAsync(o => o.Id == order.Id);
        var persistedFulfillment = await check.FulfillmentOrders.AsNoTracking().SingleAsync(f => f.Id == fulfillment.Id);
        var stock = await check.Inventories.AsNoTracking().SingleAsync();

        Assert.Equal(OrderStatus.PendingPayment, persistedOrder.Status);
        Assert.Equal(FulfillmentStatus.PendingPack, persistedFulfillment.Status);
        Assert.Null(persistedFulfillment.CancellationReason);
        Assert.Equal(9, stock.AvailableQuantity);
        Assert.Equal(1, stock.ReservedQuantity);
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

    private sealed class SaveCounter { public int Count; }
    private sealed class FailFirstUnitOfWork(ZentricDbContext db, SaveCounter counter) : IUnitOfWork
    {
        public async Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
        {
            var count = await db.SaveChangesAsync(cancellationToken);
            if (Interlocked.Increment(ref counter.Count) == 1) throw new InvalidOperationException("synthetic failure after save");
            return count;
        }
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
                "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query LIKE '%UPDATE \"CustomerOrders\"%')", connection);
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

    private sealed class AdvancedClock : IClock
    {
        public DateTimeOffset UtcNow => DateTimeOffset.UtcNow.AddMinutes(16);
    }
}
