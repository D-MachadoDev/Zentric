namespace Zentric.Application.Common.Ports;

public enum PaymentReplay { None, Success, Conflict }

public interface IPaymentTransaction
{
    Task<IPaymentTransactionScope> LockOrderAsync(Guid orderId, Guid buyerId, string? key, CancellationToken cancellationToken);
}

public interface IPaymentTransactionScope : IAsyncDisposable
{
    PaymentReplay Replay { get; }
    Task SaveSuccessAsync(CancellationToken cancellationToken);
    Task CommitAsync(CancellationToken cancellationToken);
}
