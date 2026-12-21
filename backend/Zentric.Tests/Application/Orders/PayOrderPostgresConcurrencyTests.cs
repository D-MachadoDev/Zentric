using Microsoft.EntityFrameworkCore;
using Zentric.Application.Common.Messaging;
using Zentric.Application.Common.Models;
using Npgsql;
using Testcontainers.PostgreSql;
using Zentric.Application.Common.Ports;
using Zentric.Application.Orders.Commands;
using Zentric.Domain.Orders;
using Zentric.Domain.Payments;
using Zentric.Domain.Payments.Ports;
using Zentric.Domain.Products.ValueObjects;
using Zentric.Infrastructure.Persistence;
using Zentric.Infrastructure.Persistence.Repositories;

namespace Zentric.Tests.Application.Orders;

public sealed class PayOrderPostgresConcurrencyTests
{
    [Fact]
    public async Task Concurrent_payments_and_retry_charge_once()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:16.15-alpine").Build();
        await postgres.StartAsync();
        var options = new DbContextOptionsBuilder<ZentricDbContext>().UseNpgsql(postgres.GetConnectionString()).Options;
        var buyerId = Guid.NewGuid();
        var order = new CustomerOrder(buyerId);
        order.AddItem(Guid.NewGuid(), Guid.NewGuid(), 1, new Money(50, "COP"));
        order.Checkout();
        await using (var seed = new ZentricDbContext(options))
        {
            await seed.Database.EnsureCreatedAsync();
            await new CustomerOrderRepository(seed).AddAsync(order);
            await seed.SaveChangesAsync();
        }
        var gateway = new CoordinatedGateway();
        await using var first = new ZentricDbContext(options);
        await using var second = new ZentricDbContext(options);
        var firstHandler = Handler(first, gateway);
        var secondHandler = Handler(second, gateway);
        var command = new PayOrderCommand(order.Id, buyerId);
        var firstPayment = firstHandler.Handle(command, CancellationToken.None);
        await gateway.Entered.Task.WaitAsync(TimeSpan.FromSeconds(20));
        var secondPayment = secondHandler.Handle(command, CancellationToken.None);
        await WaitForBlockedPaymentAsync(postgres.GetConnectionString());
        gateway.Release.TrySetResult();
        var results = await Task.WhenAll(firstPayment, secondPayment).WaitAsync(TimeSpan.FromSeconds(30));
        Assert.Single(results, result => result.IsSuccess);
        Assert.Single(results, result => result.IsFailure);
        await using var retry = new ZentricDbContext(options);
        var retryResult = await Handler(retry, gateway).Handle(command, CancellationToken.None);
        Assert.Equal(Zentric.Application.Common.Models.ErrorKind.Conflict, retryResult.ErrorKind);
        Assert.Equal(1, gateway.Calls);
        Assert.Equal(1, await retry.PaymentReceipts.CountAsync());
    }

    [Fact]
    public async Task Concurrent_payments_with_same_key_replay_success()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:16.15-alpine").Build();
        await postgres.StartAsync();
        var options = new DbContextOptionsBuilder<ZentricDbContext>().UseNpgsql(postgres.GetConnectionString()).Options;
        var buyerId = Guid.NewGuid();
        var order = new CustomerOrder(buyerId);
        order.AddItem(Guid.NewGuid(), Guid.NewGuid(), 1, new Money(50, "COP"));
        order.Checkout();
        await using (var seed = new ZentricDbContext(options))
        {
            await seed.Database.EnsureCreatedAsync();
            await new CustomerOrderRepository(seed).AddAsync(order);
            await seed.SaveChangesAsync();
        }
        var gateway = new CoordinatedGateway();
        await using var first = new ZentricDbContext(options);
        await using var second = new ZentricDbContext(options);
        var firstHandler = Handler(first, gateway);
        var secondHandler = Handler(second, gateway);
        var command = new PayOrderCommand(order.Id, buyerId, "synthetic-concurrent-key");
        var firstPayment = firstHandler.Handle(command, CancellationToken.None);
        await gateway.Entered.Task.WaitAsync(TimeSpan.FromSeconds(20));
        var secondPayment = secondHandler.Handle(command, CancellationToken.None);
        await WaitForBlockedIdempotencyAsync(postgres.GetConnectionString());
        gateway.Release.TrySetResult();
        var results = await Task.WhenAll(firstPayment, secondPayment).WaitAsync(TimeSpan.FromSeconds(30));
        Assert.All(results, result => Assert.True(result.IsSuccess));
        await using var retry = new ZentricDbContext(options);
        var retryResult = await Handler(retry, gateway).Handle(command, CancellationToken.None);
        Assert.True(retryResult.IsSuccess);
        Assert.Equal(1, gateway.Calls);
        Assert.Equal(1, await retry.PaymentReceipts.CountAsync());
    }

    [Fact]
    public async Task Lost_response_with_same_key_replays_success()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:16.15-alpine").Build();
        await postgres.StartAsync();
        var options = new DbContextOptionsBuilder<ZentricDbContext>().UseNpgsql(postgres.GetConnectionString()).Options;
        var buyerId = Guid.NewGuid();
        var order = new CustomerOrder(buyerId);
        order.AddItem(Guid.NewGuid(), Guid.NewGuid(), 1, new Money(50, "COP"));
        order.Checkout();
        await using (var seed = new ZentricDbContext(options))
        {
            await seed.Database.EnsureCreatedAsync();
            await new CustomerOrderRepository(seed).AddAsync(order);
            await seed.SaveChangesAsync();
        }
        var gateway = new CoordinatedGateway();
        gateway.Release.TrySetResult();
        var command = new PayOrderCommand(order.Id, buyerId, "synthetic-replay-key");
        await using (var first = new ZentricDbContext(options))
            Assert.True((await Handler(first, gateway).Handle(command, CancellationToken.None)).IsSuccess);
        await using var retry = new ZentricDbContext(options);
        var replay = await Handler(retry, gateway).Handle(command, CancellationToken.None);
        Assert.True(replay.IsSuccess);
        Assert.Equal(1, gateway.Calls);
        Assert.Equal(1, await retry.PaymentReceipts.CountAsync());
    }

    [Fact]
    public async Task Internal_looking_key_without_receipt_does_not_replay_success()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:16.15-alpine").Build();
        await postgres.StartAsync();
        var options = new DbContextOptionsBuilder<ZentricDbContext>().UseNpgsql(postgres.GetConnectionString()).Options;
        var buyerId = Guid.NewGuid();
        var order = new CustomerOrder(buyerId);
        order.AddItem(Guid.NewGuid(), Guid.NewGuid(), 1, new Money(50, "COP"));
        order.Checkout();
        const string key = "synthetic-missing-receipt";
        var internalKey = "payment:v1:" + Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes($"{buyerId:N}:{key}")));
        await using (var seed = new ZentricDbContext(options))
        {
            await seed.Database.EnsureCreatedAsync();
            await new CustomerOrderRepository(seed).AddAsync(order);
            seed.IdempotencyKeys.Add(new Zentric.Infrastructure.Persistence.Models.IdempotencyKeyDbModel
            {
                Id = Guid.NewGuid(), Key = internalKey, RequestMethod = "PAYMENT-V1", RequestPath = order.Id.ToString("N"),
                ResponseStatusCode = 200, CreatedAt = DateTime.UtcNow, ExpiresAt = DateTime.UtcNow.AddHours(24)
            });
            await seed.SaveChangesAsync();
        }
        var gateway = new CoordinatedGateway();
        gateway.Release.TrySetResult();
        await using var db = new ZentricDbContext(options);
        var result = await Handler(db, gateway).Handle(new PayOrderCommand(order.Id, buyerId, key), CancellationToken.None);
        Assert.Equal(ErrorKind.Conflict, result.ErrorKind);
        Assert.Equal(0, gateway.Calls);
        Assert.Empty(await db.PaymentReceipts.ToListAsync());
    }

    [Fact]
    public Task Same_key_for_another_order_of_same_buyer_conflicts() => VerifyKeyIsolationAsync(sameBuyer: true);

    [Fact]
    public Task Same_key_for_different_buyers_is_isolated() => VerifyKeyIsolationAsync(sameBuyer: false);

    private static async Task VerifyKeyIsolationAsync(bool sameBuyer)
    {
        await using var postgres = new PostgreSqlBuilder("postgres:16.15-alpine").Build();
        await postgres.StartAsync();
        var options = new DbContextOptionsBuilder<ZentricDbContext>().UseNpgsql(postgres.GetConnectionString()).Options;
        var firstBuyer = Guid.NewGuid();
        var secondBuyer = sameBuyer ? firstBuyer : Guid.NewGuid();
        var firstOrder = new CustomerOrder(firstBuyer);
        var secondOrder = new CustomerOrder(secondBuyer);
        foreach (var order in new[] { firstOrder, secondOrder })
        {
            order.AddItem(Guid.NewGuid(), Guid.NewGuid(), 1, new Money(50, "COP"));
            order.Checkout();
        }
        await using (var seed = new ZentricDbContext(options))
        {
            await seed.Database.EnsureCreatedAsync();
            var repository = new CustomerOrderRepository(seed);
            await repository.AddAsync(firstOrder);
            await repository.AddAsync(secondOrder);
            await seed.SaveChangesAsync();
        }
        var gateway = new CoordinatedGateway();
        gateway.Release.TrySetResult();
        const string key = "synthetic-isolation-key";
        await using (var first = new ZentricDbContext(options))
            Assert.True((await Handler(first, gateway).Handle(new PayOrderCommand(firstOrder.Id, firstBuyer, key), CancellationToken.None)).IsSuccess);
        await using (var second = new ZentricDbContext(options))
        {
            var result = await Handler(second, gateway).Handle(new PayOrderCommand(secondOrder.Id, secondBuyer, key), CancellationToken.None);
            if (sameBuyer) Assert.Equal(ErrorKind.Conflict, result.ErrorKind);
            else Assert.True(result.IsSuccess);
        }
        await using var check = new ZentricDbContext(options);
        var receipts = await check.PaymentReceipts.AsNoTracking().ToListAsync();
        Assert.Equal(sameBuyer ? 1 : 2, gateway.Calls);
        Assert.Equal(sameBuyer ? 1 : 2, receipts.Count);
        Assert.Contains(receipts, receipt => receipt.OrderId == firstOrder.Id && receipt.Status == Zentric.Domain.Payments.Enums.PaymentStatus.Approved);
        if (sameBuyer) Assert.DoesNotContain(receipts, receipt => receipt.OrderId == secondOrder.Id);
        else Assert.Contains(receipts, receipt => receipt.OrderId == secondOrder.Id && receipt.Status == Zentric.Domain.Payments.Enums.PaymentStatus.Approved);
    }

    [Fact]
    public async Task Replay_after_partial_and_full_refund_does_not_charge_again()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:16.15-alpine").Build();
        await postgres.StartAsync();
        var options = new DbContextOptionsBuilder<ZentricDbContext>().UseNpgsql(postgres.GetConnectionString()).Options;
        var buyerId = Guid.NewGuid();
        var order = new CustomerOrder(buyerId);
        order.AddItem(Guid.NewGuid(), Guid.NewGuid(), 1, new Money(50, "COP"));
        order.Checkout();
        await using (var seed = new ZentricDbContext(options))
        {
            await seed.Database.EnsureCreatedAsync();
            await new CustomerOrderRepository(seed).AddAsync(order);
            await seed.SaveChangesAsync();
        }
        var gateway = new CoordinatedGateway();
        gateway.Release.TrySetResult();
        var command = new PayOrderCommand(order.Id, buyerId, "synthetic-refund-replay");
        await using (var first = new ZentricDbContext(options))
            Assert.True((await Handler(first, gateway).Handle(command, CancellationToken.None)).IsSuccess);

        foreach (var full in new[] { false, true })
        {
            await using (var refund = new ZentricDbContext(options))
            {
                var repository = new PaymentReceiptRepository(refund);
                var receipt = (await repository.GetByOrderIdAsync(order.Id))!;
                receipt.Refund(new Money(25, "COP"));
                await repository.UpdateAsync(receipt);
                await refund.SaveChangesAsync();
            }
            await using var retry = new ZentricDbContext(options);
            var result = await Handler(retry, gateway).Handle(command, CancellationToken.None);
            if (full)
            {
                Assert.Equal(ErrorKind.Conflict, result.ErrorKind);
                Assert.Equal("The idempotency key cannot be used for this payment.", result.Error);
            }
            else Assert.True(result.IsSuccess);
            Assert.Equal(1, gateway.Calls);
            var receipts = await retry.PaymentReceipts.AsNoTracking().ToListAsync();
            Assert.Single(receipts);
            Assert.Equal(full ? Zentric.Domain.Payments.Enums.PaymentStatus.Refunded : Zentric.Domain.Payments.Enums.PaymentStatus.Approved, receipts[0].Status);
            Assert.Equal(full ? 50m : 25m, receipts[0].RefundedAmount.Amount);
        }
    }

    [Fact]
    public async Task Expired_key_is_replaced_only_after_successful_payment()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:16.15-alpine").Build();
        await postgres.StartAsync();
        var options = new DbContextOptionsBuilder<ZentricDbContext>().UseNpgsql(postgres.GetConnectionString()).Options;
        var buyerId = Guid.NewGuid();
        var order = new CustomerOrder(buyerId);
        order.AddItem(Guid.NewGuid(), Guid.NewGuid(), 1, new Money(50, "COP"));
        order.Checkout();
        const string key = "synthetic-expired-key";
        var internalKey = "payment:v1:" + Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes($"{buyerId:N}:{key}")));
        var oldId = Guid.NewGuid();
        await using (var seed = new ZentricDbContext(options))
        {
            await seed.Database.EnsureCreatedAsync();
            await new CustomerOrderRepository(seed).AddAsync(order);
            seed.IdempotencyKeys.Add(new Zentric.Infrastructure.Persistence.Models.IdempotencyKeyDbModel
            {
                Id = oldId, Key = internalKey, RequestMethod = "PAYMENT-V1", RequestPath = Guid.NewGuid().ToString("N"),
                ResponseStatusCode = 200, CreatedAt = DateTime.UtcNow.AddHours(-25), ExpiresAt = DateTime.UtcNow.AddHours(-1)
            });
            await seed.SaveChangesAsync();
        }
        var gateway = new CoordinatedGateway();
        gateway.Release.TrySetResult();
        var command = new PayOrderCommand(order.Id, buyerId, key);
        await using (var first = new ZentricDbContext(options))
            Assert.True((await Handler(first, gateway).Handle(command, CancellationToken.None)).IsSuccess);
        await using var check = new ZentricDbContext(options);
        var replacement = await check.IdempotencyKeys.AsNoTracking().SingleAsync();
        Assert.NotEqual(oldId, replacement.Id);
        Assert.Equal(internalKey, replacement.Key);
        Assert.Equal(order.Id.ToString("N"), replacement.RequestPath);
        Assert.True(replacement.ExpiresAt > DateTime.UtcNow);
        Assert.True((await Handler(check, gateway).Handle(command, CancellationToken.None)).IsSuccess);
        Assert.Equal(1, gateway.Calls);
        Assert.Single(await check.PaymentReceipts.AsNoTracking().ToListAsync());
    }

    [Fact]
    public async Task Declined_payment_can_be_retried_successfully()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:16.15-alpine").Build();
        await postgres.StartAsync();
        var options = new DbContextOptionsBuilder<ZentricDbContext>().UseNpgsql(postgres.GetConnectionString()).Options;
        var buyerId = Guid.NewGuid();
        var order = new CustomerOrder(buyerId);
        order.AddItem(Guid.NewGuid(), Guid.NewGuid(), 1, new Money(50, "COP"));
        order.Checkout();
        await using (var seed = new ZentricDbContext(options))
        {
            await seed.Database.EnsureCreatedAsync();
            await new CustomerOrderRepository(seed).AddAsync(order);
            await seed.SaveChangesAsync();
        }
        var gateway = new DeclineThenApproveGateway();
        await using (var first = new ZentricDbContext(options))
            Assert.True((await Handler(first, gateway).Handle(new PayOrderCommand(order.Id, buyerId, "synthetic-retry-key"), CancellationToken.None)).IsFailure);
        await using var retry = new ZentricDbContext(options);
        Assert.True((await Handler(retry, gateway).Handle(new PayOrderCommand(order.Id, buyerId, "synthetic-retry-key"), CancellationToken.None)).IsSuccess);
        Assert.Equal(2, gateway.Calls);
        Assert.Equal(2, await retry.PaymentReceipts.CountAsync());
    }

    [Fact]
    public async Task Invoice_failure_rolls_back_payment_and_allows_retry()
    {
        await using var postgres = new PostgreSqlBuilder("postgres:16.15-alpine").Build();
        await postgres.StartAsync();
        var options = new DbContextOptionsBuilder<ZentricDbContext>().UseNpgsql(postgres.GetConnectionString()).Options;
        var buyerId = Guid.NewGuid();
        var order = new CustomerOrder(buyerId);
        order.AddItem(Guid.NewGuid(), Guid.NewGuid(), 1, new Money(50, "COP"));
        order.Checkout();
        await using (var seed = new ZentricDbContext(options))
        {
            await seed.Database.EnsureCreatedAsync();
            await new CustomerOrderRepository(seed).AddAsync(order);
            await seed.SaveChangesAsync();
        }
        var gateway = new ApprovingPaymentGateway();
        await using (var failed = new ZentricDbContext(options))
        {
            var handler = new PayOrderCommandHandler(new PaymentTransaction(failed), new FailingInvoiceMediator(),
                new CustomerOrderRepository(failed), new TestUnitOfWork(failed), gateway,
                new PaymentReceiptRepository(failed), new FakeProductRepositoryForPay());
            Assert.True((await handler.Handle(new PayOrderCommand(order.Id, buyerId), CancellationToken.None)).IsFailure);
        }
        await using (var check = new ZentricDbContext(options))
        {
            var saved = await new CustomerOrderRepository(check).GetByIdForBuyerAsync(order.Id, buyerId, CancellationToken.None);
            Assert.Equal(Zentric.Domain.Orders.Enums.OrderStatus.PendingPayment, saved!.Status);
            Assert.Empty(await check.PaymentReceipts.ToListAsync());
            Assert.Empty(await check.Invoices.ToListAsync());
            Assert.Empty(await check.DigitalDeliveries.ToListAsync());
        }
        await using var retry = new ZentricDbContext(options);
        Assert.True((await Handler(retry, gateway).Handle(new PayOrderCommand(order.Id, buyerId), CancellationToken.None)).IsSuccess);
        Assert.Single(await retry.PaymentReceipts.ToListAsync());
    }

    private sealed class FailingInvoiceMediator : IMediator
    {
        public Task<TResponse> Send<TResponse>(IRequest<TResponse> request, CancellationToken cancellationToken = default) =>
            Task.FromResult((TResponse)(object)Result<bool>.Failure("invoice failed"));
        public Task Publish(object notification, CancellationToken cancellationToken = default) => Task.CompletedTask;
    }

    private static async Task WaitForBlockedIdempotencyAsync(string connectionString)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(20));
        while (true)
        {
            await using var command = new NpgsqlCommand("SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query LIKE '%pg_advisory_xact_lock%')", connection);
            if ((bool)(await command.ExecuteScalarAsync(timeout.Token))!) return;
            await Task.Delay(50, timeout.Token);
        }
    }

    private static async Task WaitForBlockedPaymentAsync(string connectionString)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(20));
        while (true)
        {
            await using var command = new NpgsqlCommand("SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query LIKE '%CustomerOrders%FOR UPDATE%')", connection);
            if ((bool)(await command.ExecuteScalarAsync(timeout.Token))!) return;
            await Task.Delay(50, timeout.Token);
        }
    }

    private sealed class DeclineThenApproveGateway : ISimulatedPaymentGateway
    {
        public int Calls { get; private set; }
        public Task<PaymentResult> ChargeAsync(Guid orderId, Money amount, CancellationToken cancellationToken = default)
        {
            Calls++;
            return Task.FromResult(Calls == 1 ? PaymentResult.Rejected("declined") : PaymentResult.Success($"SIM-{orderId:N}"));
        }
    }

    private static PayOrderCommandHandler Handler(ZentricDbContext db, IPaymentGatewayService gateway) => new(
        new PaymentTransaction(db), new FakeMediatorForPay(), new CustomerOrderRepository(db), new TestUnitOfWork(db), gateway,
        new PaymentReceiptRepository(db), new FakeProductRepositoryForPay());

    private sealed class TestUnitOfWork(ZentricDbContext db) : IUnitOfWork
    {
        public Task<int> SaveChangesAsync(CancellationToken cancellationToken = default) => db.SaveChangesAsync(cancellationToken);
    }

    private sealed class CoordinatedGateway : ISimulatedPaymentGateway
    {
        private int _calls;
        public int Calls => _calls;
        public TaskCompletionSource Entered { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public TaskCompletionSource Release { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public async Task<PaymentResult> ChargeAsync(Guid orderId, Money amount, CancellationToken cancellationToken = default)
        {
            Interlocked.Increment(ref _calls);
            Entered.TrySetResult();
            await Release.Task.WaitAsync(cancellationToken);
            return PaymentResult.Success($"SIM-{orderId:N}");
        }
    }
}
