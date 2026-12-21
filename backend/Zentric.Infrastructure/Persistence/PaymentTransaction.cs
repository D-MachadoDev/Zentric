using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Zentric.Application.Common.Ports;
using Zentric.Domain.Payments.Enums;
using Zentric.Infrastructure.Persistence.Models;

namespace Zentric.Infrastructure.Persistence;

public sealed class PaymentTransaction(ZentricDbContext db) : IPaymentTransaction
{
    public async Task<IPaymentTransactionScope> LockOrderAsync(Guid orderId, Guid buyerId, string? key, CancellationToken cancellationToken)
    {
        var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            string? internalKey = null;
            var replay = PaymentReplay.None;
            IdempotencyKeyDbModel? expired = null;
            if (!string.IsNullOrWhiteSpace(key))
            {
                var bytes = Encoding.UTF8.GetBytes($"{buyerId:N}:{key}");
                internalKey = "payment:v1:" + Convert.ToHexString(SHA256.HashData(bytes));
                await db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({internalKey}, 0))", cancellationToken);
                var existing = await db.IdempotencyKeys.AsNoTracking().SingleOrDefaultAsync(x => x.Key == internalKey, cancellationToken);
                if (existing != null)
                {
                    var valid = existing.RequestMethod == "PAYMENT-V1" && existing.ResponseStatusCode == 200 && Guid.TryParseExact(existing.RequestPath, "N", out _);
                    if (!valid) replay = PaymentReplay.Conflict;
                    else if (existing.ExpiresAt <= DateTime.UtcNow) expired = existing;
                    else
                    {
                        var approved = existing.RequestPath == orderId.ToString("N") &&
                            await db.CustomerOrders.AsNoTracking().AnyAsync(order => order.Id == orderId && order.BuyerId == buyerId &&
                                db.PaymentReceipts.Any(receipt => receipt.OrderId == order.Id && receipt.Status == PaymentStatus.Approved), cancellationToken);
                        replay = approved ? PaymentReplay.Success : PaymentReplay.Conflict;
                    }
                }
            }
            if (replay == PaymentReplay.None)
                await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM \"CustomerOrders\" WHERE \"Id\" = {orderId} AND \"BuyerId\" = {buyerId} FOR UPDATE", cancellationToken);
            return new Scope(db, transaction, internalKey, orderId, replay, expired);
        }
        catch
        {
            await transaction.DisposeAsync();
            throw;
        }
    }

    private sealed class Scope(ZentricDbContext db, IDbContextTransaction transaction, string? key, Guid orderId, PaymentReplay replay, IdempotencyKeyDbModel? expired) : IPaymentTransactionScope
    {
        public PaymentReplay Replay => replay;
        public async Task SaveSuccessAsync(CancellationToken cancellationToken)
        {
            if (key == null) return;
            if (expired != null)
            {
                db.IdempotencyKeys.Remove(expired);
                await db.SaveChangesAsync(cancellationToken);
            }
            var now = DateTime.UtcNow;
            db.IdempotencyKeys.Add(new IdempotencyKeyDbModel { Id = Guid.NewGuid(), Key = key, RequestMethod = "PAYMENT-V1", RequestPath = orderId.ToString("N"), ResponseStatusCode = 200, CreatedAt = now, ExpiresAt = now.AddHours(24) });
            await db.SaveChangesAsync(cancellationToken);
        }
        public Task CommitAsync(CancellationToken cancellationToken) => transaction.CommitAsync(cancellationToken);
        public ValueTask DisposeAsync() => transaction.DisposeAsync();
    }
}
