using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using Moq;
using Xunit;
using Zentric.Application.Common.Models;
using Zentric.Application.Common.Ports;
using Zentric.Application.Returns.Commands;
using Zentric.Application.Returns.EventHandlers;
using Zentric.Application.Returns.Queries;
using Zentric.Domain.Buyers;
using Zentric.Domain.Buyers.Ports;
using Zentric.Domain.Inventories;
using Zentric.Domain.Inventories.Ports;
using Zentric.Domain.Orders;
using Zentric.Domain.Orders.Ports;
using Zentric.Domain.Payments;
using Zentric.Domain.Payments.Ports;
using Zentric.Domain.Products;
using Zentric.Domain.Products.Enums;
using Zentric.Domain.Products.Ports;
using Zentric.Domain.Products.ValueObjects;
using Zentric.Domain.Returns;
using Zentric.Domain.Returns.Enums;
using Zentric.Domain.Returns.Events;
using Zentric.Domain.Returns.Ports;
using Zentric.Domain.Returns.Services;
using Zentric.Domain.Users;
using Zentric.Domain.Users.Enums;
using Zentric.Domain.Users.Ports;
using Zentric.Domain.Users.ValueObjects;
using Zentric.Domain.Warehouses;
using Zentric.Domain.Warehouses.Enum;
using Zentric.Domain.Warehouses.Ports;

namespace Zentric.Tests.Application.Returns
{
    public class ReturnsBranchCoverageTests
    {
        private readonly Mock<IReturnRequestRepository> _returnRepoMock = new();
        private readonly Mock<IUnitOfWork> _uowMock = new();
        private readonly Mock<ICustomerOrderRepository> _orderRepoMock = new();
        private readonly Mock<IProductRepository> _productRepoMock = new();
        private readonly Mock<IWarehouseRepository> _warehouseRepoMock = new();
        private readonly Mock<IPaymentReceiptRepository> _receiptRepoMock = new();
        private readonly Mock<IBuyerRepository> _buyerRepoMock = new();
        private readonly Mock<IUserRepository> _userRepoMock = new();
        private readonly Mock<IEmailSender> _emailSenderMock = new();

        private RequestReturnCommandHandler CreateRequestHandler()
            => new(
                _returnRepoMock.Object,
                _uowMock.Object,
                _orderRepoMock.Object,
                _productRepoMock.Object,
                _warehouseRepoMock.Object);

        private RejectReturnCommandHandler CreateRejectHandler()
            => new(_returnRepoMock.Object, _productRepoMock.Object, _uowMock.Object);

        private ApproveReturnCommandHandler CreateApproveHandler()
            => new(
                _returnRepoMock.Object,
                _uowMock.Object,
                new ReturnsApprovalService(),
                _productRepoMock.Object,
                _warehouseRepoMock.Object,
                _orderRepoMock.Object,
                _buyerRepoMock.Object,
                _userRepoMock.Object,
                _emailSenderMock.Object);

        private RefundReturnCommandHandler CreateRefundHandler()
            => new(
                _returnRepoMock.Object,
                _receiptRepoMock.Object,
                _orderRepoMock.Object,
                _uowMock.Object,
                _productRepoMock.Object,
                _buyerRepoMock.Object,
                _userRepoMock.Object,
                _emailSenderMock.Object);

        private static Product CreatePhysicalProduct(Guid vendorId, string name = "Zapatos")
            => new(
                name,
                "Calzado deportivo",
                new Money(120_000m, "COP"),
                vendorId,
                ProductType.Physical,
                new List<(string Sku, IEnumerable<VariantAttribute> Attributes)>
                {
                    ("ZAP-40", new List<VariantAttribute> { new("Talla", "40") })
                });

        private static void SetOrderUpdatedAt(CustomerOrder order, DateTime updatedAt)
        {
            var prop = typeof(CustomerOrder).GetProperty(nameof(CustomerOrder.UpdatedAt), BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic);
            prop!.SetValue(order, updatedAt);
        }

        // -------------------- RequestReturnCommandHandler --------------------

        /// <summary>
        /// Objetivo: Verificar que solicitar devolución sobre pedido inexistente o de otro comprador retorna NotFound.
        /// Entradas: GetByIdForBuyerAsync devuelve null.
        /// Aserciones: Result.IsFailure con ErrorKind.NotFound y mensaje "Order not found.".
        /// </summary>
        [Fact(DisplayName = "1. Solicitar devolución de pedido inexistente o ajeno retorna NotFound")]
        public async Task RequestReturn_OrderMissingOrForeign_ReturnsNotFound()
        {
            var orderId = Guid.NewGuid();
            var buyerId = Guid.NewGuid();
            _orderRepoMock.Setup(r => r.GetByIdForBuyerAsync(orderId, buyerId, It.IsAny<CancellationToken>()))
                .ReturnsAsync((CustomerOrder?)null);

            var result = await CreateRequestHandler().Handle(
                new RequestReturnCommand(orderId, Guid.NewGuid(), 1, buyerId),
                CancellationToken.None);

            Assert.True(result.IsFailure);
            Assert.Equal(ErrorKind.NotFound, result.ErrorKind);
            Assert.Equal("Order not found.", result.Error);
        }

        /// <summary>
        /// Objetivo: Verificar que una solicitud fuera de la ventana legal de 30 días desde UpdatedAt es rechazada.
        /// Entradas: Pedido con UpdatedAt hace 31 días.
        /// Aserciones: Result.IsFailure, ErrorKind.Validation y mensaje de ventana expirada.
        /// </summary>
        [Fact(DisplayName = "2. Solicitar devolución tras vencer ventana legal de 30 días retorna Failure")]
        public async Task RequestReturn_Expired30DayWindow_ReturnsFailure()
        {
            var buyerId = Guid.NewGuid();
            var order = new CustomerOrder(buyerId);
            SetOrderUpdatedAt(order, DateTime.UtcNow.AddDays(-31));

            _orderRepoMock.Setup(r => r.GetByIdForBuyerAsync(order.Id, buyerId, It.IsAny<CancellationToken>()))
                .ReturnsAsync(order);

            var result = await CreateRequestHandler().Handle(
                new RequestReturnCommand(order.Id, Guid.NewGuid(), 1, buyerId),
                CancellationToken.None);

            Assert.True(result.IsFailure);
            Assert.Equal(ErrorKind.Validation, result.ErrorKind);
            Assert.Equal("The legal return window of 30 days has expired.", result.Error);
        }

        /// <summary>
        /// Objetivo: Verificar que si la variante solicitada no corresponde a ningún producto retorna NotFound.
        /// Entradas: Pedido reciente pero GetByVariantIdAsync retorna null.
        /// Aserciones: Result.IsFailure con ErrorKind.NotFound.
        /// </summary>
        [Fact(DisplayName = "3. Solicitar devolución de variante sin producto retorna NotFound")]
        public async Task RequestReturn_ProductNotFound_ReturnsNotFound()
        {
            var buyerId = Guid.NewGuid();
            var variantId = Guid.NewGuid();
            var order = new CustomerOrder(buyerId);

            _orderRepoMock.Setup(r => r.GetByIdForBuyerAsync(order.Id, buyerId, It.IsAny<CancellationToken>()))
                .ReturnsAsync(order);
            _productRepoMock.Setup(r => r.GetByVariantIdAsync(variantId, It.IsAny<CancellationToken>()))
                .ReturnsAsync((Product?)null);

            var result = await CreateRequestHandler().Handle(
                new RequestReturnCommand(order.Id, variantId, 1, buyerId),
                CancellationToken.None);

            Assert.True(result.IsFailure);
            Assert.Equal(ErrorKind.NotFound, result.ErrorKind);
        }

        /// <summary>
        /// Objetivo: Verificar la prioridad de selección de bodega de recepción:
        /// bodega propia del vendedor tiene prioridad sobre el hub del Marketplace.
        /// Entradas: Lista de bodegas con Hub Marketplace primero y Bodega Vendor del dueño después.
        /// Aserciones: Result.IsSuccess y la ReturnRequest persistida apunta al Id de la bodega del vendedor.
        /// </summary>
        [Fact(DisplayName = "4. Solicitud de devolución prioriza bodega propia del vendedor sobre hub Marketplace")]
        public async Task RequestReturn_PrefersVendorWarehouseOverMarketplaceHub()
        {
            var buyerId = Guid.NewGuid();
            var vendorId = Guid.NewGuid();
            var product = CreatePhysicalProduct(vendorId);
            var variantId = product.Variants.Single().Id;
            var order = new CustomerOrder(buyerId);

            var marketplaceHub = new Warehouse("Hub Central", "Bogotá", 100, WarehouseType.Marketplace, null);
            var vendorWarehouse = new Warehouse("Bodega Seller", "Medellín", 50, WarehouseType.Vendor, vendorId);

            ReturnRequest? captured = null;
            _orderRepoMock.Setup(r => r.GetByIdForBuyerAsync(order.Id, buyerId, It.IsAny<CancellationToken>())).ReturnsAsync(order);
            _productRepoMock.Setup(r => r.GetByVariantIdAsync(variantId, It.IsAny<CancellationToken>())).ReturnsAsync(product);
            _warehouseRepoMock.Setup(r => r.GetAllAsync(null, It.IsAny<CancellationToken>()))
                .ReturnsAsync(new List<Warehouse> { marketplaceHub, vendorWarehouse });
            _returnRepoMock.Setup(r => r.AddAsync(It.IsAny<ReturnRequest>(), It.IsAny<CancellationToken>()))
                .Callback<ReturnRequest, CancellationToken>((req, _) => captured = req)
                .Returns(Task.CompletedTask);

            var result = await CreateRequestHandler().Handle(
                new RequestReturnCommand(order.Id, variantId, 1, buyerId),
                CancellationToken.None);

            Assert.True(result.IsSuccess);
            Assert.NotNull(captured);
            Assert.Equal(vendorWarehouse.Id, captured.WarehouseId);
            Assert.Equal(result.Value, captured.Id);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        }

        /// <summary>
        /// Objetivo: Verificar el respaldo al hub del Marketplace cuando el vendedor no posee bodega propia,
        /// y el error cuando no existe ninguna bodega disponible.
        /// Entradas: Escenario 1 solo Hub Marketplace; Escenario 2 lista vacía de bodegas.
        /// Aserciones: Con Hub retorna Success usando Hub.Id; sin bodegas retorna Failure.
        /// </summary>
        [Fact(DisplayName = "5. Solicitud usa hub Marketplace si vendedor no tiene bodega y falla si no hay bodegas")]
        public async Task RequestReturn_FallsBackToMarketplaceOrFailsWhenNoWarehouse()
        {
            var buyerId = Guid.NewGuid();
            var vendorId = Guid.NewGuid();
            var product = CreatePhysicalProduct(vendorId);
            var variantId = product.Variants.Single().Id;
            var order = new CustomerOrder(buyerId);
            var marketplaceHub = new Warehouse("Hub Central", "Bogotá", 100, WarehouseType.Marketplace, null);

            ReturnRequest? captured = null;
            _orderRepoMock.Setup(r => r.GetByIdForBuyerAsync(order.Id, buyerId, It.IsAny<CancellationToken>())).ReturnsAsync(order);
            _productRepoMock.Setup(r => r.GetByVariantIdAsync(variantId, It.IsAny<CancellationToken>())).ReturnsAsync(product);
            _warehouseRepoMock.Setup(r => r.GetAllAsync(null, It.IsAny<CancellationToken>()))
                .ReturnsAsync(new List<Warehouse> { marketplaceHub });
            _returnRepoMock.Setup(r => r.AddAsync(It.IsAny<ReturnRequest>(), It.IsAny<CancellationToken>()))
                .Callback<ReturnRequest, CancellationToken>((req, _) => captured = req)
                .Returns(Task.CompletedTask);

            var okResult = await CreateRequestHandler().Handle(
                new RequestReturnCommand(order.Id, variantId, 1, buyerId),
                CancellationToken.None);

            Assert.True(okResult.IsSuccess);
            Assert.Equal(marketplaceHub.Id, captured!.WarehouseId);

            _warehouseRepoMock.Setup(r => r.GetAllAsync(null, It.IsAny<CancellationToken>()))
                .ReturnsAsync(new List<Warehouse>());

            var failResult = await CreateRequestHandler().Handle(
                new RequestReturnCommand(order.Id, variantId, 1, buyerId),
                CancellationToken.None);

            Assert.True(failResult.IsFailure);
            Assert.Equal("No reception warehouse is available for this return.", failResult.Error);
        }

        /// <summary>
        /// Objetivo: Verificar que reglas de dominio en RequestReturn (producto Digital o cantidad <= 0)
        /// se capturan como Result.Failure.
        /// Entradas: Producto Digital o cantidad 0 con bodega existente.
        /// Aserciones: Result.IsFailure con ErrorKind.Validation y sin guardar cambios.
        /// </summary>
        [Theory(DisplayName = "6. Devolución de producto digital o cantidad no positiva retorna Failure de dominio")]
        [InlineData(ProductType.Digital, 1)]
        [InlineData(ProductType.Physical, 0)]
        public async Task RequestReturn_DigitalOrInvalidQuantity_ReturnsFailure(ProductType type, int quantity)
        {
            var buyerId = Guid.NewGuid();
            var vendorId = Guid.NewGuid();
            var product = type == ProductType.Digital
                ? new Product("Ebook", "PDF", new Money(10_000m, "COP"), vendorId, ProductType.Digital)
                : CreatePhysicalProduct(vendorId);
            var variantId = Guid.NewGuid();
            var order = new CustomerOrder(buyerId);
            var hub = new Warehouse("Hub", "Bogotá", 10, WarehouseType.Marketplace, null);

            _orderRepoMock.Setup(r => r.GetByIdForBuyerAsync(order.Id, buyerId, It.IsAny<CancellationToken>())).ReturnsAsync(order);
            _productRepoMock.Setup(r => r.GetByVariantIdAsync(variantId, It.IsAny<CancellationToken>())).ReturnsAsync(product);
            _warehouseRepoMock.Setup(r => r.GetAllAsync(null, It.IsAny<CancellationToken>())).ReturnsAsync(new List<Warehouse> { hub });

            var result = await CreateRequestHandler().Handle(
                new RequestReturnCommand(order.Id, variantId, quantity, buyerId),
                CancellationToken.None);

            Assert.True(result.IsFailure);
            Assert.Equal(ErrorKind.Validation, result.ErrorKind);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }

        // -------------------- RejectReturnCommandHandler --------------------

        /// <summary>
        /// Objetivo: Verificar que RejectReturnCommandHandler retorna NotFound si la devolución no existe,
        /// el producto falta o pertenece a otro vendedor.
        /// Entradas: Devolución inexistente; producto null; vendedor ajeno.
        /// Aserciones: Result.IsFailure con ErrorKind.NotFound y sin persistir cambios.
        /// </summary>
        [Fact(DisplayName = "7. Rechazar devolución inexistente o de otro vendedor retorna NotFound")]
        public async Task RejectReturn_MissingOrForeignSeller_ReturnsNotFound()
        {
            var missingId = Guid.NewGuid();
            _returnRepoMock.Setup(r => r.GetByIdAsync(missingId, It.IsAny<CancellationToken>()))
                .ReturnsAsync((ReturnRequest?)null);

            var missingRes = await CreateRejectHandler().Handle(
                new RejectReturnCommand(missingId, Guid.NewGuid(), UserRole.Seller), CancellationToken.None);
            Assert.True(missingRes.IsFailure);
            Assert.Equal(ErrorKind.NotFound, missingRes.ErrorKind);

            var ownerId = Guid.NewGuid();
            var product = CreatePhysicalProduct(ownerId);
            var variantId = product.Variants.Single().Id;
            var req = new ReturnRequest(Guid.NewGuid(), variantId, Guid.NewGuid(), 1, ProductType.Physical);
            _returnRepoMock.Setup(r => r.GetByIdAsync(req.Id, It.IsAny<CancellationToken>())).ReturnsAsync(req);

            _productRepoMock.Setup(r => r.GetByVariantIdAsync(variantId, It.IsAny<CancellationToken>())).ReturnsAsync((Product?)null);
            var noProdRes = await CreateRejectHandler().Handle(
                new RejectReturnCommand(req.Id, ownerId, UserRole.Seller), CancellationToken.None);
            Assert.True(noProdRes.IsFailure);
            Assert.Equal(ErrorKind.NotFound, noProdRes.ErrorKind);

            _productRepoMock.Setup(r => r.GetByVariantIdAsync(variantId, It.IsAny<CancellationToken>())).ReturnsAsync(product);
            var foreignRes = await CreateRejectHandler().Handle(
                new RejectReturnCommand(req.Id, Guid.NewGuid(), UserRole.Seller), CancellationToken.None);
            Assert.True(foreignRes.IsFailure);
            Assert.Equal(ErrorKind.NotFound, foreignRes.ErrorKind);
            Assert.Equal(ReturnStatus.Requested, req.Status);
        }

        /// <summary>
        /// Objetivo: Verificar que el vendedor dueño puede rechazar una devolución en Requested y que rechazar
        /// una ya aprobada/rechazada retorna Failure.
        /// Entradas: Devolución en Requested rechazada por su vendedor, seguida de segundo intento en Rejected.
        /// Aserciones: Primer intento IsSuccess y Status=Rejected; segundo intento IsFailure con ErrorKind.Validation.
        /// </summary>
        [Fact(DisplayName = "8. Vendedor dueño rechaza devolución Requested y segundo rechazo falla por estado inválido")]
        public async Task RejectReturn_OwnerSucceedsAndNonRequestedFails()
        {
            var vendorId = Guid.NewGuid();
            var product = CreatePhysicalProduct(vendorId);
            var variantId = product.Variants.Single().Id;
            var req = new ReturnRequest(Guid.NewGuid(), variantId, Guid.NewGuid(), 1, ProductType.Physical);

            _returnRepoMock.Setup(r => r.GetByIdAsync(req.Id, It.IsAny<CancellationToken>())).ReturnsAsync(req);
            _productRepoMock.Setup(r => r.GetByVariantIdAsync(variantId, It.IsAny<CancellationToken>())).ReturnsAsync(product);

            var ok = await CreateRejectHandler().Handle(
                new RejectReturnCommand(req.Id, vendorId, UserRole.Seller), CancellationToken.None);

            Assert.True(ok.IsSuccess);
            Assert.Equal(ReturnStatus.Rejected, req.Status);
            _returnRepoMock.Verify(r => r.UpdateAsync(req, It.IsAny<CancellationToken>()), Times.Once);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);

            var second = await CreateRejectHandler().Handle(
                new RejectReturnCommand(req.Id, vendorId, UserRole.Seller), CancellationToken.None);

            Assert.True(second.IsFailure);
            Assert.Equal(ErrorKind.Validation, second.ErrorKind);
        }

        // -------------------- ApproveReturnCommandHandler & RefundReturnCommandHandler extra branches --------------------

        /// <summary>
        /// Objetivo: Verificar ramas de ApproveReturnCommandHandler: devolución inexistente, producto null
        /// y notificación best-effort cuando falla IEmailSender (swallow exception sin fallar aprobación).
        /// Entradas: Devolución inexistente; producto null; devolución válida donde SendReturnApprovedEmailAsync lanza.
        /// Aserciones: NotFound cuando falta recurso; Success cuando falla correo tras persistir aprobación.
        /// </summary>
        [Fact(DisplayName = "9. ApproveReturn maneja faltantes con NotFound y tolera fallo en envío de correo")]
        public async Task ApproveReturn_MissingResourcesAndSwallowedNotificationFailure()
        {
            var missingId = Guid.NewGuid();
            _returnRepoMock.Setup(r => r.GetByIdAsync(missingId, It.IsAny<CancellationToken>()))
                .ReturnsAsync((ReturnRequest?)null);
            var missingRes = await CreateApproveHandler().Handle(
                new ApproveReturnCommand(missingId, Guid.NewGuid(), UserRole.Seller), CancellationToken.None);
            Assert.Equal(ErrorKind.NotFound, missingRes.ErrorKind);

            var vendorId = Guid.NewGuid();
            var product = CreatePhysicalProduct(vendorId);
            var variantId = product.Variants.Single().Id;
            var warehouse = new Warehouse("Bodega Vendedor", "Cali", 20, WarehouseType.Vendor, vendorId);
            var user = new User("DOC-10", new FullName("Ana", "Ruiz"), new Email("ana@zentric.co"), "hash", UserRole.Buyer);
            var buyer = Buyer.Create(user.Id, "Cra 1", "Cali", "Valle", "760001", "CO");
            var order = new CustomerOrder(user.Id);
            var req = new ReturnRequest(order.Id, variantId, warehouse.Id, 1, ProductType.Physical);

            _returnRepoMock.Setup(r => r.GetByIdAsync(req.Id, It.IsAny<CancellationToken>())).ReturnsAsync(req);
            _productRepoMock.Setup(r => r.GetByVariantIdAsync(variantId, It.IsAny<CancellationToken>())).ReturnsAsync((Product?)null);
            var noProductRes = await CreateApproveHandler().Handle(
                new ApproveReturnCommand(req.Id, vendorId, UserRole.Seller), CancellationToken.None);
            Assert.Equal(ErrorKind.NotFound, noProductRes.ErrorKind);

            _productRepoMock.Setup(r => r.GetByVariantIdAsync(variantId, It.IsAny<CancellationToken>())).ReturnsAsync(product);
            _warehouseRepoMock.Setup(r => r.GetByIdAsync(warehouse.Id, It.IsAny<CancellationToken>())).ReturnsAsync(warehouse);
            _orderRepoMock.Setup(r => r.GetByIdAsync(order.Id, It.IsAny<CancellationToken>())).ReturnsAsync(order);
            _buyerRepoMock.Setup(r => r.GetByIdAsync(user.Id, It.IsAny<CancellationToken>())).ReturnsAsync(buyer);
            _userRepoMock.Setup(r => r.GetByIdAsync(user.Id)).ReturnsAsync(user);
            _emailSenderMock
                .Setup(e => e.SendReturnApprovedEmailAsync(
                    It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<int>(), It.IsAny<CancellationToken>()))
                .ThrowsAsync(new InvalidOperationException("SMTP timeout"));

            var ok = await CreateApproveHandler().Handle(
                new ApproveReturnCommand(req.Id, vendorId, UserRole.Seller), CancellationToken.None);

            Assert.True(ok.IsSuccess);
            Assert.Equal(ReturnStatus.Approved, req.Status);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        }

        /// <summary>
        /// Objetivo: Verificar ramas faltantes de RefundReturnCommandHandler: rol no Administrador fail-closed,
        /// devolución inexistente, comprobante inexistente, devolución no aprobada y NotifyBuyerAsync con producto null.
        /// Entradas: Seller rechazado; return null; receipt null; return en Requested; reembolso exitoso con product null.
        /// Aserciones: Mensajes exactos y estados ErrorKind esperados; producto null en correo no falla reembolso.
        /// </summary>
        [Fact(DisplayName = "10. RefundReturn valida rol admin, comprobante existente, estado Approved y tolera producto null en correo")]
        public async Task RefundReturn_AuthMissingReceiptInvalidStateAndNullProductInEmail()
        {
            var nonAdminRes = await CreateRefundHandler().Handle(
                new RefundReturnCommand(Guid.NewGuid(), Guid.NewGuid(), UserRole.Seller), CancellationToken.None);
            Assert.True(nonAdminRes.IsFailure);
            Assert.Equal("Only an administrator can issue a refund.", nonAdminRes.Error);

            var missingId = Guid.NewGuid();
            _returnRepoMock.Setup(r => r.GetByIdAsync(missingId, It.IsAny<CancellationToken>())).ReturnsAsync((ReturnRequest?)null);
            var notFoundRes = await CreateRefundHandler().Handle(
                new RefundReturnCommand(missingId, Guid.NewGuid(), UserRole.Administrator), CancellationToken.None);
            Assert.Equal(ErrorKind.NotFound, notFoundRes.ErrorKind);

            var variantId = Guid.NewGuid();
            var order = new CustomerOrder(Guid.NewGuid());
            order.AddItem(variantId, Guid.NewGuid(), 1, new Money(50_000m, "COP"));
            var req = new ReturnRequest(order.Id, variantId, Guid.NewGuid(), 1, ProductType.Physical);
            _returnRepoMock.Setup(r => r.GetByIdAsync(req.Id, It.IsAny<CancellationToken>())).ReturnsAsync(req);
            _receiptRepoMock.Setup(r => r.GetByOrderIdAsync(order.Id, It.IsAny<CancellationToken>())).ReturnsAsync((PaymentReceipt?)null);

            var noReceiptRes = await CreateRefundHandler().Handle(
                new RefundReturnCommand(req.Id, Guid.NewGuid(), UserRole.Administrator), CancellationToken.None);
            Assert.True(noReceiptRes.IsFailure);
            Assert.Contains("has no payment receipt", noReceiptRes.Error);

            var receipt = PaymentReceipt.Create(order.Id, new Money(50_000m, "COP"));
            receipt.Approve("TX-REF");
            _receiptRepoMock.Setup(r => r.GetByOrderIdAsync(order.Id, It.IsAny<CancellationToken>())).ReturnsAsync(receipt);
            _orderRepoMock.Setup(r => r.GetByIdAsync(order.Id, It.IsAny<CancellationToken>())).ReturnsAsync(order);

            var notApprovedRes = await CreateRefundHandler().Handle(
                new RefundReturnCommand(req.Id, Guid.NewGuid(), UserRole.Administrator), CancellationToken.None);
            Assert.True(notApprovedRes.IsFailure);
            Assert.Contains("aprobada", notApprovedRes.Error);

            req.InspectByLogistics(true);
            req.ApproveByVendor(false);
            var freshReceipt = PaymentReceipt.Create(order.Id, new Money(50_000m, "COP"));
            freshReceipt.Approve("TX-REF-2");
            _receiptRepoMock.Setup(r => r.GetByOrderIdAsync(order.Id, It.IsAny<CancellationToken>())).ReturnsAsync(freshReceipt);
            _productRepoMock.Setup(r => r.GetByVariantIdAsync(variantId, It.IsAny<CancellationToken>())).ReturnsAsync((Product?)null);

            var okRes = await CreateRefundHandler().Handle(
                new RefundReturnCommand(req.Id, Guid.NewGuid(), UserRole.Administrator), CancellationToken.None);
            Assert.True(okRes.IsSuccess, okRes.Error);
            Assert.Equal(ReturnStatus.Refunded, req.Status);
            _emailSenderMock.Verify(
                e => e.SendRefundProcessedEmailAsync(
                    It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(),
                    It.IsAny<decimal>(), It.IsAny<string>(), It.IsAny<CancellationToken>()),
                Times.Never);
        }

        // -------------------- GetReturnsQueryHandler --------------------

        /// <summary>
        /// Objetivo: Verificar que GetReturnsQueryHandler aplica el filtro de dueño por rol (Buyer/Seller/Admin),
        /// reenvía el filtro ReturnStatus, mapea producto (o null) y pagina correctamente.
        /// Entradas: Consultas para Buyer, Seller y Administrator con Page/Size y filtro de estado.
        /// Aserciones: Parámetros exactos en GetListAsync, TotalItems y ProductName/VendorId mapeados.
        /// </summary>
        [Theory(DisplayName = "11. GetReturnsQuery enruta filtro por rol, estado y pagina resultados")]
        [InlineData(UserRole.Buyer)]
        [InlineData(UserRole.Seller)]
        [InlineData(UserRole.Administrator)]
        public async Task GetReturns_RoleRoutingStatusFilterAndPagination(UserRole role)
        {
            var callerId = Guid.NewGuid();
            var product = CreatePhysicalProduct(callerId, "Monitor");
            var variantId = product.Variants.Single().Id;
            var missingVariantId = Guid.NewGuid();

            var ret1 = new ReturnRequest(Guid.NewGuid(), variantId, Guid.NewGuid(), 1, ProductType.Physical);
            var ret2 = new ReturnRequest(Guid.NewGuid(), missingVariantId, Guid.NewGuid(), 2, ProductType.Physical);

            Guid? expectedBuyer = role == UserRole.Buyer ? callerId : null;
            Guid? expectedVendor = role == UserRole.Seller ? callerId : null;

            _returnRepoMock
                .Setup(r => r.GetListAsync(expectedBuyer, expectedVendor, ReturnStatus.Requested, It.IsAny<CancellationToken>()))
                .ReturnsAsync(new List<ReturnRequest> { ret1, ret2 });
            _productRepoMock.Setup(r => r.GetByVariantIdAsync(variantId, It.IsAny<CancellationToken>())).ReturnsAsync(product);
            _productRepoMock.Setup(r => r.GetByVariantIdAsync(missingVariantId, It.IsAny<CancellationToken>())).ReturnsAsync((Product?)null);

            var handler = new GetReturnsQueryHandler(_returnRepoMock.Object, _productRepoMock.Object);
            var result = await handler.Handle(
                new GetReturnsQuery(callerId, role, ReturnStatus.Requested, Page: 0, Size: 1),
                CancellationToken.None);

            Assert.True(result.IsSuccess);
            Assert.Equal(2, result.Value.TotalItems);
            var first = Assert.Single(result.Value.Items);
            Assert.Equal("Monitor", first.ProductName);
            Assert.Equal(callerId, first.VendorId);

            var secondPage = await handler.Handle(
                new GetReturnsQuery(callerId, role, ReturnStatus.Requested, Page: 1, Size: 1),
                CancellationToken.None);
            var second = Assert.Single(secondPage.Value.Items);
            Assert.Null(second.ProductName);
            Assert.Null(second.VendorId);
        }

        // -------------------- ReturnApprovedEventHandler --------------------

        /// <summary>
        /// Objetivo: Verificar que ReturnApprovedEventHandler incrementa UsedQuantity del inventario cuando existe
        /// y no falla ni actualiza cuando el inventario no existe.
        /// Entradas: DomainEventNotification<ReturnApprovedEvent> con inventario encontrado vs null.
        /// Aserciones: UsedQuantity incrementado y UpdateAsync llamado cuando existe; no-op cuando es null.
        /// </summary>
        [Fact(DisplayName = "12. ReturnApprovedEventHandler mueve unidades devueltas a UsedQuantity o ignora si no hay inventario")]
        public async Task ReturnApprovedEventHandler_UpdatesUsedStockWhenFoundAndNoOpsWhenMissing()
        {
            var invRepo = new Mock<IInventoryRepository>();
            var handler = new ReturnApprovedEventHandler(invRepo.Object);

            var variantId = Guid.NewGuid();
            var warehouseId = Guid.NewGuid();
            var inventory = new Inventory(variantId, warehouseId, availableQuantity: 5, reservedQuantity: 0, damagedQuantity: 0, usedQuantity: 1);

            invRepo.Setup(r => r.GetByVariantAndWarehouseAsync(variantId, warehouseId, It.IsAny<CancellationToken>()))
                .ReturnsAsync(inventory);

            await handler.Handle(
                new DomainEventNotification<ReturnApprovedEvent>(new ReturnApprovedEvent(Guid.NewGuid(), variantId, warehouseId, 3)),
                CancellationToken.None);

            Assert.Equal(4, inventory.UsedQuantity);
            invRepo.Verify(r => r.UpdateAsync(inventory, It.IsAny<CancellationToken>()), Times.Once);

            var missingWarehouse = Guid.NewGuid();
            invRepo.Setup(r => r.GetByVariantAndWarehouseAsync(variantId, missingWarehouse, It.IsAny<CancellationToken>()))
                .ReturnsAsync((Inventory?)null);

            await handler.Handle(
                new DomainEventNotification<ReturnApprovedEvent>(new ReturnApprovedEvent(Guid.NewGuid(), variantId, missingWarehouse, 2)),
                CancellationToken.None);

            invRepo.Verify(r => r.UpdateAsync(It.IsAny<Inventory>(), It.IsAny<CancellationToken>()), Times.Once);
        }
    }
}
