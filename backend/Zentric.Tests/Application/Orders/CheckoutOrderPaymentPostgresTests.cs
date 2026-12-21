using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Npgsql;
using Testcontainers.PostgreSql;
using Xunit;
using Zentric.Application.Common.Ports;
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
using Zentric.Domain.Products;
using Zentric.Domain.Products.Enums;
using Zentric.Domain.Products.Ports;
using Zentric.Domain.Products.ValueObjects;
using Zentric.Domain.Users.Ports;
using Zentric.Infrastructure.BackgroundServices;
using Zentric.Infrastructure.Persistence;
using Zentric.Infrastructure.Persistence.Repositories;

namespace Zentric.Tests.Application.Orders;

public sealed class CheckoutOrderPaymentPostgresTests
{
    [Fact]
    public async Task Renewal_racing_with_cancel_does_not_resurrect_cancelled_order()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:16.15-alpine").Build();
        await postgres.StartAsync();
        var connectionString = postgres.GetConnectionString();
        var options = new DbContextOptionsBuilder<ZentricDbContext>().UseNpgsql(connectionString).Options;
        var (order, product, variantId) = await SeedAsync(options, pendingPayment: true, expired: false);

        using var bounded = new CancellationTokenSource(TimeSpan.FromSeconds(25));
        await using var cancelDb = new ZentricDbContext(options);
        var cancelEntered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var cancelRelease = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var cancelHandler = new CancelOrderCommandHandler(
            new CustomerOrderRepository(cancelDb),
            new BlockingReturnInventoryRepository(new InventoryRepository(cancelDb), cancelEntered, cancelRelease),
            new FulfillmentOrderRepository(cancelDb),
            new ProbeUnitOfWork(cancelDb),
            new PaymentTransaction(cancelDb));

        var cancelTask = cancelHandler.Handle(new CancelOrderCommand(order.Id, order.BuyerId), bounded.Token);
        await cancelEntered.Task.WaitAsync(bounded.Token);

        await using var checkoutDb = new ZentricDbContext(options);
        var checkoutHandler = CreateCheckoutHandler(checkoutDb);
        var checkoutTask = checkoutHandler.Handle(new CheckoutOrderCommand(order.Id, order.BuyerId), bounded.Token);

        try
        {
            await WaitForOrderLockAsync(connectionString, bounded.Token);
        }
        finally
        {
            cancelRelease.TrySetResult();
        }

        var cancelResult = await cancelTask.WaitAsync(bounded.Token);
        var checkoutResult = await checkoutTask.WaitAsync(bounded.Token);

        Assert.True(cancelResult.IsSuccess, cancelResult.Error);
        Assert.True(checkoutResult.IsFailure, "Renewal must fail when cancellation won the order lock.");

        await using var check = new ZentricDbContext(options);
        var persistedOrder = await check.CustomerOrders.AsNoTracking().SingleAsync(o => o.Id == order.Id, bounded.Token);
        var persistedStock = await check.Inventories.AsNoTracking().SingleAsync(i => i.VariantId == variantId, bounded.Token);
        var persistedFulfillment = await check.FulfillmentOrders.AsNoTracking().SingleAsync(f => f.CustomerOrderId == order.Id, bounded.Token);
        Assert.Equal(OrderStatus.Cancelled, persistedOrder.Status);
        Assert.Equal(FulfillmentStatus.Cancelled, persistedFulfillment.Status);
        Assert.Equal("Cancelled by buyer.", persistedFulfillment.CancellationReason);
        Assert.Equal(10, persistedStock.AvailableQuantity);
        Assert.Equal(0, persistedStock.ReservedQuantity);
        Assert.NotNull(product);
    }

    [Fact]
    public async Task Renewal_racing_with_timeout_does_not_resurrect_cancelled_order()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:16.15-alpine").Build();
        await postgres.StartAsync();
        var connectionString = postgres.GetConnectionString();
        var options = new DbContextOptionsBuilder<ZentricDbContext>().UseNpgsql(connectionString).Options;
        var (order, _, variantId) = await SeedAsync(options, pendingPayment: true, expired: true);

        using var bounded = new CancellationTokenSource(TimeSpan.FromSeconds(25));
        var timeoutEntered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var timeoutRelease = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

        using var services = new ServiceCollection()
            .AddScoped(_ => new ZentricDbContext(options))
            .AddScoped<ICustomerOrderRepository, CustomerOrderRepository>()
            .AddScoped<IFulfillmentOrderRepository, FulfillmentOrderRepository>()
            .AddScoped<IInventoryRepository>(sp =>
                new BlockingReturnInventoryRepository(
                    new InventoryRepository(sp.GetRequiredService<ZentricDbContext>()),
                    timeoutEntered,
                    timeoutRelease))
            .AddScoped<IUnitOfWork, ProbeUnitOfWork>()
            .BuildServiceProvider();

        using var timeoutService = new CheckoutTimeoutService(services, NullLogger<CheckoutTimeoutService>.Instance, new AdvancedClock());
        var timeoutTask = timeoutService.ProcessExpiredOrdersAsync(bounded.Token);
        await timeoutEntered.Task.WaitAsync(bounded.Token);

        await using var checkoutDb = new ZentricDbContext(options);
        var checkoutHandler = CreateCheckoutHandler(checkoutDb);
        var checkoutTask = checkoutHandler.Handle(new CheckoutOrderCommand(order.Id, order.BuyerId), bounded.Token);

        try
        {
            await WaitForOrderLockAsync(connectionString, bounded.Token);
        }
        finally
        {
            timeoutRelease.TrySetResult();
        }

        var expiredCount = await timeoutTask.WaitAsync(bounded.Token);
        var checkoutResult = await checkoutTask.WaitAsync(bounded.Token);

        Assert.Equal(1, expiredCount);
        Assert.True(checkoutResult.IsFailure, "Renewal must fail when timeout cancellation won the order lock.");

        await using var check = new ZentricDbContext(options);
        var persistedOrder = await check.CustomerOrders.AsNoTracking().SingleAsync(o => o.Id == order.Id, bounded.Token);
        var persistedStock = await check.Inventories.AsNoTracking().SingleAsync(i => i.VariantId == variantId, bounded.Token);
        var persistedFulfillment = await check.FulfillmentOrders.AsNoTracking().SingleAsync(f => f.CustomerOrderId == order.Id, bounded.Token);
        Assert.Equal(OrderStatus.Cancelled, persistedOrder.Status);
        Assert.Equal((int)OrderCancellationCause.PaymentTimeout, persistedOrder.CancellationCause);
        Assert.Equal(FulfillmentStatus.Cancelled, persistedFulfillment.Status);
        Assert.Equal("Checkout reservation expired.", persistedFulfillment.CancellationReason);
        Assert.Equal(10, persistedStock.AvailableQuantity);
        Assert.Equal(0, persistedStock.ReservedQuantity);
    }

    [Fact]
    public async Task First_checkout_racing_with_cancel_does_not_reserve_stock_or_create_fulfillments()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:16.15-alpine").Build();
        await postgres.StartAsync();
        var connectionString = postgres.GetConnectionString();
        var options = new DbContextOptionsBuilder<ZentricDbContext>().UseNpgsql(connectionString).Options;
        var (order, _, variantId) = await SeedAsync(options, pendingPayment: false, expired: false);

        using var bounded = new CancellationTokenSource(TimeSpan.FromSeconds(25));
        await using var cancelDb = new ZentricDbContext(options);
        var cancelEntered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var cancelRelease = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var cancelHandler = new CancelOrderCommandHandler(
            new BlockingUpdateOrderRepository(new CustomerOrderRepository(cancelDb), cancelEntered, cancelRelease),
            new InventoryRepository(cancelDb),
            new FulfillmentOrderRepository(cancelDb),
            new ProbeUnitOfWork(cancelDb),
            new PaymentTransaction(cancelDb));

        var cancelTask = cancelHandler.Handle(new CancelOrderCommand(order.Id, order.BuyerId), bounded.Token);
        await cancelEntered.Task.WaitAsync(bounded.Token);

        await using var checkoutDb = new ZentricDbContext(options);
        var checkoutHandler = CreateCheckoutHandler(checkoutDb);
        var checkoutTask = checkoutHandler.Handle(new CheckoutOrderCommand(order.Id, order.BuyerId), bounded.Token);

        try
        {
            await WaitForOrderLockAsync(connectionString, bounded.Token);
        }
        finally
        {
            cancelRelease.TrySetResult();
        }

        var cancelResult = await cancelTask.WaitAsync(bounded.Token);
        var checkoutResult = await checkoutTask.WaitAsync(bounded.Token);

        Assert.True(cancelResult.IsSuccess, cancelResult.Error);
        Assert.True(checkoutResult.IsFailure, "First checkout must fail when cancellation won the order lock.");

        await using var check = new ZentricDbContext(options);
        var persistedOrder = await check.CustomerOrders.AsNoTracking().SingleAsync(o => o.Id == order.Id, bounded.Token);
        var persistedStock = await check.Inventories.AsNoTracking().SingleAsync(i => i.VariantId == variantId, bounded.Token);
        var fulfillments = await check.FulfillmentOrders.AsNoTracking().CountAsync(f => f.CustomerOrderId == order.Id, bounded.Token);
        Assert.Equal(OrderStatus.Cancelled, persistedOrder.Status);
        Assert.Equal(10, persistedStock.AvailableQuantity);
        Assert.Equal(0, persistedStock.ReservedQuantity);
        Assert.Equal(0, fulfillments);
    }

    private static CheckoutOrderCommandHandler CreateCheckoutHandler(ZentricDbContext db)
    {
        var productRepo = new ProductRepository(db);
        var inventoryRepo = new InventoryRepository(db);
        return new CheckoutOrderCommandHandler(
            new CustomerOrderRepository(db),
            productRepo,
            new FulfillmentOrderRepository(db),
            new InventoryReservationService(inventoryRepo, productRepo),
            new UserRepository(db),
            new ProbeUnitOfWork(db),
            new PaymentTransaction(db));
    }

    private static async Task<(CustomerOrder Order, Product Product, Guid VariantId)> SeedAsync(
        DbContextOptions<ZentricDbContext> options,
        bool pendingPayment,
        bool expired)
    {
        var vendorId = Guid.NewGuid();
        var buyerId = Guid.NewGuid();
        var product = new Product(
            "Producto Carrera Checkout",
            "Prueba real de bloqueo en PostgreSQL",
            new Money(50_000m, "COP"),
            vendorId,
            ProductType.Physical,
            new (string Sku, IEnumerable<VariantAttribute> Attributes)[]
            {
                ($"CHK-{Guid.NewGuid():N}"[..14], new[] { new VariantAttribute("Color", "Negro") })
            });
        var variantId = product.Variants.Single().Id;
        var order = new CustomerOrder(buyerId);
        order.AddItem(variantId, vendorId, 1, new Money(50_000m, "COP"));

        Inventory inventory;
        if (pendingPayment)
        {
            order.Checkout();
            inventory = new Inventory(variantId, Guid.NewGuid(), 9, 1, 0);
        }
        else
        {
            inventory = new Inventory(variantId, Guid.NewGuid(), 10, 0, 0);
        }

        await using var db = new ZentricDbContext(options);
        await db.Database.MigrateAsync();
        await new ProductRepository(db).AddAsync(product);
        await new CustomerOrderRepository(db).AddAsync(order);
        await new InventoryRepository(db).AddAsync(inventory);
        if (pendingPayment)
        {
            await new FulfillmentOrderRepository(db).AddAsync(new FulfillmentOrder(order.Id, vendorId));
        }
        await db.SaveChangesAsync();

        if (expired)
        {
            await db.CustomerOrders
                .Where(o => o.Id == order.Id)
                .ExecuteUpdateAsync(set => set.SetProperty(o => o.CheckoutStartedAt, DateTime.UtcNow.AddMinutes(-16)));
        }

        return (order, product, variantId);
    }

    private static async Task WaitForOrderLockAsync(string connectionString, CancellationToken token)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync(token);
        while (true)
        {
            await using var command = new NpgsqlCommand(
                "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query LIKE '%CustomerOrders%FOR UPDATE%')",
                connection);
            if ((bool)(await command.ExecuteScalarAsync(token))!)
            {
                return;
            }

            await Task.Delay(50, token);
        }
    }

    private sealed class BlockingReturnInventoryRepository(
        IInventoryRepository inner,
        TaskCompletionSource entered,
        TaskCompletionSource release) : IInventoryRepository
    {
        public Task<IReadOnlyList<Inventory>> GetListAsync(Guid? vendorId, CancellationToken cancellationToken = default) => inner.GetListAsync(vendorId, cancellationToken);
        public Task<(IReadOnlyList<InventoryListRow> Items, int TotalItems)> GetPagedAsync(Guid? vendorId, Guid? warehouseId, string? search, int skip, int take, CancellationToken cancellationToken = default) => inner.GetPagedAsync(vendorId, warehouseId, search, skip, take, cancellationToken);
        public Task<Inventory?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default) => inner.GetByIdAsync(id, cancellationToken);
        public Task AddAsync(Inventory inventory, CancellationToken cancellationToken = default) => inner.AddAsync(inventory, cancellationToken);
        public async Task UpdateAsync(Inventory inventory, CancellationToken cancellationToken = default)
        {
            entered.TrySetResult();
            await release.Task.WaitAsync(cancellationToken);
            await inner.UpdateAsync(inventory, cancellationToken);
        }
        public Task<Inventory?> GetByVariantAndWarehouseAsync(Guid variantId, Guid warehouseId, CancellationToken cancellationToken = default) => inner.GetByVariantAndWarehouseAsync(variantId, warehouseId, cancellationToken);
        public Task<int> GetTotalAvailableStockAsync(Guid variantId, CancellationToken cancellationToken = default) => inner.GetTotalAvailableStockAsync(variantId, cancellationToken);
        public Task<IReadOnlyDictionary<Guid, int>> GetTotalAvailableStockByVariantIdsAsync(IEnumerable<Guid> variantIds, CancellationToken cancellationToken = default) => inner.GetTotalAvailableStockByVariantIdsAsync(variantIds, cancellationToken);
        public Task<Inventory> LoadWithHistoryAsync(Guid id, CancellationToken cancellationToken = default) => inner.LoadWithHistoryAsync(id, cancellationToken);
        public Task SaveAdjustmentAsync(Inventory inventory, StockAdjustmentRecord record, CancellationToken cancellationToken = default) => inner.SaveAdjustmentAsync(inventory, record, cancellationToken);
        public Task<IEnumerable<Inventory>> GetByVariantIdAsync(Guid variantId, CancellationToken cancellationToken = default) => inner.GetByVariantIdAsync(variantId, cancellationToken);
        public Task LockByVariantIdsAsync(IReadOnlyCollection<Guid> variantIds, CancellationToken cancellationToken = default) => inner.LockByVariantIdsAsync(variantIds, cancellationToken);
        public Task<bool> TryReserveStockAsync(Guid inventoryId, int quantity, CancellationToken cancellationToken = default) => inner.TryReserveStockAsync(inventoryId, quantity, cancellationToken);
        public Task ReleaseReservedStockAsync(Guid inventoryId, int quantity, CancellationToken cancellationToken = default) => inner.ReleaseReservedStockAsync(inventoryId, quantity, cancellationToken);
    }

    private sealed class BlockingUpdateOrderRepository(
        ICustomerOrderRepository inner,
        TaskCompletionSource entered,
        TaskCompletionSource release) : ICustomerOrderRepository
    {
        public Task<CustomerOrder?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default) => inner.GetByIdAsync(id, cancellationToken);
        public Task<CustomerOrder?> GetByIdForBuyerAsync(Guid id, Guid buyerId, CancellationToken cancellationToken = default) => inner.GetByIdForBuyerAsync(id, buyerId, cancellationToken);
        public Task<CustomerOrder?> GetByIdForVendorAsync(Guid id, Guid vendorId, CancellationToken cancellationToken = default) => inner.GetByIdForVendorAsync(id, vendorId, cancellationToken);
        public Task<IReadOnlyList<CustomerOrder>> GetListAsync(Guid? buyerId, Guid? vendorId, OrderStatus? status, CancellationToken cancellationToken = default) => inner.GetListAsync(buyerId, vendorId, status, cancellationToken);
        public Task<IReadOnlyList<CustomerOrder>> GetExpiredOrdersAsync(DateTime threshold, CancellationToken cancellationToken = default) => inner.GetExpiredOrdersAsync(threshold, cancellationToken);
        public Task AddAsync(CustomerOrder order, CancellationToken cancellationToken = default) => inner.AddAsync(order, cancellationToken);
        public async Task UpdateAsync(CustomerOrder order, CancellationToken cancellationToken = default)
        {
            entered.TrySetResult();
            await release.Task.WaitAsync(cancellationToken);
            await inner.UpdateAsync(order, cancellationToken);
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
