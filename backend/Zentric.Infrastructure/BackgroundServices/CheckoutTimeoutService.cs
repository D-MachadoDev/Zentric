using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Hosting;
using Microsoft.EntityFrameworkCore;
using Zentric.Domain.Orders.Enums;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Zentric.Domain.Common.Ports;
using Zentric.Domain.Orders.Ports;
using Zentric.Domain.Inventories.Events;
using Zentric.Domain.Inventories.Ports;
using Zentric.Domain.Logistics.Enums;
using Zentric.Domain.Logistics.Ports;
using Zentric.Application.Common.Ports;
using Zentric.Infrastructure.Persistence;

namespace Zentric.Infrastructure.BackgroundServices
{
    public sealed class CheckoutTimeoutService : IHostedService, IDisposable
    {
        private readonly IServiceProvider _serviceProvider;
        private readonly ILogger<CheckoutTimeoutService> _logger;
        private readonly IClock _clock;
        private readonly IDomainEventDispatcher? _domainEventDispatcher;
        private PeriodicTimer? _timer;
        private Task? _executionTask;
        private readonly CancellationTokenSource _cancellationTokenSource = new();
        private readonly object _lifecycleLock = new();
        private bool _stopRequested;
        private bool _disposed;

        [ActivatorUtilitiesConstructor]
        public CheckoutTimeoutService(IServiceProvider serviceProvider, ILogger<CheckoutTimeoutService> logger, IClock clock)
            : this(serviceProvider, logger, clock, null)
        {
        }

        internal CheckoutTimeoutService(
            IServiceProvider serviceProvider,
            ILogger<CheckoutTimeoutService> logger,
            IClock clock,
            IDomainEventDispatcher? domainEventDispatcher)
        {
            _serviceProvider = serviceProvider;
            _logger = logger;
            _clock = clock;
            _domainEventDispatcher = domainEventDispatcher;
        }

        public async Task<int> ProcessExpiredOrdersAsync(CancellationToken stoppingToken = default)
        {
            var threshold = _clock.UtcNow.AddMinutes(-15).UtcDateTime;
            using var discovery = _serviceProvider.CreateScope();
            var candidates = await discovery.ServiceProvider.GetRequiredService<ICustomerOrderRepository>()
                .GetExpiredOrdersAsync(threshold, stoppingToken);
            var processedCount = 0;

            foreach (var candidate in candidates)
            {
                try
                {
                    using var scope = _serviceProvider.CreateScope();
                    var db = scope.ServiceProvider.GetRequiredService<ZentricDbContext>();
                    var orders = scope.ServiceProvider.GetRequiredService<ICustomerOrderRepository>();
                    var inventory = scope.ServiceProvider.GetRequiredService<IInventoryRepository>();
                    var fulfillments = scope.ServiceProvider.GetRequiredService<IFulfillmentOrderRepository>();
                    var uow = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
                    await using var transaction = await db.Database.BeginTransactionAsync(stoppingToken);
                    var locked = await db.Database.SqlQuery<Guid>($"SELECT \"Id\" AS \"Value\" FROM \"CustomerOrders\" WHERE \"Id\" = {candidate.Id} FOR UPDATE SKIP LOCKED")
                        .ToListAsync(stoppingToken);
                    if (locked.Count == 0) continue;
                    var order = await orders.GetByIdForBuyerAsync(candidate.Id, candidate.BuyerId, stoppingToken);
                    if (order == null || (order.Status != OrderStatus.Cart && order.Status != OrderStatus.PendingPayment)
                        || !order.CheckoutStartedAt.HasValue || order.CheckoutStartedAt.Value >= threshold) continue;
                    var variants = order.Items.Select(item => item.VariantId).Distinct().ToArray();
                    await db.Inventories.FromSqlInterpolated($"SELECT * FROM \"Inventories\" WHERE \"VariantId\" = ANY ({variants}) AND \"DeletedAt\" IS NULL ORDER BY \"Id\" FOR UPDATE")
                        .AsNoTracking().ToListAsync(stoppingToken);
                    await Zentric.Domain.Inventories.Services.InventoryReservationService.ReturnReservedForOrderAsync(order, inventory, stoppingToken);
                    var fulfillmentOrders = await fulfillments.GetByCustomerOrderIdAsync(order.Id, stoppingToken);
                    foreach (var fulfillmentOrder in fulfillmentOrders)
                    {
                        if (fulfillmentOrder.Status == FulfillmentStatus.PendingPack)
                        {
                            fulfillmentOrder.CancelBeforePayment("Checkout reservation expired.");
                            await fulfillments.UpdateAsync(fulfillmentOrder, stoppingToken);
                        }
                    }
                    order.CancelDueToTimeout();
                    await orders.UpdateAsync(order, stoppingToken);
                    await uow.SaveChangesAsync(stoppingToken);
                    await transaction.CommitAsync(stoppingToken);
                    processedCount++;
                    try
                    {
                        var dispatcher = _domainEventDispatcher ?? scope.ServiceProvider.GetService<IDomainEventDispatcher>();
                        if (dispatcher != null)
                        {
                            dispatcher.AddEvent(new CartExpiredDomainEvent(order.Id, _clock.UtcNow));
                            await dispatcher.DispatchEventsAsync(stoppingToken);
                        }
                    }
                    catch (Exception ex)
                    {
                        _logger.LogError(ex, "Failed to dispatch expiry event for order {OrderId}.", order.Id);
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogError(ex, "Failed to expire order {OrderId}.", candidate.Id);
                }
            }

            return processedCount;
        }

        public Task StartAsync(CancellationToken cancellationToken)
        {
            _logger.LogInformation("CheckoutTimeoutService starting.");
            _timer = new PeriodicTimer(TimeSpan.FromMinutes(1));
            _executionTask = ExecuteAsync(_cancellationTokenSource.Token);
            return Task.CompletedTask;
        }

        public async Task StopAsync(CancellationToken cancellationToken)
        {
            _logger.LogInformation("CheckoutTimeoutService stopping.");
            lock (_lifecycleLock)
            {
                if (_disposed || _stopRequested)
                {
                    return;
                }

                _stopRequested = true;
                _cancellationTokenSource.Cancel();
            }

            _timer?.Dispose();
            if (_executionTask != null)
            {
                await Task.WhenAny(_executionTask, Task.Delay(TimeSpan.FromSeconds(10), cancellationToken));
            }
            _logger.LogInformation("CheckoutTimeoutService stopped.");
        }

        private async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            try
            {
                while (await _timer!.WaitForNextTickAsync(stoppingToken))
                {
                    try
                    {
                        await ProcessExpiredOrdersAsync(stoppingToken);
                    }
                    catch (Exception ex)
                    {
                        _logger.LogError(ex, "Error occurred executing CheckoutTimeoutService iteration.");
                    }
                }
            }
            catch (OperationCanceledException)
            {
                _logger.LogInformation("CheckoutTimeoutService loop cancelled.");
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "CheckoutTimeoutService loop terminated unexpectedly.");
            }
        }

        public void Dispose()
        {
            lock (_lifecycleLock)
            {
                if (_disposed)
                {
                    return;
                }

                _disposed = true;
                _cancellationTokenSource.Dispose();
                _timer?.Dispose();
            }
        }
    }
}
