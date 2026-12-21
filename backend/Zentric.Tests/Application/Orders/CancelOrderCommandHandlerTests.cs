using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using Moq;
using Xunit;
using Zentric.Application.Common.Models;
using Zentric.Application.Common.Ports;
using Zentric.Application.Orders.Commands;
using Zentric.Domain.Inventories;
using Zentric.Domain.Inventories.Ports;
using Zentric.Domain.Logistics;
using Zentric.Domain.Logistics.Enums;
using Zentric.Domain.Logistics.Ports;
using Zentric.Domain.Orders;
using Zentric.Domain.Orders.Enums;
using Zentric.Domain.Orders.Ports;
using Zentric.Domain.Products.ValueObjects;

namespace Zentric.Tests.Application.Orders
{
    public class CancelOrderCommandHandlerTests
    {
        private readonly Mock<ICustomerOrderRepository> _orderRepoMock = new();
        private readonly Mock<IInventoryRepository> _inventoryRepoMock = new();
        private readonly Mock<IFulfillmentOrderRepository> _fulfillmentRepoMock = new();
        private readonly Mock<IUnitOfWork> _uowMock = new();

        private CancelOrderCommandHandler CreateHandler()
        {
            _inventoryRepoMock.Setup(r => r.LockByVariantIdsAsync(It.IsAny<IReadOnlyCollection<Guid>>(), It.IsAny<CancellationToken>())).Returns(Task.CompletedTask);
            _fulfillmentRepoMock
                .Setup(r => r.GetByCustomerOrderIdAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Array.Empty<FulfillmentOrder>());
            var transaction = new Mock<IPaymentTransaction>();
            var scope = new Mock<IPaymentTransactionScope>();
            transaction.Setup(t => t.LockOrderAsync(It.IsAny<Guid>(), It.IsAny<Guid>(), null, It.IsAny<CancellationToken>())).ReturnsAsync(scope.Object);
            return new(_orderRepoMock.Object, _inventoryRepoMock.Object, _fulfillmentRepoMock.Object, _uowMock.Object, transaction.Object);
        }

        private static CustomerOrder CreateCartOrder(Guid buyerId, Guid variantId, int quantity)
        {
            var order = new CustomerOrder(buyerId);
            order.AddItem(variantId, Guid.NewGuid(), quantity, new Money(25_000m, "COP"));
            return order;
        }

        /// <summary>
        /// Objetivo: Verificar que cancelar un pedido inexistente o de otro comprador retorna NotFound
        /// sin consultar inventario ni guardar cambios.
        /// Entradas: GetByIdForBuyerAsync devuelve null para el OrderId/BuyerId solicitados.
        /// Aserciones: Result.IsFailure, ErrorKind.NotFound, mensaje "Order not found." y SaveChanges nunca invocado.
        /// </summary>
        [Fact(DisplayName = "1. Cancelar pedido inexistente o ajeno retorna NotFound sin tocar inventario")]
        public async Task Handle_OrderNotFoundOrForeignBuyer_ReturnsNotFound()
        {
            var orderId = Guid.NewGuid();
            var buyerId = Guid.NewGuid();
            _orderRepoMock
                .Setup(r => r.GetByIdForBuyerAsync(orderId, buyerId, It.IsAny<CancellationToken>()))
                .ReturnsAsync((CustomerOrder?)null);

            var result = await CreateHandler().Handle(new CancelOrderCommand(orderId, buyerId), CancellationToken.None);

            Assert.True(result.IsFailure);
            Assert.Equal(ErrorKind.NotFound, result.ErrorKind);
            Assert.Equal("Order not found.", result.Error);
            _inventoryRepoMock.Verify(r => r.GetByVariantIdAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()), Times.Never);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }

        /// <summary>
        /// Objetivo: Verificar que pedidos en estados posteriores al pago (Paid, Dispatched, Delivered, Cancelled)
        /// no pueden cancelarse voluntariamente por el comprador.
        /// Entradas: Pedido en estado Paid, Dispatched, Delivered y Cancelled.
        /// Aserciones: Result.IsFailure con ErrorKind.Validation y sin modificar inventario ni persistencia.
        /// </summary>
        [Theory(DisplayName = "2. Cancelar pedido en estado distinto a Cart o PendingPayment retorna Failure")]
        [InlineData(OrderStatus.Paid)]
        [InlineData(OrderStatus.Dispatched)]
        [InlineData(OrderStatus.Delivered)]
        [InlineData(OrderStatus.Cancelled)]
        public async Task Handle_OrderNotInCartOrPendingPayment_ReturnsFailure(OrderStatus status)
        {
            var buyerId = Guid.NewGuid();
            var order = CreateCartOrder(buyerId, Guid.NewGuid(), 1);
            if (status == OrderStatus.Cancelled)
            {
                order.CancelByBuyer();
            }
            else
            {
                order.Checkout();
                if (status is OrderStatus.Paid or OrderStatus.Dispatched or OrderStatus.Delivered)
                {
                    order.MarkAsPaid();
                }

                if (status is OrderStatus.Dispatched or OrderStatus.Delivered)
                {
                    order.Dispatch();
                }

                if (status == OrderStatus.Delivered)
                {
                    order.Deliver();
                }
            }

            _orderRepoMock
                .Setup(r => r.GetByIdForBuyerAsync(order.Id, buyerId, It.IsAny<CancellationToken>()))
                .ReturnsAsync(order);

            var result = await CreateHandler().Handle(new CancelOrderCommand(order.Id, buyerId), CancellationToken.None);

            Assert.True(result.IsFailure);
            Assert.Equal(ErrorKind.Validation, result.ErrorKind);
            Assert.Contains("Cart or PendingPayment", result.Error);
            _inventoryRepoMock.Verify(r => r.GetByVariantIdAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()), Times.Never);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }

        /// <summary>
        /// Objetivo: Verificar que cancelar un pedido en estado Cart lo transiciona a Cancelled
        /// sin consultar ni modificar el repositorio de inventarios.
        /// Entradas: Pedido en estado Cart con un ítem.
        /// Aserciones: Result.IsSuccess, OrderStatus.Cancelled, UpdateAsync y SaveChangesAsync invocados, inventario intacto.
        /// </summary>
        [Fact(DisplayName = "3. Cancelar pedido en estado Cart cancela sin tocar inventario")]
        public async Task Handle_CartOrder_CancelsWithoutTouchingInventory()
        {
            var buyerId = Guid.NewGuid();
            var order = CreateCartOrder(buyerId, Guid.NewGuid(), 2);

            _orderRepoMock
                .Setup(r => r.GetByIdForBuyerAsync(order.Id, buyerId, It.IsAny<CancellationToken>()))
                .ReturnsAsync(order);

            var result = await CreateHandler().Handle(new CancelOrderCommand(order.Id, buyerId), CancellationToken.None);

            Assert.True(result.IsSuccess);
            Assert.Equal(OrderStatus.Cancelled, order.Status);
            Assert.Equal(OrderCancellationCause.PaymentTimeout, order.CancellationCause);
            _inventoryRepoMock.Verify(r => r.GetByVariantIdAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()), Times.Never);
            _fulfillmentRepoMock.Verify(r => r.GetByCustomerOrderIdAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()), Times.Never);
            _fulfillmentRepoMock.Verify(r => r.UpdateAsync(It.IsAny<FulfillmentOrder>(), It.IsAny<CancellationToken>()), Times.Never);
            _orderRepoMock.Verify(r => r.UpdateAsync(order, It.IsAny<CancellationToken>()), Times.Once);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        }

        [Fact(DisplayName = "3b. Cancelar pedido en PendingPayment cancela sus despachos en PendingPack sin emitir eventos")]
        public async Task Handle_PendingPaymentOrder_CancelsPendingPackFulfillments()
        {
            var buyerId = Guid.NewGuid();
            var variantId = Guid.NewGuid();
            var order = CreateCartOrder(buyerId, variantId, 1);
            order.Checkout();

            var inv = new Inventory(variantId, Guid.NewGuid(), availableQuantity: 4, reservedQuantity: 1, damagedQuantity: 0);
            var fulfillmentPending = new FulfillmentOrder(order.Id, Guid.NewGuid());
            var fulfillmentAlreadyCancelled = new FulfillmentOrder(order.Id, Guid.NewGuid());
            fulfillmentAlreadyCancelled.CancelBeforePayment("Previous cancellation.");

            var handler = CreateHandler();
            _orderRepoMock
                .Setup(r => r.GetByIdForBuyerAsync(order.Id, buyerId, It.IsAny<CancellationToken>()))
                .ReturnsAsync(order);
            _inventoryRepoMock
                .Setup(r => r.GetByVariantIdAsync(variantId, It.IsAny<CancellationToken>()))
                .ReturnsAsync(new List<Inventory> { inv });
            _fulfillmentRepoMock
                .Setup(r => r.GetByCustomerOrderIdAsync(order.Id, It.IsAny<CancellationToken>()))
                .ReturnsAsync(new[] { fulfillmentPending, fulfillmentAlreadyCancelled });

            var result = await handler.Handle(new CancelOrderCommand(order.Id, buyerId), CancellationToken.None);

            Assert.True(result.IsSuccess);
            Assert.Equal(FulfillmentStatus.Cancelled, fulfillmentPending.Status);
            Assert.Equal("Cancelled by buyer.", fulfillmentPending.CancellationReason);
            Assert.Empty(fulfillmentPending.DomainEvents);
            Assert.Equal("Previous cancellation.", fulfillmentAlreadyCancelled.CancellationReason);
            _fulfillmentRepoMock.Verify(r => r.UpdateAsync(fulfillmentPending, It.IsAny<CancellationToken>()), Times.Once);
            _fulfillmentRepoMock.Verify(r => r.UpdateAsync(fulfillmentAlreadyCancelled, It.IsAny<CancellationToken>()), Times.Never);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        }

        /// <summary>
        /// Objetivo: Verificar que cancelar un pedido en PendingPayment devuelve el stock reservado entre múltiples
        /// bodegas priorizando mayor reserva (OrderByDescending(ReservedQuantity)) y se detiene al completar la cantidad.
        /// Entradas: Pedido en PendingPayment con cantidad 5; 3 bodegas con reservas 2, 4 y 1.
        /// Aserciones: Result.IsSuccess, bodega de 4 pasa a 0 reservado (+4 disponible), bodega de 2 devuelve 1 (+1 disponible),
        /// bodega de 1 queda sin tocar, pedido queda Cancelled.
        /// </summary>
        [Fact(DisplayName = "4. Cancelar pedido en PendingPayment restituye stock reservado en múltiples bodegas y se detiene en cero")]
        public async Task Handle_PendingPaymentOrder_ReturnsReservedStockAcrossMultipleWarehousesAndStopsAtZero()
        {
            var buyerId = Guid.NewGuid();
            var variantId = Guid.NewGuid();
            var order = CreateCartOrder(buyerId, variantId, 5);
            order.Checkout();

            var invSmall = new Inventory(variantId, Guid.NewGuid(), availableQuantity: 10, reservedQuantity: 2, damagedQuantity: 0);
            var invLarge = new Inventory(variantId, Guid.NewGuid(), availableQuantity: 5, reservedQuantity: 4, damagedQuantity: 0);
            var invUntouched = new Inventory(variantId, Guid.NewGuid(), availableQuantity: 3, reservedQuantity: 1, damagedQuantity: 0);

            _orderRepoMock
                .Setup(r => r.GetByIdForBuyerAsync(order.Id, buyerId, It.IsAny<CancellationToken>()))
                .ReturnsAsync(order);
            _inventoryRepoMock
                .Setup(r => r.GetByVariantIdAsync(variantId, It.IsAny<CancellationToken>()))
                .ReturnsAsync(new List<Inventory> { invSmall, invLarge, invUntouched });

            var result = await CreateHandler().Handle(new CancelOrderCommand(order.Id, buyerId), CancellationToken.None);

            Assert.True(result.IsSuccess);
            Assert.Equal(OrderStatus.Cancelled, order.Status);

            Assert.Equal(9, invLarge.AvailableQuantity);
            Assert.Equal(0, invLarge.ReservedQuantity);

            Assert.Equal(11, invSmall.AvailableQuantity);
            Assert.Equal(1, invSmall.ReservedQuantity);

            Assert.Equal(3, invUntouched.AvailableQuantity);
            Assert.Equal(1, invUntouched.ReservedQuantity);

            _inventoryRepoMock.Verify(r => r.UpdateAsync(invLarge, It.IsAny<CancellationToken>()), Times.Once);
            _inventoryRepoMock.Verify(r => r.UpdateAsync(invSmall, It.IsAny<CancellationToken>()), Times.Once);
            _inventoryRepoMock.Verify(r => r.UpdateAsync(invUntouched, It.IsAny<CancellationToken>()), Times.Never);
            _orderRepoMock.Verify(r => r.UpdateAsync(order, It.IsAny<CancellationToken>()), Times.Once);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        }

        /// <summary>
        /// Objetivo: Verificar que si ocurre una InvalidOperationException durante la restitución/cancelación,
        /// el handler la captura y devuelve Result.Failure sin guardar cambios.
        /// Entradas: UpdateAsync del pedido lanza InvalidOperationException.
        /// Aserciones: Result.IsFailure con ErrorKind.Validation y mensaje de la excepción.
        /// </summary>
        [Fact(DisplayName = "5. Excepción de dominio o estado durante cancelación retorna Failure controlado")]
        public async Task Handle_WhenInvalidOperationThrown_ReturnsFailure()
        {
            var buyerId = Guid.NewGuid();
            var order = CreateCartOrder(buyerId, Guid.NewGuid(), 1);
            _orderRepoMock
                .Setup(r => r.GetByIdForBuyerAsync(order.Id, buyerId, It.IsAny<CancellationToken>()))
                .ReturnsAsync(order);
            _orderRepoMock
                .Setup(r => r.UpdateAsync(order, It.IsAny<CancellationToken>()))
                .ThrowsAsync(new InvalidOperationException("Estado inválido al persistir cancelación."));

            var result = await CreateHandler().Handle(new CancelOrderCommand(order.Id, buyerId), CancellationToken.None);

            Assert.True(result.IsFailure);
            Assert.Equal(ErrorKind.Validation, result.ErrorKind);
            Assert.Equal("Estado inválido al persistir cancelación.", result.Error);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }
    }
}
