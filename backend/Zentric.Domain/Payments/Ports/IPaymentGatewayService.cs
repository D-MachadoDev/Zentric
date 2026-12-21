using System;
using System.Threading;
using System.Threading.Tasks;
using Zentric.Domain.Products.ValueObjects;

namespace Zentric.Domain.Payments.Ports
{
    /// <summary>
    /// Puerto de salida para procesar cobros y autorizar importes sin acoplamiento a una pasarela concreta.
    /// </summary>
    public interface IPaymentGatewayService
    {
        /// <summary>Solicita el cobro de <paramref name="amount"/> y devuelve el resultado.</summary>
        /// <param name="orderId">Pedido al que se imputa el cobro.</param>
        /// <param name="amount">Importe a cobrar.</param>
        /// <param name="cancellationToken">Token de cancelacion.</param>
        Task<PaymentResult> ChargeAsync(
            Guid orderId,
            Money amount,
            CancellationToken cancellationToken = default);
    }

    public interface ISimulatedPaymentGateway : IPaymentGatewayService { }

    /// <summary>
    /// Resultado de una solicitud de cobro. Un rechazo comercial se representa
    /// con <c>Approved = false</c>, no con una excepcion: el rechazo es un
    /// resultado previsto del negocio, no un fallo tecnico.
    /// </summary>
    public sealed record PaymentResult
    {
        public bool Approved { get; init; }
        public string? TransactionId { get; init; }

        /// <summary>Codigo o motivo de rechazo, para traza y diagnostico.</summary>
        public string? DeclineReason { get; init; }

        public static PaymentResult Success(string transactionId) =>
            new() { Approved = true, TransactionId = transactionId };

        public static PaymentResult Rejected(string reason) =>
            new() { Approved = false, DeclineReason = reason };
    }
}