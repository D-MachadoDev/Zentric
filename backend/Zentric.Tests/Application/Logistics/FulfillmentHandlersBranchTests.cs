using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using Moq;
using Xunit;
using Zentric.Application.Common.Models;
using Zentric.Application.Common.Ports;
using Zentric.Application.Logistics.Commands;
using Zentric.Domain.Logistics;
using Zentric.Domain.Logistics.Enums;
using Zentric.Domain.Logistics.Ports;
using Zentric.Domain.Orders;
using Zentric.Domain.Orders.Enums;
using Zentric.Domain.Orders.Ports;
using Zentric.Domain.Orders.Services;
using Zentric.Domain.Products.ValueObjects;
using Zentric.Domain.Users.Enums;

namespace Zentric.Tests.Application.Logistics
{
    public class FulfillmentHandlersBranchTests
    {
        private readonly Mock<IFulfillmentOrderRepository> _fulfillmentRepoMock = new();
        private readonly Mock<ICustomerOrderRepository> _orderRepoMock = new();
        private readonly Mock<IUnitOfWork> _uowMock = new();

        private PackFulfillmentCommandHandler CreatePackHandler()
            => new(_fulfillmentRepoMock.Object, _orderRepoMock.Object, _uowMock.Object);

        private DeliverFulfillmentCommandHandler CreateDeliverHandler()
            => new(_fulfillmentRepoMock.Object, _orderRepoMock.Object, new OrderFulfillmentProgressSynchronizer(), _uowMock.Object);

        private static CustomerOrder CreateOrderInStatus(OrderStatus status)
        {
            var order = new CustomerOrder(Guid.NewGuid());
            order.AddItem(Guid.NewGuid(), Guid.NewGuid(), 1, new Money(30_000m, "COP"));
            if (status == OrderStatus.Cancelled)
            {
                order.CancelByBuyer();
                return order;
            }

            if (status != OrderStatus.Cart)
            {
                order.Checkout();
            }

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

            return order;
        }

        /// <summary>
        /// Objetivo: Verificar que PackFulfillmentCommandHandler retorna NotFound cuando el despacho no existe.
        /// Entradas: GetByIdAsync retorna null.
        /// Aserciones: Result.IsFailure, ErrorKind.NotFound y sin invocar SaveChangesAsync.
        /// </summary>
        [Fact(DisplayName = "1. Empacar despacho inexistente retorna NotFound")]
        public async Task Pack_WhenFulfillmentMissing_ReturnsNotFound()
        {
            var id = Guid.NewGuid();
            _fulfillmentRepoMock.Setup(r => r.GetByIdAsync(id, It.IsAny<CancellationToken>()))
                .ReturnsAsync((FulfillmentOrder?)null);

            var result = await CreatePackHandler().Handle(
                new PackFulfillmentCommand(id, Guid.NewGuid(), UserRole.LogisticsOperator),
                CancellationToken.None);

            Assert.True(result.IsFailure);
            Assert.Equal(ErrorKind.NotFound, result.ErrorKind);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }

        /// <summary>
        /// Objetivo: Verificar que PackFulfillmentCommandHandler retorna NotFound si el pedido maestro no existe.
        /// Entradas: Despacho existente cuyo pedido asociado retorna null.
        /// Aserciones: Result.IsFailure con ErrorKind.NotFound y despacho permanece en PendingPack.
        /// </summary>
        [Fact(DisplayName = "2a. Empacar despacho con pedido inexistente retorna NotFound")]
        public async Task Pack_WhenOrderMissing_ReturnsNotFound()
        {
            var fulfillment = new FulfillmentOrder(Guid.NewGuid(), Guid.NewGuid());

            _fulfillmentRepoMock.Setup(r => r.GetByIdAsync(fulfillment.Id, It.IsAny<CancellationToken>()))
                .ReturnsAsync(fulfillment);
            _orderRepoMock.Setup(r => r.GetByIdAsync(fulfillment.CustomerOrderId, It.IsAny<CancellationToken>()))
                .ReturnsAsync((CustomerOrder?)null);

            var result = await CreatePackHandler().Handle(
                new PackFulfillmentCommand(fulfillment.Id, Guid.NewGuid(), UserRole.LogisticsOperator),
                CancellationToken.None);

            Assert.True(result.IsFailure);
            Assert.Equal(ErrorKind.NotFound, result.ErrorKind);
            Assert.Equal(FulfillmentStatus.PendingPack, fulfillment.Status);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }

        /// <summary>
        /// Objetivo: Verificar que PackFulfillmentCommandHandler retorna NotFound si el pedido maestro
        /// no ha sido pagado (Cart, PendingPayment, Cancelled).
        /// Entradas: Despacho existente ligado a pedido Cart, PendingPayment o Cancelled.
        /// Aserciones: Result.IsFailure con ErrorKind.NotFound y despacho permanece en PendingPack.
        /// </summary>
        [Theory(DisplayName = "2b. Empacar despacho con pedido sin pagar retorna NotFound")]
        [InlineData(OrderStatus.Cart)]
        [InlineData(OrderStatus.PendingPayment)]
        [InlineData(OrderStatus.Cancelled)]
        public async Task Pack_WhenOrderUnpaid_ReturnsNotFound(OrderStatus orderStatus)
        {
            var order = CreateOrderInStatus(orderStatus);
            var fulfillment = new FulfillmentOrder(order.Id, Guid.NewGuid());

            _fulfillmentRepoMock.Setup(r => r.GetByIdAsync(fulfillment.Id, It.IsAny<CancellationToken>()))
                .ReturnsAsync(fulfillment);
            _orderRepoMock.Setup(r => r.GetByIdAsync(fulfillment.CustomerOrderId, It.IsAny<CancellationToken>()))
                .ReturnsAsync(order);

            var result = await CreatePackHandler().Handle(
                new PackFulfillmentCommand(fulfillment.Id, Guid.NewGuid(), UserRole.LogisticsOperator),
                CancellationToken.None);

            Assert.True(result.IsFailure);
            Assert.Equal(ErrorKind.NotFound, result.ErrorKind);
            Assert.Equal(FulfillmentStatus.PendingPack, fulfillment.Status);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }

        /// <summary>
        /// Objetivo: Verificar que un vendedor ajeno no puede empacar el despacho de otro vendedor (anti-enumeración).
        /// Entradas: CallerRole=Seller con CallerId distinto al VendorId del despacho y pedido Paid.
        /// Aserciones: Result.IsFailure con ErrorKind.NotFound y despacho sin cambios.
        /// </summary>
        [Fact(DisplayName = "3. Vendedor ajeno no puede empacar despacho de otro vendedor y recibe NotFound")]
        public async Task Pack_ForeignSeller_ReturnsNotFound()
        {
            var order = CreateOrderInStatus(OrderStatus.Paid);
            var fulfillment = new FulfillmentOrder(order.Id, Guid.NewGuid());

            _fulfillmentRepoMock.Setup(r => r.GetByIdAsync(fulfillment.Id, It.IsAny<CancellationToken>()))
                .ReturnsAsync(fulfillment);
            _orderRepoMock.Setup(r => r.GetByIdAsync(order.Id, It.IsAny<CancellationToken>()))
                .ReturnsAsync(order);

            var result = await CreatePackHandler().Handle(
                new PackFulfillmentCommand(fulfillment.Id, Guid.NewGuid(), UserRole.Seller),
                CancellationToken.None);

            Assert.True(result.IsFailure);
            Assert.Equal(ErrorKind.NotFound, result.ErrorKind);
            Assert.Equal(FulfillmentStatus.PendingPack, fulfillment.Status);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }

        /// <summary>
        /// Objetivo: Verificar que el vendedor dueño o un operador/administrador pueden empacar un despacho
        /// cuando el pedido está en Paid, Dispatched o Delivered.
        /// Entradas: Despacho en PendingPack y pedido en Paid/Dispatched/Delivered para Seller dueño y LogisticsOperator.
        /// Aserciones: Result.IsSuccess, estado Packed y UpdateAsync/SaveChangesAsync invocados.
        /// </summary>
        [Theory(DisplayName = "4. Empacar despacho válido por Seller dueño u Operador transiciona a Packed")]
        [InlineData(UserRole.Seller, OrderStatus.Paid)]
        [InlineData(UserRole.LogisticsOperator, OrderStatus.Dispatched)]
        [InlineData(UserRole.Administrator, OrderStatus.Delivered)]
        public async Task Pack_AuthorizedCallerAndPaidOrder_TransitionsToPacked(UserRole role, OrderStatus orderStatus)
        {
            var vendorId = Guid.NewGuid();
            var order = CreateOrderInStatus(orderStatus);
            var fulfillment = new FulfillmentOrder(order.Id, vendorId);
            var callerId = role == UserRole.Seller ? vendorId : Guid.NewGuid();

            _fulfillmentRepoMock.Setup(r => r.GetByIdAsync(fulfillment.Id, It.IsAny<CancellationToken>()))
                .ReturnsAsync(fulfillment);
            _orderRepoMock.Setup(r => r.GetByIdAsync(order.Id, It.IsAny<CancellationToken>()))
                .ReturnsAsync(order);

            var result = await CreatePackHandler().Handle(
                new PackFulfillmentCommand(fulfillment.Id, callerId, role),
                CancellationToken.None);

            Assert.True(result.IsSuccess);
            Assert.Equal(FulfillmentStatus.Packed, fulfillment.Status);
            _fulfillmentRepoMock.Verify(r => r.UpdateAsync(fulfillment, It.IsAny<CancellationToken>()), Times.Once);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        }

        /// <summary>
        /// Objetivo: Verificar que intentar empacar un despacho ya Packed, Dispatched o Cancelled captura
        /// InvalidOperationException y retorna Result.Failure.
        /// Entradas: Despacho ya empacado o cancelado y pedido en Paid.
        /// Aserciones: Result.IsFailure con ErrorKind.Validation y sin guardar cambios.
        /// </summary>
        [Theory(DisplayName = "5. Empacar despacho ya empacado o cancelado retorna Failure por InvalidOperationException")]
        [InlineData(FulfillmentStatus.Packed)]
        [InlineData(FulfillmentStatus.Cancelled)]
        public async Task Pack_InvalidFulfillmentState_ReturnsFailure(FulfillmentStatus initialStatus)
        {
            var order = CreateOrderInStatus(OrderStatus.Paid);
            var fulfillment = new FulfillmentOrder(order.Id, Guid.NewGuid());
            if (initialStatus == FulfillmentStatus.Packed)
            {
                fulfillment.Pack();
            }
            else
            {
                fulfillment.CancelDueToNoStock();
            }

            _fulfillmentRepoMock.Setup(r => r.GetByIdAsync(fulfillment.Id, It.IsAny<CancellationToken>()))
                .ReturnsAsync(fulfillment);
            _orderRepoMock.Setup(r => r.GetByIdAsync(order.Id, It.IsAny<CancellationToken>()))
                .ReturnsAsync(order);

            var result = await CreatePackHandler().Handle(
                new PackFulfillmentCommand(fulfillment.Id, Guid.NewGuid(), UserRole.LogisticsOperator),
                CancellationToken.None);

            Assert.True(result.IsFailure);
            Assert.Equal(ErrorKind.Validation, result.ErrorKind);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }

        /// <summary>
        /// Objetivo: Verificar la guarda fail-closed de DeliverFulfillmentCommandHandler: cualquier rol distinto
        /// a LogisticsOperator es rechazado sin consultar repositorios.
        /// Entradas: CallerRole = Seller, Administrator, Buyer, Supervisor.
        /// Aserciones: Result.IsFailure, ErrorKind.Validation y GetByIdAsync nunca invocado.
        /// </summary>
        [Theory(DisplayName = "6. Confirmar entrega con rol distinto a LogisticsOperator falla fail-closed")]
        [InlineData(UserRole.Seller)]
        [InlineData(UserRole.Administrator)]
        [InlineData(UserRole.Buyer)]
        [InlineData(UserRole.Supervisor)]
        public async Task Deliver_NonLogisticsOperator_FailsClosed(UserRole role)
        {
            var result = await CreateDeliverHandler().Handle(
                new DeliverFulfillmentCommand(Guid.NewGuid(), Guid.NewGuid(), role),
                CancellationToken.None);

            Assert.True(result.IsFailure);
            Assert.Equal(ErrorKind.Validation, result.ErrorKind);
            Assert.Equal("Only the Logistics Operator can confirm a delivery.", result.Error);
            _fulfillmentRepoMock.Verify(r => r.GetByIdAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()), Times.Never);
        }

        /// <summary>
        /// Objetivo: Verificar que DeliverFulfillmentCommandHandler retorna NotFound cuando el despacho no existe.
        /// Entradas: CallerRole=LogisticsOperator y GetByIdAsync retorna null.
        /// Aserciones: Result.IsFailure con ErrorKind.NotFound.
        /// </summary>
        [Fact(DisplayName = "7. Confirmar entrega de despacho inexistente retorna NotFound")]
        public async Task Deliver_FulfillmentNotFound_ReturnsNotFound()
        {
            var id = Guid.NewGuid();
            _fulfillmentRepoMock.Setup(r => r.GetByIdAsync(id, It.IsAny<CancellationToken>()))
                .ReturnsAsync((FulfillmentOrder?)null);

            var result = await CreateDeliverHandler().Handle(
                new DeliverFulfillmentCommand(id, Guid.NewGuid(), UserRole.LogisticsOperator),
                CancellationToken.None);

            Assert.True(result.IsFailure);
            Assert.Equal(ErrorKind.NotFound, result.ErrorKind);
        }

        /// <summary>
        /// Objetivo: Verificar que intentar confirmar entrega en estado distinto a Dispatched (PendingPack, Packed, Cancelled)
        /// captura InvalidOperationException y retorna Result.Failure.
        /// Entradas: Despacho en PendingPack, Packed y Cancelled.
        /// Aserciones: Result.IsFailure con ErrorKind.Validation y sin guardar cambios.
        /// </summary>
        [Theory(DisplayName = "8. Confirmar entrega de despacho no despachado retorna Failure")]
        [InlineData(FulfillmentStatus.PendingPack)]
        [InlineData(FulfillmentStatus.Packed)]
        [InlineData(FulfillmentStatus.Cancelled)]
        public async Task Deliver_InvalidState_ReturnsFailure(FulfillmentStatus state)
        {
            var fulfillment = new FulfillmentOrder(Guid.NewGuid(), Guid.NewGuid());
            if (state == FulfillmentStatus.Packed)
            {
                fulfillment.Pack();
            }
            else if (state == FulfillmentStatus.Cancelled)
            {
                fulfillment.CancelDueToNoStock();
            }

            _fulfillmentRepoMock.Setup(r => r.GetByIdAsync(fulfillment.Id, It.IsAny<CancellationToken>()))
                .ReturnsAsync(fulfillment);

            var result = await CreateDeliverHandler().Handle(
                new DeliverFulfillmentCommand(fulfillment.Id, Guid.NewGuid(), UserRole.LogisticsOperator),
                CancellationToken.None);

            Assert.True(result.IsFailure);
            Assert.Equal(ErrorKind.Validation, result.ErrorKind);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }

        /// <summary>
        /// Objetivo: Verificar que al entregar el último despacho activo (con otro hermano cancelado),
        /// el pedido maestro transiciona a Delivered y se actualiza en el repositorio.
        /// Entradas: Pedido Dispatched con 1 despacho Dispatched y 1 hermano Cancelled.
        /// Aserciones: Result.IsSuccess, despacho en Delivered, pedido maestro en Delivered y UpdateAsync invocado.
        /// </summary>
        [Fact(DisplayName = "9. Entregar último despacho activo sincroniza el pedido maestro a Delivered ignorando cancelados")]
        public async Task Deliver_AllActiveSiblingsDelivered_MovesMasterOrderToDelivered()
        {
            var master = CreateOrderInStatus(OrderStatus.Dispatched);
            var target = new FulfillmentOrder(master.Id, Guid.NewGuid());
            target.Pack();
            target.Dispatch();

            var cancelledSibling = new FulfillmentOrder(master.Id, Guid.NewGuid());
            cancelledSibling.CancelDueToNoStock();

            _fulfillmentRepoMock.Setup(r => r.GetByIdAsync(target.Id, It.IsAny<CancellationToken>()))
                .ReturnsAsync(target);
            _fulfillmentRepoMock.Setup(r => r.GetByCustomerOrderIdAsync(master.Id, It.IsAny<CancellationToken>()))
                .ReturnsAsync(new List<FulfillmentOrder> { target, cancelledSibling });
            _orderRepoMock.Setup(r => r.GetByIdAsync(master.Id, It.IsAny<CancellationToken>()))
                .ReturnsAsync(master);

            var result = await CreateDeliverHandler().Handle(
                new DeliverFulfillmentCommand(target.Id, Guid.NewGuid(), UserRole.LogisticsOperator),
                CancellationToken.None);

            Assert.True(result.IsSuccess);
            Assert.Equal(FulfillmentStatus.Delivered, target.Status);
            Assert.Equal(OrderStatus.Delivered, master.Status);
            _orderRepoMock.Verify(r => r.UpdateAsync(master, It.IsAny<CancellationToken>()), Times.Once);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        }

        /// <summary>
        /// Objetivo: Verificar que si queda otro despacho hermano en curso (Dispatched/Packed),
        /// el pedido maestro NO pasa a Delivered y no se llama UpdateAsync sobre el pedido maestro.
        /// Entradas: Despacho entregado y hermano todavía Dispatched.
        /// Aserciones: Result.IsSuccess, despacho Delivered, pedido maestro sigue Dispatched sin UpdateAsync.
        /// </summary>
        [Fact(DisplayName = "10. Entregar despacho con hermano aún en tránsito mantiene pedido maestro en Dispatched")]
        public async Task Deliver_WhenSiblingNotDelivered_LeavesMasterOrderDispatched()
        {
            var master = CreateOrderInStatus(OrderStatus.Dispatched);
            var deliveredNow = new FulfillmentOrder(master.Id, Guid.NewGuid());
            deliveredNow.Pack();
            deliveredNow.Dispatch();

            var stillInTransit = new FulfillmentOrder(master.Id, Guid.NewGuid());
            stillInTransit.Pack();
            stillInTransit.Dispatch();

            _fulfillmentRepoMock.Setup(r => r.GetByIdAsync(deliveredNow.Id, It.IsAny<CancellationToken>()))
                .ReturnsAsync(deliveredNow);
            _fulfillmentRepoMock.Setup(r => r.GetByCustomerOrderIdAsync(master.Id, It.IsAny<CancellationToken>()))
                .ReturnsAsync(new List<FulfillmentOrder> { deliveredNow, stillInTransit });
            _orderRepoMock.Setup(r => r.GetByIdAsync(master.Id, It.IsAny<CancellationToken>()))
                .ReturnsAsync(master);

            var result = await CreateDeliverHandler().Handle(
                new DeliverFulfillmentCommand(deliveredNow.Id, Guid.NewGuid(), UserRole.LogisticsOperator),
                CancellationToken.None);

            Assert.True(result.IsSuccess);
            Assert.Equal(FulfillmentStatus.Delivered, deliveredNow.Status);
            Assert.Equal(OrderStatus.Dispatched, master.Status);
            _orderRepoMock.Verify(r => r.UpdateAsync(master, It.IsAny<CancellationToken>()), Times.Never);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        }
    }
}
