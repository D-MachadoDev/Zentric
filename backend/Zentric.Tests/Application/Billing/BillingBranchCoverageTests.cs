using System;
using System.Collections.Generic;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Moq;
using Xunit;
using Zentric.Application.Billing.Commands;
using Zentric.Application.Billing.Queries;
using Zentric.Application.Common.Models;
using Zentric.Application.Common.Ports;
using Zentric.Domain.Billing;
using Zentric.Domain.Billing.Enums;
using Zentric.Domain.Billing.Ports;
using Zentric.Domain.Orders;
using Zentric.Domain.Orders.Ports;
using Zentric.Domain.Products.ValueObjects;
using Zentric.Domain.Users;
using Zentric.Domain.Users.Enums;
using Zentric.Domain.Users.Ports;
using Zentric.Domain.Users.ValueObjects;

namespace Zentric.Tests.Application.Billing
{
    public class BillingBranchCoverageTests
    {
        private readonly Mock<IInvoiceRepository> _invoiceRepoMock = new();
        private readonly Mock<ICustomerOrderRepository> _orderRepoMock = new();
        private readonly Mock<IUserRepository> _userRepoMock = new();
        private readonly Mock<IUnitOfWork> _uowMock = new();

        private AnnullMasterInvoiceCommandHandler CreateAnnullHandler()
            => new(_invoiceRepoMock.Object, _uowMock.Object);

        private GetInvoicePdfQueryHandler CreatePdfHandler(bool withUserRepo = true)
            => new(_invoiceRepoMock.Object, _orderRepoMock.Object, withUserRepo ? _userRepoMock.Object : null);

        private static CustomerOrder CreatePaidOrder(Guid buyerId, out Guid vendorId)
        {
            var order = new CustomerOrder(buyerId);
            vendorId = Guid.NewGuid();
            order.AddItem(Guid.NewGuid(), vendorId, 1, new Money(200_000m, "COP"));
            order.Checkout();
            order.MarkAsPaid();
            return order;
        }

        // -------------------- AnnullMasterInvoiceCommandHandler --------------------

        /// <summary>
        /// Objetivo: Verificar que AnnullMasterInvoiceCommandHandler retorna NotFound si el pedido no tiene
        /// factura maestra (incluso si existen facturas detalle).
        /// Entradas: Pedido sin facturas o solo con VendorDetail.
        /// Aserciones: Result.IsFailure con ErrorKind.NotFound y sin llamar SaveChangesAsync.
        /// </summary>
        [Fact(DisplayName = "1. Anular factura maestra inexistente retorna NotFound aunque existan detalles")]
        public async Task AnnullMasterInvoice_WhenNoMasterInvoice_ReturnsNotFound()
        {
            var orderId = Guid.NewGuid();
            var vendorDetail = Invoice.CreateVendorDetail(orderId, Guid.NewGuid(), new Money(190_000m, "COP"));
            _invoiceRepoMock.Setup(r => r.GetByOrderIdAsync(orderId, It.IsAny<CancellationToken>()))
                .ReturnsAsync(new List<Invoice> { vendorDetail });

            var result = await CreateAnnullHandler().Handle(
                new AnnullMasterInvoiceCommand(orderId, "chargeback"), CancellationToken.None);

            Assert.True(result.IsFailure);
            Assert.Equal(ErrorKind.NotFound, result.ErrorKind);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }

        /// <summary>
        /// Objetivo: Verificar que anular una factura maestra válida cambia su estado a Anulled, guarda motivo y fecha,
        /// y que un segundo intento retorna Result.Failure por InvalidOperationException.
        /// Entradas: Factura Master en estado Issued anulada con motivo con espacios, seguida de segunda anulación.
        /// Aserciones: Primera anulación Success + Status=Anulled + AnulledReason trimmed; segunda retorna Failure.
        /// </summary>
        [Fact(DisplayName = "2. Anular factura maestra válida persiste estado Anulled y reintento retorna Failure")]
        public async Task AnnullMasterInvoice_ValidSucceedsAndAlreadyAnulledReturnsFailure()
        {
            var orderId = Guid.NewGuid();
            var master = Invoice.CreateMaster(orderId, new Money(200_000m, "COP"));
            _invoiceRepoMock.Setup(r => r.GetByOrderIdAsync(orderId, It.IsAny<CancellationToken>()))
                .ReturnsAsync(new List<Invoice> { master });

            var first = await CreateAnnullHandler().Handle(
                new AnnullMasterInvoiceCommand(orderId, "  payment_rejected  "), CancellationToken.None);

            Assert.True(first.IsSuccess);
            Assert.Equal(InvoiceStatus.Anulled, master.Status);
            Assert.Equal("payment_rejected", master.AnulledReason);
            Assert.NotNull(master.AnulledAt);
            _invoiceRepoMock.Verify(r => r.UpdateAsync(master, It.IsAny<CancellationToken>()), Times.Once);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);

            var second = await CreateAnnullHandler().Handle(
                new AnnullMasterInvoiceCommand(orderId, "duplicate"), CancellationToken.None);

            Assert.True(second.IsFailure);
            Assert.Equal(ErrorKind.Validation, second.ErrorKind);
            Assert.Contains("anulada", second.Error);
        }

        /// <summary>
        /// Objetivo: Verificar que anular una factura maestra con motivo vacío propaga ArgumentException del dominio.
        /// Entradas: Factura Master en estado Issued y Reason="   ".
        /// Aserciones: Lanza ArgumentException con ParamName="reason".
        /// </summary>
        [Fact(DisplayName = "3. Anular factura maestra con motivo en blanco lanza ArgumentException")]
        public async Task AnnullMasterInvoice_BlankReason_ThrowsArgumentException()
        {
            var orderId = Guid.NewGuid();
            var master = Invoice.CreateMaster(orderId, new Money(200_000m, "COP"));
            _invoiceRepoMock.Setup(r => r.GetByOrderIdAsync(orderId, It.IsAny<CancellationToken>()))
                .ReturnsAsync(new List<Invoice> { master });

            var ex = await Assert.ThrowsAsync<ArgumentException>(() =>
                CreateAnnullHandler().Handle(new AnnullMasterInvoiceCommand(orderId, "   "), CancellationToken.None));

            Assert.Equal("reason", ex.ParamName);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }

        // -------------------- GetInvoicePdfQueryHandler extra branches --------------------

        /// <summary>
        /// Objetivo: Verificar que Seller no puede descargar Master, ZentricDetail ni VendorDetail de otro vendedor,
        /// y un rol no autorizado cae en default retornando NotFound.
        /// Entradas: Master, ZentricDetail y VendorDetail ajena consultadas como Seller; Master con rol (UserRole)999.
        /// Aserciones: Result.IsFailure con ErrorKind.NotFound en todos los casos.
        /// </summary>
        [Fact(DisplayName = "4. GetInvoicePdf niega con NotFound a Seller sobre facturas ajenas y a rol desconocido")]
        public async Task GetInvoicePdf_SellerUnauthorizedTypesAndUnknownRole_ReturnNotFound()
        {
            var order = CreatePaidOrder(Guid.NewGuid(), out var ownerVendorId);
            var master = Invoice.CreateMaster(order.Id, order.TotalAmount);
            var zentric = Invoice.CreateZentricDetail(order.Id, new Money(10_000m, "COP"));
            var otherVendorInvoice = Invoice.CreateVendorDetail(order.Id, ownerVendorId, new Money(190_000m, "COP"));

            var callerSellerId = Guid.NewGuid();
            foreach (var inv in new[] { master, zentric, otherVendorInvoice })
            {
                _invoiceRepoMock.Setup(r => r.GetByIdAsync(inv.Id, It.IsAny<CancellationToken>())).ReturnsAsync(inv);
                var res = await CreatePdfHandler().Handle(
                    new GetInvoicePdfQuery(inv.Id, callerSellerId, UserRole.Seller), CancellationToken.None);
                Assert.True(res.IsFailure);
                Assert.Equal(ErrorKind.NotFound, res.ErrorKind);
            }

            var unknownRoleRes = await CreatePdfHandler().Handle(
                new GetInvoicePdfQuery(master.Id, Guid.NewGuid(), (UserRole)999), CancellationToken.None);
            Assert.True(unknownRoleRes.IsFailure);
            Assert.Equal(ErrorKind.NotFound, unknownRoleRes.ErrorKind);
        }

        /// <summary>
        /// Objetivo: Verificar que cuando el pedido asociado no existe en base para Seller o roles operativos,
        /// GetInvoicePdfQueryHandler retorna NotFound("Pedido no encontrado.").
        /// Entradas: Factura válida pero GetByIdAsync del pedido retorna null para Seller y Administrator.
        /// Aserciones: ErrorKind.NotFound con mensaje "Pedido no encontrado.".
        /// </summary>
        [Theory(DisplayName = "5. GetInvoicePdf retorna NotFound si el pedido asociado no existe para Seller o Admin")]
        [InlineData(UserRole.Seller)]
        [InlineData(UserRole.Administrator)]
        [InlineData(UserRole.LogisticsOperator)]
        public async Task GetInvoicePdf_MissingOrderForSellerOrOperator_ReturnsNotFound(UserRole role)
        {
            var vendorId = Guid.NewGuid();
            var invoice = Invoice.CreateVendorDetail(Guid.NewGuid(), vendorId, new Money(100_000m, "COP"));

            _invoiceRepoMock.Setup(r => r.GetByIdAsync(invoice.Id, It.IsAny<CancellationToken>())).ReturnsAsync(invoice);
            _orderRepoMock.Setup(r => r.GetByIdAsync(invoice.CustomerOrderId, It.IsAny<CancellationToken>()))
                .ReturnsAsync((CustomerOrder?)null);

            var result = await CreatePdfHandler().Handle(
                new GetInvoicePdfQuery(invoice.Id, vendorId, role), CancellationToken.None);

            Assert.True(result.IsFailure);
            Assert.Equal(ErrorKind.NotFound, result.ErrorKind);
            Assert.Equal("Pedido no encontrado.", result.Error);
        }

        /// <summary>
        /// Objetivo: Verificar que GetInvoicePdfQueryHandler resuelve el correo real desde IUserRepository,
        /// tolera excepciones en IUserRepository usando el correo fallback y permite acceso a LogisticsOperator.
        /// Entradas: Usuario real encontrado vs excepción lanzada por IUserRepository.
        /// Aserciones: Result.IsSuccess con binario %PDF válido en ambos casos.
        /// </summary>
        [Fact(DisplayName = "6. GetInvoicePdf usa correo del UserRepository, tolera fallo de lookup y habilita LogisticsOperator")]
        public async Task GetInvoicePdf_ResolvesUserEmailAndSwallowsLookupException()
        {
            var buyerUser = new User(
                "CC-77",
                new FullName("Mateo", "Lopez"),
                new Email("mateo@zentric.co"),
                "hash",
                UserRole.Buyer);
            var order = CreatePaidOrder(buyerUser.Id, out _);
            var master = Invoice.CreateMaster(order.Id, order.TotalAmount);

            _invoiceRepoMock.Setup(r => r.GetByIdAsync(master.Id, It.IsAny<CancellationToken>())).ReturnsAsync(master);
            _orderRepoMock.Setup(r => r.GetByIdAsync(order.Id, It.IsAny<CancellationToken>())).ReturnsAsync(order);
            _userRepoMock.Setup(r => r.GetByIdAsync(buyerUser.Id)).ReturnsAsync(buyerUser);

            var okWithUser = await CreatePdfHandler(withUserRepo: true).Handle(
                new GetInvoicePdfQuery(master.Id, Guid.NewGuid(), UserRole.LogisticsOperator), CancellationToken.None);

            Assert.True(okWithUser.IsSuccess);
            Assert.StartsWith("%PDF-", Encoding.ASCII.GetString(okWithUser.Value.FileBytes, 0, 5));

            _userRepoMock.Setup(r => r.GetByIdAsync(buyerUser.Id)).ThrowsAsync(new InvalidOperationException("DB glitch"));

            var okFallback = await CreatePdfHandler(withUserRepo: true).Handle(
                new GetInvoicePdfQuery(master.Id, Guid.NewGuid(), UserRole.Administrator), CancellationToken.None);

            Assert.True(okFallback.IsSuccess);
            Assert.StartsWith("%PDF-", Encoding.ASCII.GetString(okFallback.Value.FileBytes, 0, 5));
        }
    }
}
