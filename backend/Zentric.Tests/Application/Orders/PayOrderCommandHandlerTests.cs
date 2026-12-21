using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Moq;
using Xunit;
using Zentric.Application.Billing.Commands;
using Zentric.Application.Common.Models;
using Zentric.Application.Common.Messaging;
using Zentric.Application.Common.Ports;
using Zentric.Application.Orders.Commands;
using Zentric.Domain.Orders;
using Zentric.Domain.Orders.Enums;
using Zentric.Domain.Orders.Ports;
using Zentric.Domain.Payments;
using Zentric.Domain.Payments.Enums;
using Zentric.Domain.Payments.Ports;
using Zentric.Domain.Products;
using Zentric.Domain.Products.Enums;
using Zentric.Domain.Products.Ports;
using Zentric.Domain.Products.ValueObjects;
using Zentric.Tests.Application.Catalog;

namespace Zentric.Tests.Application.Orders
{
    /// <summary>
    /// Pasarela que aprueba siempre. El cobro ocurre antes de marcar el
    /// pedido como pagado, asi que los tests del handler necesitan una pasarela.
    /// </summary>
    public sealed class ApprovingPaymentGateway : ISimulatedPaymentGateway
    {
        public List<Money> ChargedAmounts { get; } = new();

        public Task<PaymentResult> ChargeAsync(
            Guid orderId, Money amount, CancellationToken cancellationToken = default)
        {
            ChargedAmounts.Add(amount);
            return Task.FromResult(PaymentResult.Success($"SIM-{orderId:N}"));
        }
    }

    /// <summary>Pasarela que rechaza siempre, para probar el rechazo como resultado de negocio.</summary>
    public sealed class DecliningPaymentGateway : ISimulatedPaymentGateway
    {
        public Task<PaymentResult> ChargeAsync(
            Guid orderId, Money amount, CancellationToken cancellationToken = default)
            => Task.FromResult(PaymentResult.Rejected("insufficient-funds"));
    }

    /// <summary>Mediador falso que devuelve �xito para GenerateInvoicesCommand.</summary>
    public sealed class FakeMediatorForPay : IMediator
    {
        public Task<TResponse> Send<TResponse>(IRequest<TResponse> request, CancellationToken cancellationToken = default)
        {
            if (request is GenerateInvoicesCommand)
            {
                return Task.FromResult((TResponse)(object)Result<bool>.Success(true));
            }
            return Task.FromResult(default(TResponse)!);
        }

        public Task Publish(object notification, CancellationToken cancellationToken = default)
            => Task.CompletedTask;
    }

    /// <summary>
    /// Repositorio de comprobantes en memoria. Permite afirmar que el cobro
    /// quedo registrado, no solo que el pedido quedo pagado.
    /// </summary>
    public sealed class FakePaymentReceiptRepository : IPaymentReceiptRepository
    {
        public List<PaymentReceipt> Receipts { get; } = new();

        public Task AddAsync(PaymentReceipt receipt, CancellationToken cancellationToken = default)
        {
            Receipts.Add(receipt);
            return Task.CompletedTask;
        }

        public Task UpdateAsync(PaymentReceipt receipt, CancellationToken cancellationToken = default)
        {
            return Task.CompletedTask;
        }

        public Task<PaymentReceipt?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default)
            => Task.FromResult(Receipts.FirstOrDefault(r => r.Id == id));

        public Task<PaymentReceipt?> GetByOrderIdAsync(Guid orderId, CancellationToken cancellationToken = default)
            => Task.FromResult(Receipts.LastOrDefault(r => r.OrderId == orderId));
    }

    /// <summary>
    /// Repositorio de productos en memoria para tests de pago digital (CA).
    /// </summary>
    public sealed class FakeProductRepositoryForPay : IProductRepository
    {
        private readonly List<Product> _products = new();

        public FakeProductRepositoryForPay(Product? digitalProduct = null, Product? physicalProduct = null)
        {
            if (digitalProduct != null) _products.Add(digitalProduct);
            if (physicalProduct != null) _products.Add(physicalProduct);
        }

        public Task AddAsync(Product product, CancellationToken cancellationToken = default)
        {
            _products.Add(product);
            return Task.CompletedTask;
        }

        public Task UpdateAsync(Product product, CancellationToken cancellationToken = default)
        {
            return Task.CompletedTask;
        }

        public Task<Product?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default)
            => Task.FromResult(_products.FirstOrDefault(p => p.Id == id));

        public Task<Product?> GetByVariantIdAsync(Guid variantId, CancellationToken cancellationToken = default)
            => Task.FromResult(_products.FirstOrDefault(p => p.Variants.Any(v => v.Id == variantId)));

        public Task<IReadOnlyList<Product>> GetAllAsync(Guid? vendorId = null, ProductStatus? status = null, CancellationToken cancellationToken = default)
            => Task.FromResult<IReadOnlyList<Product>>(_products.Where(p => vendorId == null || p.VendorId == vendorId).ToList());

        public Task<(IReadOnlyList<Product> Items, int TotalItems)> GetPagedAsync(Guid? vendorId, ProductStatus? status, int skip, int take, CancellationToken cancellationToken = default)
        {
            var filtered = _products.Where(p => vendorId == null || p.VendorId == vendorId).ToList();
            var items = filtered.Skip(skip).Take(take).ToList();
            return Task.FromResult(( (IReadOnlyList<Product>)items, filtered.Count ));
        }

        public Task<IReadOnlyList<Zentric.Domain.Products.Ports.CategoryDto>> GetCategoriesWithCountAsync(CancellationToken cancellationToken = default)
            => Task.FromResult<IReadOnlyList<Zentric.Domain.Products.Ports.CategoryDto>>(Array.Empty<Zentric.Domain.Products.Ports.CategoryDto>());

        public Task<IReadOnlyList<Product>> GetHeroProductsAsync(int count, CancellationToken cancellationToken = default)
            => Task.FromResult<IReadOnlyList<Product>>(Array.Empty<Product>());
    }

    public class FakeCustomerOrderRepositoryForPay : ICustomerOrderRepository
    {
        public List<CustomerOrder> Orders { get; } = new();

        public Task AddAsync(CustomerOrder order, CancellationToken cancellationToken = default)
        {
            Orders.Add(order);
            return Task.CompletedTask;
        }

        public Task<CustomerOrder?> GetByIdForBuyerAsync(
            Guid id, Guid buyerId, CancellationToken cancellationToken = default)
        {
            var order = Orders.FirstOrDefault(o => o.Id == id && o.BuyerId == buyerId);
            return Task.FromResult(order);
        }

        public Task<CustomerOrder?> GetByIdForVendorAsync(
            Guid id, Guid vendorId, CancellationToken cancellationToken = default)
        {
            var order = Orders.FirstOrDefault(o => o.Id == id && o.Items.Any(i => i.VendorId == vendorId));
            return Task.FromResult(order);
        }

        public Task<CustomerOrder?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default)
        {
            return Task.FromResult(Orders.FirstOrDefault(o => o.Id == id));
        }
            public Task<IReadOnlyList<CustomerOrder>> GetListAsync(
                Guid? buyerId, Guid? vendorId, OrderStatus? status, CancellationToken cancellationToken = default)
                => Task.FromResult<IReadOnlyList<CustomerOrder>>(new List<CustomerOrder>());

        public Task<IReadOnlyList<CustomerOrder>> GetExpiredOrdersAsync(DateTime threshold, CancellationToken cancellationToken = default)
        {
            var result = (IReadOnlyList<CustomerOrder>)Orders.Where(o => o.UpdatedAt < threshold).ToList();
            return Task.FromResult(result);
        }

        public Task UpdateAsync(CustomerOrder order, CancellationToken cancellationToken = default)
        {
            return Task.CompletedTask;
        }
    }

    public sealed class FakePaymentTransaction : IPaymentTransaction, IPaymentTransactionScope
    {
        public Task<IPaymentTransactionScope> LockOrderAsync(Guid orderId, Guid buyerId, string? key, CancellationToken cancellationToken) => Task.FromResult<IPaymentTransactionScope>(this);
        public PaymentReplay Replay => PaymentReplay.None;
        public Task SaveSuccessAsync(CancellationToken cancellationToken) => Task.CompletedTask;
        public int CommitCount { get; private set; }
        public Task CommitAsync(CancellationToken cancellationToken) { CommitCount++; return Task.CompletedTask; }
        public ValueTask DisposeAsync() => ValueTask.CompletedTask;
    }

    public class PayOrderCommandHandlerTests
    {
        [Fact]
        public async Task Handle_UnmarkedGateway_DoesNotCharge()
        {
            var gateway = new Moq.Mock<IPaymentGatewayService>();
            var repo = new FakeCustomerOrderRepositoryForPay();
            var buyerId = Guid.NewGuid();
            var order = new CustomerOrder(buyerId);
            order.AddItem(Guid.NewGuid(), Guid.NewGuid(), 1, new Money(50m, "COP"));
            order.Checkout();
            await repo.AddAsync(order);
            var handler = new PayOrderCommandHandler(new FakePaymentTransaction(), new FakeMediatorForPay(), repo,
                new FakeUnitOfWork(), gateway.Object, new FakePaymentReceiptRepository(), new FakeProductRepositoryForPay());
            var result = await handler.Handle(new PayOrderCommand(order.Id, buyerId), CancellationToken.None);
            Assert.True(result.IsFailure);
            gateway.Verify(x => x.ChargeAsync(Moq.It.IsAny<Guid>(), Moq.It.IsAny<Money>(), Moq.It.IsAny<CancellationToken>()), Moq.Times.Never);
        }

        [Fact]
        public async Task Handle_PersistsThePaymentReceipt_WhenApproved()
        {
            // El cobro debe quedar registrado, no solo el pedido pagado: sin
            // comprobante no hay forma de saber que se cobro ni por cuanto.
            var repo = new FakeCustomerOrderRepositoryForPay();
            var receipts = new FakePaymentReceiptRepository();
            var handler = new PayOrderCommandHandler(new FakePaymentTransaction(),
                new FakeMediatorForPay(), repo, new FakeUnitOfWork(), new ApprovingPaymentGateway(), receipts, new FakeProductRepositoryForPay());

            var buyerId = Guid.NewGuid();
            var order = new CustomerOrder(buyerId);
            order.AddItem(Guid.NewGuid(), Guid.NewGuid(), 2, new Money(50m, "COP"));
            order.Checkout();
            await repo.AddAsync(order);

            var result = await handler.Handle(new PayOrderCommand(order.Id, buyerId), CancellationToken.None);

            Assert.True(result.IsSuccess);
            var receipt = Assert.Single(receipts.Receipts);
            Assert.Equal(PaymentStatus.Approved, receipt.Status);
            Assert.Equal(order.Id, receipt.OrderId);
            Assert.Equal(new Money(100m, "COP"), receipt.Amount);
        }

        [Fact]
        public async Task Handle_PersistsDeclinedReceipt_WhenGatewayRejects()
        {
            // Aunque se rechace, queda constancia del intento de cobro.
            var repo = new FakeCustomerOrderRepositoryForPay();
            var receipts = new FakePaymentReceiptRepository();
            var handler = new PayOrderCommandHandler(new FakePaymentTransaction(),
                new FakeMediatorForPay(), repo, new FakeUnitOfWork(), new DecliningPaymentGateway(), receipts, new FakeProductRepositoryForPay());

            var buyerId = Guid.NewGuid();
            var order = new CustomerOrder(buyerId);
            order.AddItem(Guid.NewGuid(), Guid.NewGuid(), 1, new Money(50m, "COP"));
            order.Checkout();
            await repo.AddAsync(order);

            await handler.Handle(new PayOrderCommand(order.Id, buyerId), CancellationToken.None);

            var receipt = Assert.Single(receipts.Receipts);
            Assert.Equal(PaymentStatus.Declined, receipt.Status);
        }

        [Fact]
        public async Task Handle_WhenGatewayDeclines_DoesNotMarkOrderAsPaid()
        {
            // Un rechazo es un resultado previsto de negocio, no una excepcion,
            // y el pedido NO debe quedar pagado (seria un pedido cobrado sin cobrar).
            var repo = new FakeCustomerOrderRepositoryForPay();
            var uow = new FakeUnitOfWork();
            var handler = new PayOrderCommandHandler(new FakePaymentTransaction(), new FakeMediatorForPay(), repo, uow, new DecliningPaymentGateway(), new FakePaymentReceiptRepository(), new FakeProductRepositoryForPay());

            var buyerId = Guid.NewGuid();
            var order = new CustomerOrder(buyerId);
            order.AddItem(Guid.NewGuid(), Guid.NewGuid(), 1, new Money(50m, "COP"));
            order.Checkout();
            await repo.AddAsync(order);

            var result = await handler.Handle(new PayOrderCommand(order.Id, buyerId), CancellationToken.None);

            Assert.True(result.IsFailure);
            Assert.Contains("declined", result.Error);
            Assert.Equal(OrderStatus.PendingPayment, order.Status);
        }

        [Fact]
        public async Task Handle_ChargesTheOrderTotalThroughTheGateway()
        {
            // El importe cobrado debe ser el total del pedido, no una unidad ni un cero.
            var repo = new FakeCustomerOrderRepositoryForPay();
            var gateway = new ApprovingPaymentGateway();
            var handler = new PayOrderCommandHandler(new FakePaymentTransaction(), new FakeMediatorForPay(), repo, new FakeUnitOfWork(), gateway, new FakePaymentReceiptRepository(), new FakeProductRepositoryForPay());

            var buyerId = Guid.NewGuid();
            var order = new CustomerOrder(buyerId);
            order.AddItem(Guid.NewGuid(), Guid.NewGuid(), 2, new Money(50m, "COP"));
            order.Checkout();
            await repo.AddAsync(order);

            await handler.Handle(new PayOrderCommand(order.Id, buyerId), CancellationToken.None);

            Assert.Single(gateway.ChargedAmounts);
            Assert.Equal(new Money(100m, "COP"), gateway.ChargedAmounts[0]);
        }

        [Fact]
        public async Task Handle_PendingPaymentOrder_MarksAsPaid()
        {
            var repo = new FakeCustomerOrderRepositoryForPay();
            var uow = new FakeUnitOfWork();
            var handler = new PayOrderCommandHandler(new FakePaymentTransaction(), new FakeMediatorForPay(), repo, uow, new ApprovingPaymentGateway(), new FakePaymentReceiptRepository(), new FakeProductRepositoryForPay());

            var buyerId = Guid.NewGuid();
            var order = new CustomerOrder(buyerId);
            order.AddItem(Guid.NewGuid(), Guid.NewGuid(), 2, new Zentric.Domain.Products.ValueObjects.Money(50m, "COP"));
            order.Checkout(); // Moves Cart -> PendingPayment
            await repo.AddAsync(order);

            var command = new PayOrderCommand(order.Id, buyerId);
            var result = await handler.Handle(command, CancellationToken.None);

            Assert.True(result.IsSuccess);
            Assert.Equal(OrderStatus.Paid, order.Status);
            Assert.True(uow.SaveChangesCalled);
        }

        [Fact]
        public async Task Handle_OrderNotFound_ReturnsFailure()
        {
            var repo = new FakeCustomerOrderRepositoryForPay();
            var uow = new FakeUnitOfWork();
            var handler = new PayOrderCommandHandler(new FakePaymentTransaction(), new FakeMediatorForPay(), repo, uow, new ApprovingPaymentGateway(), new FakePaymentReceiptRepository(), new FakeProductRepositoryForPay());

            var command = new PayOrderCommand(Guid.NewGuid(), Guid.NewGuid());
            var result = await handler.Handle(command, CancellationToken.None);

            Assert.True(result.IsFailure);
            Assert.Contains("not found", result.Error);
        }

        [Fact]
        public async Task Handle_ForeignBuyer_CannotPayAnotherBuyersOrder()
        {
            // Sin el filtro por comprador, cualquier Buyer podia disparar
            // el cobro de un pedido ajeno con solo conocer su GUID. El intento
            // debe responder igual que un pedido inexistente ("not found"), el
            // pedido debe seguir sin pagar y la pasarela sin ser invocada.
            var repo = new FakeCustomerOrderRepositoryForPay();
            var uow = new FakeUnitOfWork();
            var gateway = new ApprovingPaymentGateway();
            var handler = new PayOrderCommandHandler(new FakePaymentTransaction(), new FakeMediatorForPay(), repo, uow, gateway, new FakePaymentReceiptRepository(), new FakeProductRepositoryForPay());

            var ownerId = Guid.NewGuid();
            var order = new CustomerOrder(ownerId);
            order.AddItem(Guid.NewGuid(), Guid.NewGuid(), 1, new Money(50m, "COP"));
            order.Checkout();
            await repo.AddAsync(order);

            var result = await handler.Handle(new PayOrderCommand(order.Id, Guid.NewGuid()), CancellationToken.None);

            Assert.True(result.IsFailure);
            Assert.Contains("not found", result.Error);
            Assert.Equal(OrderStatus.PendingPayment, order.Status);
            Assert.Empty(gateway.ChargedAmounts);
            Assert.False(uow.SaveChangesCalled);
        }

        [Fact]
        public async Task Handle_WhenEmailSenderConfigured_GeneratesInvoiceAndSendsEmail()
        {
            var repo = new FakeCustomerOrderRepositoryForPay();
            var emailSender = new Moq.Mock<Zentric.Domain.Users.Ports.IEmailSender>();
            var handler = new PayOrderCommandHandler(new FakePaymentTransaction(),
                new FakeMediatorForPay(),
                repo,
                new FakeUnitOfWork(),
                new ApprovingPaymentGateway(),
                new FakePaymentReceiptRepository(),
                new FakeProductRepositoryForPay(),
                emailSender: emailSender.Object);

            var buyerId = Guid.NewGuid();
            var order = new CustomerOrder(buyerId);
            order.AddItem(Guid.NewGuid(), Guid.NewGuid(), 1, new Money(50m, "COP"));
            order.Checkout();
            await repo.AddAsync(order);

            var result = await handler.Handle(new PayOrderCommand(order.Id, buyerId), CancellationToken.None);

            Assert.True(result.IsSuccess);
            emailSender.Verify(
                s => s.SendInvoiceEmailAsync(
                    Moq.It.IsAny<string>(),
                    Moq.It.IsAny<string>(),
                    Moq.It.IsAny<string>(),
                    Moq.It.IsAny<byte[]>(),
                    Moq.It.IsAny<string>(),
                    Moq.It.IsAny<CancellationToken>()),
                Moq.Times.Once);
        }

        private sealed class NullReasonDecliningGateway : ISimulatedPaymentGateway
        {
            public Task<PaymentResult> ChargeAsync(
                Guid orderId, Money amount, CancellationToken cancellationToken = default)
                => Task.FromResult(new PaymentResult { Approved = false, DeclineReason = null });
        }

        private sealed class FailingInvoiceMediator : IMediator
        {
            public Task<TResponse> Send<TResponse>(IRequest<TResponse> request, CancellationToken cancellationToken = default)
            {
                if (request is GenerateInvoicesCommand)
                {
                    return Task.FromResult((TResponse)(object)Result<bool>.Failure("tax service unavailable"));
                }

                return Task.FromResult(default(TResponse)!);
            }

            public Task Publish(object notification, CancellationToken cancellationToken = default)
                => Task.CompletedTask;
        }

        /// <summary>
        /// Objetivo: Verificar que cuando la pasarela rechaza el pago sin DeclineReason (null),
        /// se persiste un comprobante Declined y el mensaje de error omite el sufijo "Reason:".
        /// Entradas: Pedido en PendingPayment y pasarela con Approved=false y DeclineReason=null.
        /// Aserciones: Result.IsFailure, ErrorKind.Validation, mensaje exacto sin "Reason:" y receipt Declined.
        /// </summary>
        [Fact(DisplayName = "1. Pago rechazado sin motivo omite sufijo Reason y guarda comprobante Declined")]
        public async Task Handle_WhenGatewayDeclinesWithoutReason_OmitsReasonAndPersistsDeclinedReceipt()
        {
            var repo = new FakeCustomerOrderRepositoryForPay();
            var receipts = new FakePaymentReceiptRepository();
            var uow = new FakeUnitOfWork();
            var handler = new PayOrderCommandHandler(new FakePaymentTransaction(),
                new FakeMediatorForPay(), repo, uow, new NullReasonDecliningGateway(), receipts, new FakeProductRepositoryForPay());

            var buyerId = Guid.NewGuid();
            var order = new CustomerOrder(buyerId);
            order.AddItem(Guid.NewGuid(), Guid.NewGuid(), 1, new Money(50_000m, "COP"));
            order.Checkout();
            await repo.AddAsync(order);

            var result = await handler.Handle(new PayOrderCommand(order.Id, buyerId), CancellationToken.None);

            Assert.True(result.IsFailure);
            Assert.Equal(ErrorKind.Validation, result.ErrorKind);
            Assert.Equal($"Payment was declined for order {order.Id}.", result.Error);
            var receipt = Assert.Single(receipts.Receipts);
            Assert.Equal(PaymentStatus.Declined, receipt.Status);
            Assert.Equal(OrderStatus.PendingPayment, order.Status);
            Assert.True(uow.SaveChangesCalled);
        }

        /// <summary>
        /// Objetivo: Validar que si el pedido no está en estado PendingPayment (ej. Cart),
        /// el pago se rechaza antes de llamar a la pasarela.
        /// Entradas: Pedido en estado Cart y pasarela aprobadora.
        /// Aserciones: conflicto y sin guardar cambios de pago exitoso.
        /// </summary>
        [Fact(DisplayName = "Payment for a cart returns conflict")]
        public async Task Handle_OrderInCartState_CatchesInvalidOperationAsFailure()
        {
            var repo = new FakeCustomerOrderRepositoryForPay();
            var receipts = new FakePaymentReceiptRepository();
            var uow = new FakeUnitOfWork();
            var handler = new PayOrderCommandHandler(new FakePaymentTransaction(),
                new FakeMediatorForPay(), repo, uow, new ApprovingPaymentGateway(), receipts, new FakeProductRepositoryForPay());

            var buyerId = Guid.NewGuid();
            var order = new CustomerOrder(buyerId);
            order.AddItem(Guid.NewGuid(), Guid.NewGuid(), 1, new Money(20_000m, "COP"));
            await repo.AddAsync(order);

            var result = await handler.Handle(new PayOrderCommand(order.Id, buyerId), CancellationToken.None);

            Assert.True(result.IsFailure);
            Assert.Equal(ErrorKind.Conflict, result.ErrorKind);
            Assert.Contains("pending payment", result.Error);
            Assert.False(uow.SaveChangesCalled);
        }

        /// <summary>
        /// Objetivo: Verificar que si GenerateInvoicesCommand falla tras el pago,
        /// PayOrderCommandHandler retorna Result.Failure indicando el fallo de facturación.
        /// Entradas: Pedido válido en PendingPayment y mediador que falla GenerateInvoicesCommand.
        /// Aserciones: Result.IsFailure con el prefijo esperado y el pedido marcado como Paid.
        /// </summary>
        [Fact(DisplayName = "3. Fallo al generar facturas tras el cobro retorna Failure descriptivo")]
        public async Task Handle_WhenInvoiceGenerationFails_ReturnsFailureWithReason()
        {
            var repo = new FakeCustomerOrderRepositoryForPay();
            var receipts = new FakePaymentReceiptRepository();
            var emailSender = new Moq.Mock<Zentric.Domain.Users.Ports.IEmailSender>();
            var transaction = new FakePaymentTransaction();
            var handler = new PayOrderCommandHandler(transaction,
                new FailingInvoiceMediator(),
                repo,
                new FakeUnitOfWork(),
                new ApprovingPaymentGateway(),
                receipts,
                new FakeProductRepositoryForPay(),
                emailSender: emailSender.Object);

            var buyerId = Guid.NewGuid();
            var order = new CustomerOrder(buyerId);
            order.AddItem(Guid.NewGuid(), Guid.NewGuid(), 1, new Money(80_000m, "COP"));
            order.Checkout();
            await repo.AddAsync(order);

            var result = await handler.Handle(new PayOrderCommand(order.Id, buyerId), CancellationToken.None);

            Assert.True(result.IsFailure);
            Assert.Equal(ErrorKind.Validation, result.ErrorKind);
            Assert.Equal(0, transaction.CommitCount);
            Assert.Equal("Invoice generation failed; simulated payment was not committed: tax service unavailable", result.Error);
            Assert.Equal(OrderStatus.Paid, order.Status);
            emailSender.Verify(
                s => s.SendInvoiceEmailAsync(
                    Moq.It.IsAny<string>(),
                    Moq.It.IsAny<string>(),
                    Moq.It.IsAny<string>(),
                    Moq.It.IsAny<byte[]>(),
                    Moq.It.IsAny<string>(),
                    Moq.It.IsAny<CancellationToken>()),
                Moq.Times.Never);
        }

        /// <summary>
        /// Objetivo: Comprobar que al pagar productos digitales se registra DigitalDeliveryRecord (con SKU real
        /// o fallback "UNKNOWN"), se usa el contacto real del UserRepository y la URL base de IConfiguration.
        /// Entradas: Pedido con producto digital con enlace de descarga, IUserRepository y IConfiguration.
        /// Aserciones: Result.IsSuccess, registro digital añadido, y correo de entrega enviado con datos reales.
        /// </summary>
        [Fact(DisplayName = "4. Pago de producto digital registra entrega, usa contacto del usuario y URL configurada")]
        public async Task Handle_DigitalProductWithUserAndConfig_RecordsDeliveryAndSendsEmails()
        {
            var vendorId = Guid.NewGuid();
            var digitalProduct = new Product(
                "Curso C#",
                "Material digital",
                new Money(120_000m, "COP"),
                vendorId,
                ProductType.Digital,
                new List<(string Sku, IEnumerable<VariantAttribute> Attributes)>
                {
                    ("DIG-01", new List<VariantAttribute> { new("Formato", "PDF") })
                },
                digitalDownloadUrl: "https://cdn.zentric.co/curso.pdf");
            var variantId = digitalProduct.Variants.Single().Id;

            var repo = new FakeCustomerOrderRepositoryForPay();
            var userRepo = new Moq.Mock<Zentric.Domain.Users.Ports.IUserRepository>();
            var buyerUser = new Zentric.Domain.Users.User(
                "102030",
                new Zentric.Domain.Users.ValueObjects.FullName("Laura", "Gomez"),
                new Zentric.Domain.Users.ValueObjects.Email("laura@zentric.co"),
                "hash",
                Zentric.Domain.Users.Enums.UserRole.Buyer);
            userRepo.Setup(u => u.GetByIdAsync(buyerUser.Id)).ReturnsAsync(buyerUser);

            var configMock = new Moq.Mock<Microsoft.Extensions.Configuration.IConfiguration>();
            configMock.Setup(c => c["Frontend:BaseUrl"]).Returns("https://app.zentric.co/");

            var emailSender = new Moq.Mock<Zentric.Domain.Users.Ports.IEmailSender>();

            var handler = new PayOrderCommandHandler(new FakePaymentTransaction(),
                new FakeMediatorForPay(),
                repo,
                new FakeUnitOfWork(),
                new ApprovingPaymentGateway(),
                new FakePaymentReceiptRepository(),
                new FakeProductRepositoryForPay(digitalProduct: digitalProduct),
                userRepo.Object,
                emailSender.Object,
                configMock.Object);

            var order = new CustomerOrder(buyerUser.Id);
            order.AddItem(variantId, vendorId, 1, new Money(120_000m, "COP"));
            order.Checkout();
            await repo.AddAsync(order);

            var result = await handler.Handle(new PayOrderCommand(order.Id, buyerUser.Id), CancellationToken.None);

            Assert.True(result.IsSuccess);
            var delivery = Assert.Single(order.DigitalDeliveries);
            Assert.Equal("DIG-01", delivery.VariantSku);
            Assert.Equal("Curso C#", delivery.ProductName);
            Assert.NotNull(order.Items.Single().DeliveredAt);

            var expectedOrderCode = order.Id.ToString()[..8].ToUpperInvariant();
            var expectedInvoiceUrl = $"https://app.zentric.co/buyer/orders/{order.Id}";
            var expectedOrderId = order.Id.ToString();

            emailSender.Verify(
                s => s.SendInvoiceEmailAsync(
                    "laura@zentric.co",
                    "Laura Gomez",
                    expectedOrderCode,
                    It.IsAny<byte[]>(),
                    expectedInvoiceUrl,
                    It.IsAny<CancellationToken>()),
                Times.Once);

            emailSender.Verify(
                s => s.SendDigitalDeliveryEmailAsync(
                    "laura@zentric.co",
                    "Laura Gomez",
                    "Curso C#",
                    "https://cdn.zentric.co/curso.pdf",
                    expectedOrderId,
                    It.IsAny<CancellationToken>()),
                Times.Once);
        }

        /// <summary>
        /// Objetivo: Validar el fallback de SKU "UNKNOWN" cuando GetByVariantIdAsync retorna un producto digital
        /// cuya colección Variants no contiene la variante buscada, y el fallback de contacto cuando User es null.
        /// Entradas: Producto digital sin variantes encontrado por IProductRepository mock y IUserRepository retornando null.
        /// Aserciones: Result.IsSuccess, DigitalDeliveryRecord con Sku == "UNKNOWN" y correo enviado a buyer-{id}@zentric.local.
        /// </summary>
        [Fact(DisplayName = "5. Producto digital sin variante coincidente usa SKU UNKNOWN y contacto fallback")]
        public async Task Handle_DigitalProductMissingVariantAndMissingUser_UsesFallbacks()
        {
            var vendorId = Guid.NewGuid();
            var digitalWithoutVariants = new Product(
                "Ebook",
                "PDF",
                new Money(30_000m, "COP"),
                vendorId,
                ProductType.Digital);
            var orphanVariantId = Guid.NewGuid();

            var productRepo = new Moq.Mock<IProductRepository>();
            productRepo.Setup(r => r.GetByVariantIdAsync(orphanVariantId, Moq.It.IsAny<CancellationToken>()))
                .ReturnsAsync(digitalWithoutVariants);

            var userRepo = new Moq.Mock<Zentric.Domain.Users.Ports.IUserRepository>();
            userRepo.Setup(u => u.GetByIdAsync(Moq.It.IsAny<Guid>())).ReturnsAsync((Zentric.Domain.Users.User?)null);

            var emailSender = new Moq.Mock<Zentric.Domain.Users.Ports.IEmailSender>();
            var repo = new FakeCustomerOrderRepositoryForPay();
            var buyerId = Guid.NewGuid();
            var order = new CustomerOrder(buyerId);
            order.AddItem(orphanVariantId, vendorId, 1, new Money(30_000m, "COP"));
            order.Checkout();
            await repo.AddAsync(order);

            var handler = new PayOrderCommandHandler(new FakePaymentTransaction(),
                new FakeMediatorForPay(),
                repo,
                new FakeUnitOfWork(),
                new ApprovingPaymentGateway(),
                new FakePaymentReceiptRepository(),
                productRepo.Object,
                userRepo.Object,
                emailSender.Object);

            var result = await handler.Handle(new PayOrderCommand(order.Id, buyerId), CancellationToken.None);

            Assert.True(result.IsSuccess);
            var delivery = Assert.Single(order.DigitalDeliveries);
            Assert.Equal("UNKNOWN", delivery.VariantSku);

            var expectedOrderId = order.Id.ToString();
            var expectedFallbackEmail = $"buyer-{buyerId}@zentric.local";
            emailSender.Verify(
                s => s.SendDigitalDeliveryEmailAsync(
                    expectedFallbackEmail,
                    "Comprador",
                    "Ebook",
                    null,
                    expectedOrderId,
                    It.IsAny<CancellationToken>()),
                Times.Once);
        }

        /// <summary>
        /// Objetivo: Verificar que fallos en SendInvoiceEmailAsync y SendDigitalDeliveryEmailAsync son no fatales,
        /// se registran en el ILogger sin revertir ni hacer fallar el comando de pago.
        /// Entradas: IEmailSender que lanza excepciones en ambos métodos y ILogger mockeado.
        /// Aserciones: Result.IsSuccess(true), pedido en Paid, y logger invocado con LogLevel.Error dos veces.
        /// </summary>
        [Fact(DisplayName = "6. Fallos en envío de correos de factura y entrega digital son no fatales y se registran")]
        public async Task Handle_WhenEmailSendingThrows_LogsErrorsWithoutFailingPayment()
        {
            var vendorId = Guid.NewGuid();
            var digitalProduct = new Product(
                "Licencia",
                "Software",
                new Money(90_000m, "COP"),
                vendorId,
                ProductType.Digital,
                new List<(string Sku, IEnumerable<VariantAttribute> Attributes)>
                {
                    ("LIC-1", new List<VariantAttribute> { new("Tipo", "Anual") })
                });
            var variantId = digitalProduct.Variants.Single().Id;

            var emailSender = new Moq.Mock<Zentric.Domain.Users.Ports.IEmailSender>();
            emailSender
                .Setup(s => s.SendInvoiceEmailAsync(
                    Moq.It.IsAny<string>(), Moq.It.IsAny<string>(), Moq.It.IsAny<string>(),
                    Moq.It.IsAny<byte[]>(), Moq.It.IsAny<string>(), Moq.It.IsAny<CancellationToken>()))
                .ThrowsAsync(new InvalidOperationException("SMTP invoice error"));
            emailSender
                .Setup(s => s.SendDigitalDeliveryEmailAsync(
                    Moq.It.IsAny<string>(), Moq.It.IsAny<string>(), Moq.It.IsAny<string>(),
                    Moq.It.IsAny<string?>(), Moq.It.IsAny<string>(), Moq.It.IsAny<CancellationToken>()))
                .ThrowsAsync(new InvalidOperationException("SMTP digital error"));

            var logger = new Moq.Mock<Microsoft.Extensions.Logging.ILogger<PayOrderCommandHandler>>();
            var repo = new FakeCustomerOrderRepositoryForPay();
            var buyerId = Guid.NewGuid();
            var order = new CustomerOrder(buyerId);
            order.AddItem(variantId, vendorId, 1, new Money(90_000m, "COP"));
            order.Checkout();
            await repo.AddAsync(order);

            var handler = new PayOrderCommandHandler(new FakePaymentTransaction(),
                new FakeMediatorForPay(),
                repo,
                new FakeUnitOfWork(),
                new ApprovingPaymentGateway(),
                new FakePaymentReceiptRepository(),
                new FakeProductRepositoryForPay(digitalProduct: digitalProduct),
                emailSender: emailSender.Object,
                logger: logger.Object);

            var result = await handler.Handle(new PayOrderCommand(order.Id, buyerId), CancellationToken.None);

            Assert.True(result.IsSuccess);
            Assert.Equal(OrderStatus.Paid, order.Status);
            logger.Verify(
                l => l.Log(
                    Microsoft.Extensions.Logging.LogLevel.Error,
                    Moq.It.IsAny<Microsoft.Extensions.Logging.EventId>(),
                    Moq.It.IsAny<Moq.It.IsAnyType>(),
                    Moq.It.IsAny<Exception>(),
                    Moq.It.IsAny<Func<Moq.It.IsAnyType, Exception?, string>>()),
                Moq.Times.Exactly(2));
        }
    }
}
