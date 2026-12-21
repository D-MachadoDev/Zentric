using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Testcontainers.PostgreSql;
using Zentric.Application.Common.Ports;
using Zentric.Domain.Inventories;
using Zentric.Domain.Inventories.Ports;
using Zentric.Domain.Logistics.Ports;
using Zentric.Domain.Orders;
using Zentric.Domain.Orders.Enums;
using Zentric.Domain.Orders.Ports;
using Zentric.Infrastructure.Persistence;
using Zentric.Infrastructure.Persistence.Repositories;

namespace Zentric.Tests.BackgroundServices;

[CollectionDefinition(CheckoutTimeoutPostgresFixture.CollectionName)]
public sealed class CheckoutTimeoutPostgresCollection : ICollectionFixture<CheckoutTimeoutPostgresFixture>
{
}

public sealed class CheckoutTimeoutPostgresFixture : IAsyncLifetime
{
    public const string CollectionName = "CheckoutTimeoutPostgres";

    private readonly PostgreSqlContainer _postgres = new PostgreSqlBuilder("postgres:16.15-alpine").Build();
    private string _truncateSql = string.Empty;

    public string ConnectionString => _postgres.GetConnectionString();

    public DbContextOptions<ZentricDbContext> Options { get; private set; } = default!;

    public async Task InitializeAsync()
    {
        await _postgres.StartAsync();
        Options = new DbContextOptionsBuilder<ZentricDbContext>()
            .UseNpgsql(ConnectionString)
            .Options;

        await using var db = CreateDbContext();
        await db.Database.MigrateAsync();

        var tables = db.Model.GetEntityTypes()
            .Select(entityType => (Schema: entityType.GetSchema() ?? "public", Table: entityType.GetTableName()))
            .Where(t => !string.IsNullOrEmpty(t.Table) && !string.Equals(t.Table, "__EFMigrationsHistory", StringComparison.OrdinalIgnoreCase))
            .Distinct()
            .OrderBy(t => t.Schema, StringComparer.Ordinal)
            .ThenBy(t => t.Table, StringComparer.Ordinal)
            .Select(t => $"\"{t.Schema}\".\"{t.Table}\"")
            .ToArray();

        _truncateSql = $"TRUNCATE TABLE {string.Join(", ", tables)} RESTART IDENTITY CASCADE;";
    }

    public async Task DisposeAsync()
    {
        await _postgres.DisposeAsync();
    }

    public ZentricDbContext CreateDbContext() => new(Options);

    public async Task ResetAsync()
    {
        await using var connection = new NpgsqlConnection(ConnectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand(_truncateSql, connection);
        await command.ExecuteNonQueryAsync();
    }

    public ServiceProvider CreateServiceProvider(Action<IServiceCollection>? configureOverrides = null)
    {
        var services = new ServiceCollection();
        services.AddScoped(_ => CreateDbContext());
        services.AddScoped<ICustomerOrderRepository, CustomerOrderRepository>();
        services.AddScoped<IInventoryRepository, InventoryRepository>();
        services.AddScoped<IFulfillmentOrderRepository, FulfillmentOrderRepository>();
        services.AddScoped<IUnitOfWork, SaveChangesUnitOfWork>();
        configureOverrides?.Invoke(services);
        return services.BuildServiceProvider();
    }

    public async Task SeedExpiredOrderAsync(
        CustomerOrder order,
        DateTimeOffset clockNow,
        params Inventory[] inventories)
    {
        var expiredAt = clockNow.AddMinutes(-16).UtcDateTime;
        await using var db = CreateDbContext();
        var orders = new CustomerOrderRepository(db);
        await orders.AddAsync(order);

        if (inventories.Length > 0)
        {
            var inventoryRepo = new InventoryRepository(db);
            foreach (var inventory in inventories)
            {
                await inventoryRepo.AddAsync(inventory);
            }
        }

        await db.SaveChangesAsync();

        await db.CustomerOrders
            .Where(o => o.Id == order.Id)
            .ExecuteUpdateAsync(set => set
                .SetProperty(o => o.Status, OrderStatus.PendingPayment)
                .SetProperty(o => o.CheckoutStartedAt, expiredAt));
    }

    public async Task<CustomerOrder?> ReloadOrderAsync(Guid orderId, Guid buyerId)
    {
        await using var db = CreateDbContext();
        return await new CustomerOrderRepository(db).GetByIdForBuyerAsync(orderId, buyerId);
    }

    public async Task<Inventory?> ReloadInventoryAsync(Guid inventoryId)
    {
        await using var db = CreateDbContext();
        return await new InventoryRepository(db).GetByIdAsync(inventoryId);
    }

    public sealed class SaveChangesUnitOfWork(ZentricDbContext db) : IUnitOfWork
    {
        public Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
            => db.SaveChangesAsync(cancellationToken);
    }

    public sealed class OrderRepoCallLog
    {
        public List<DateTime> ExpiredThresholds { get; } = new();
        public List<Guid> UpdatedOrderIds { get; } = new();
        public Func<CustomerOrder, CancellationToken, Task>? BeforeUpdateAsync { get; set; }
    }

    public sealed class InventoryRepoCallLog
    {
        public List<Guid> UpdatedInventoryIds { get; } = new();
    }

    public sealed class UnitOfWorkCallLog
    {
        private int _saveCount;

        public int SaveCount => Volatile.Read(ref _saveCount);
        public Func<int, CancellationToken, Task>? AfterSaveAsync { get; set; }

        public int IncrementSaveCount() => Interlocked.Increment(ref _saveCount);
    }

    public sealed class RecordingOrderRepository(ICustomerOrderRepository inner, OrderRepoCallLog log) : ICustomerOrderRepository
    {
        public Task<CustomerOrder?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default)
            => inner.GetByIdAsync(id, cancellationToken);

        public Task<CustomerOrder?> GetByIdForBuyerAsync(Guid id, Guid buyerId, CancellationToken cancellationToken = default)
            => inner.GetByIdForBuyerAsync(id, buyerId, cancellationToken);

        public Task<CustomerOrder?> GetByIdForVendorAsync(Guid id, Guid vendorId, CancellationToken cancellationToken = default)
            => inner.GetByIdForVendorAsync(id, vendorId, cancellationToken);

        public Task<IReadOnlyList<CustomerOrder>> GetListAsync(
            Guid? buyerId, Guid? vendorId, OrderStatus? status, CancellationToken cancellationToken = default)
            => inner.GetListAsync(buyerId, vendorId, status, cancellationToken);

        public Task<IReadOnlyList<CustomerOrder>> GetExpiredOrdersAsync(DateTime threshold, CancellationToken cancellationToken = default)
        {
            log.ExpiredThresholds.Add(threshold);
            return inner.GetExpiredOrdersAsync(threshold, cancellationToken);
        }

        public Task AddAsync(CustomerOrder order, CancellationToken cancellationToken = default)
            => inner.AddAsync(order, cancellationToken);

        public async Task UpdateAsync(CustomerOrder order, CancellationToken cancellationToken = default)
        {
            if (log.BeforeUpdateAsync != null)
            {
                await log.BeforeUpdateAsync(order, cancellationToken);
            }

            log.UpdatedOrderIds.Add(order.Id);
            await inner.UpdateAsync(order, cancellationToken);
        }
    }

    public sealed class RecordingInventoryRepository(IInventoryRepository inner, InventoryRepoCallLog log) : IInventoryRepository
    {
        public Task<IReadOnlyList<Inventory>> GetListAsync(Guid? vendorId, CancellationToken cancellationToken = default)
            => inner.GetListAsync(vendorId, cancellationToken);

        public Task<(IReadOnlyList<InventoryListRow> Items, int TotalItems)> GetPagedAsync(
            Guid? vendorId, Guid? warehouseId, string? search, int skip, int take, CancellationToken cancellationToken = default)
            => inner.GetPagedAsync(vendorId, warehouseId, search, skip, take, cancellationToken);

        public Task<Inventory?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default)
            => inner.GetByIdAsync(id, cancellationToken);

        public Task AddAsync(Inventory inventory, CancellationToken cancellationToken = default)
            => inner.AddAsync(inventory, cancellationToken);

        public Task UpdateAsync(Inventory inventory, CancellationToken cancellationToken = default)
        {
            log.UpdatedInventoryIds.Add(inventory.Id);
            return inner.UpdateAsync(inventory, cancellationToken);
        }

        public Task<Inventory?> GetByVariantAndWarehouseAsync(Guid variantId, Guid warehouseId, CancellationToken cancellationToken = default)
            => inner.GetByVariantAndWarehouseAsync(variantId, warehouseId, cancellationToken);

        public Task<int> GetTotalAvailableStockAsync(Guid variantId, CancellationToken cancellationToken = default)
            => inner.GetTotalAvailableStockAsync(variantId, cancellationToken);

        public Task<IReadOnlyDictionary<Guid, int>> GetTotalAvailableStockByVariantIdsAsync(
            IEnumerable<Guid> variantIds, CancellationToken cancellationToken = default)
            => inner.GetTotalAvailableStockByVariantIdsAsync(variantIds, cancellationToken);

        public Task<Inventory> LoadWithHistoryAsync(Guid id, CancellationToken cancellationToken = default)
            => inner.LoadWithHistoryAsync(id, cancellationToken);

        public Task SaveAdjustmentAsync(Inventory inventory, StockAdjustmentRecord record, CancellationToken cancellationToken = default)
            => inner.SaveAdjustmentAsync(inventory, record, cancellationToken);

        public Task<IEnumerable<Inventory>> GetByVariantIdAsync(Guid variantId, CancellationToken cancellationToken = default)
            => inner.GetByVariantIdAsync(variantId, cancellationToken);

        public Task LockByVariantIdsAsync(IReadOnlyCollection<Guid> variantIds, CancellationToken cancellationToken = default)
            => inner.LockByVariantIdsAsync(variantIds, cancellationToken);

        public Task<bool> TryReserveStockAsync(Guid inventoryId, int quantity, CancellationToken cancellationToken = default)
            => inner.TryReserveStockAsync(inventoryId, quantity, cancellationToken);

        public Task ReleaseReservedStockAsync(Guid inventoryId, int quantity, CancellationToken cancellationToken = default)
            => inner.ReleaseReservedStockAsync(inventoryId, quantity, cancellationToken);
    }

    public sealed class RecordingUnitOfWork(IUnitOfWork inner, UnitOfWorkCallLog log) : IUnitOfWork
    {
        public async Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
        {
            var attempt = log.IncrementSaveCount();
            var result = await inner.SaveChangesAsync(cancellationToken);
            if (log.AfterSaveAsync != null)
            {
                await log.AfterSaveAsync(attempt, cancellationToken);
            }

            return result;
        }
    }
}
