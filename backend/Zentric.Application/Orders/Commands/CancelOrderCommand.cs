using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Zentric.Application.Common.Messaging;
using Zentric.Application.Common.Models;
using Zentric.Application.Common.Ports;
using Zentric.Domain.Inventories.Ports;
using Zentric.Domain.Inventories.Services;
using Zentric.Domain.Logistics.Enums;
using Zentric.Domain.Logistics.Ports;
using Zentric.Domain.Orders.Enums;
using Zentric.Domain.Orders.Ports;

namespace Zentric.Application.Orders.Commands
{
    /// <summary>
    /// Cancela voluntariamente una orden propia en estado Cart o PendingPayment y libera
    /// inmediatamente cualquier stock reservado para que el comprador no deba esperar los
    /// 15 minutos del temporizador.
    /// </summary>
    public record CancelOrderCommand(Guid OrderId, Guid BuyerId) : IRequest<Result>;

    public class CancelOrderCommandHandler : IRequestHandler<CancelOrderCommand, Result>
    {
        private readonly ICustomerOrderRepository _orderRepository;
        private readonly IInventoryRepository _inventoryRepository;
        private readonly IFulfillmentOrderRepository _fulfillmentOrderRepository;
        private readonly IUnitOfWork _unitOfWork;
        private readonly IPaymentTransaction _paymentTransaction;

        public CancelOrderCommandHandler(
            ICustomerOrderRepository orderRepository,
            IInventoryRepository inventoryRepository,
            IFulfillmentOrderRepository fulfillmentOrderRepository,
            IUnitOfWork unitOfWork,
            IPaymentTransaction paymentTransaction)
        {
            _orderRepository = orderRepository;
            _inventoryRepository = inventoryRepository;
            _fulfillmentOrderRepository = fulfillmentOrderRepository;
            _unitOfWork = unitOfWork;
            _paymentTransaction = paymentTransaction;
        }

        public async Task<Result> Handle(CancelOrderCommand request, CancellationToken cancellationToken)
        {
            await using var transaction = await _paymentTransaction.LockOrderAsync(
                request.OrderId, request.BuyerId, null, cancellationToken);
            var order = await _orderRepository.GetByIdForBuyerAsync(
                request.OrderId, request.BuyerId, cancellationToken);
            if (order == null)
            {
                return Result.NotFound("Order not found.");
            }

            if (order.Status != OrderStatus.Cart && order.Status != OrderStatus.PendingPayment)
            {
                return Result.Failure("Only an order in Cart or PendingPayment status can be cancelled by the buyer.");
            }

            try
            {
                if (order.Status == OrderStatus.PendingPayment)
                {
                    await InventoryReservationService.ReturnReservedForOrderAsync(
                        order, _inventoryRepository, cancellationToken);

                    var fulfillments = await _fulfillmentOrderRepository.GetByCustomerOrderIdAsync(
                        order.Id, cancellationToken);
                    foreach (var fulfillment in fulfillments)
                    {
                        if (fulfillment.Status == FulfillmentStatus.PendingPack)
                        {
                            fulfillment.CancelBeforePayment("Cancelled by buyer.");
                            await _fulfillmentOrderRepository.UpdateAsync(fulfillment, cancellationToken);
                        }
                    }
                }

                order.CancelByBuyer();
                await _orderRepository.UpdateAsync(order, cancellationToken);
                await _unitOfWork.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);

                return Result.Success();
            }
            catch (InvalidOperationException ex)
            {
                return Result.Failure(ex.Message);
            }
        }
    }
}

