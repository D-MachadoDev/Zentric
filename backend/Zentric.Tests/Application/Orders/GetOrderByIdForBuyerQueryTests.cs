using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using Moq;
using Xunit;
using Zentric.Application.Common.Models;
using Zentric.Application.Orders.Queries;
using Zentric.Domain.Inventories.Ports;
using Zentric.Domain.Orders;
using Zentric.Domain.Orders.Enums;
using Zentric.Domain.Orders.Ports;
using Zentric.Domain.Products;
using Zentric.Domain.Products.Enums;
using Zentric.Domain.Products.Ports;
using Zentric.Domain.Products.ValueObjects;
using Zentric.Domain.Users;
using Zentric.Domain.Users.Enums;
using Zentric.Domain.Users.Ports;
using Zentric.Domain.Users.ValueObjects;

namespace Zentric.Tests.Application.Orders
{
    /// <summary>
    /// Aislamiento por comprador (ZENTRIC.md Dominio 2: el comprador nunca
    /// administra informacion de otros compradores).
    /// </summary>
    public class GetOrderByIdForBuyerQueryTests
    {
        private sealed class ScopedOrderRepository : ICustomerOrderRepository
        {
            public List<CustomerOrder> Orders { get; } = new();

            public Task<CustomerOrder?> GetByIdForBuyerAsync(
                Guid id, Guid buyerId, CancellationToken cancellationToken = default)
                => Task.FromResult(Orders.FirstOrDefault(o => o.Id == id && o.BuyerId == buyerId));

            public Task<CustomerOrder?> GetByIdForVendorAsync(
                Guid id, Guid vendorId, CancellationToken cancellationToken = default)
                => Task.FromResult(Orders.FirstOrDefault(o => o.Id == id && o.Items.Any(i => i.VendorId == vendorId)));

            public Task<CustomerOrder?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default)
                => Task.FromResult(Orders.FirstOrDefault(o => o.Id == id));
            public Task<IReadOnlyList<CustomerOrder>> GetListAsync(
                Guid? buyerId, Guid? vendorId, OrderStatus? status, CancellationToken cancellationToken = default)
                => Task.FromResult<IReadOnlyList<CustomerOrder>>(new List<CustomerOrder>());

            public Task<IReadOnlyList<CustomerOrder>> GetExpiredOrdersAsync(
                DateTime threshold, CancellationToken cancellationToken = default)
                => Task.FromResult<IReadOnlyList<CustomerOrder>>(new List<CustomerOrder>());

            public Task AddAsync(CustomerOrder order, CancellationToken cancellationToken = default)
            {
                Orders.Add(order);
                return Task.CompletedTask;
            }

            public Task UpdateAsync(CustomerOrder order, CancellationToken cancellationToken = default)
                => Task.CompletedTask;
        }

        private static CustomerOrder OrderFor(Guid buyerId)
        {
            var order = new CustomerOrder(buyerId);
            order.AddItem(Guid.NewGuid(), Guid.NewGuid(), 1, new Money(10m, "COP"));
            return order;
        }

        [Fact]
        public async Task Handle_OwnOrder_ReturnsIt()
        {
            var repo = new ScopedOrderRepository();
            var buyer = Guid.NewGuid();
            var order = OrderFor(buyer);
            repo.Orders.Add(order);
            var handler = new GetOrderByIdForBuyerQueryHandler(repo);

            var result = await handler.Handle(
                new GetOrderByIdForBuyerQuery(order.Id, buyer), CancellationToken.None);

            Assert.True(result.IsSuccess);
            Assert.Equal(order.Id, result.Value.Id);
        }

        [Fact]
        public async Task Handle_AnotherBuyersOrder_ReturnsNotFound()
        {
            // El caso que motiva el lote: no basta con que el pedido exista.
            var repo = new ScopedOrderRepository();
            var owner = Guid.NewGuid();
            var intruder = Guid.NewGuid();
            var order = OrderFor(owner);
            repo.Orders.Add(order);
            var handler = new GetOrderByIdForBuyerQueryHandler(repo);

            var result = await handler.Handle(
                new GetOrderByIdForBuyerQuery(order.Id, intruder), CancellationToken.None);

            Assert.True(result.IsFailure);
        }

        [Fact]
        public async Task Handle_AnotherBuyersOrder_UsesTheSameMessageAsMissing()
        {
            // Distinguir "no existe" de "no es tuyo" permitiria enumerar GUIDs.
            var repo = new ScopedOrderRepository();
            var owner = Guid.NewGuid();
            var order = OrderFor(owner);
            repo.Orders.Add(order);
            var handler = new GetOrderByIdForBuyerQueryHandler(repo);

            var ajeno = await handler.Handle(
                new GetOrderByIdForBuyerQuery(order.Id, Guid.NewGuid()), CancellationToken.None);
            var inexistente = await handler.Handle(
                new GetOrderByIdForBuyerQuery(Guid.NewGuid(), Guid.NewGuid()), CancellationToken.None);

            Assert.Equal(ajeno.Error, inexistente.Error);
        }

        [Fact]
        public async Task Handle_EmptyGuidBuyer_DoesNotMatch()
        {
            var repo = new ScopedOrderRepository();
            var order = OrderFor(Guid.NewGuid());
            repo.Orders.Add(order);
            var handler = new GetOrderByIdForBuyerQueryHandler(repo);

            var result = await handler.Handle(
                new GetOrderByIdForBuyerQuery(order.Id, Guid.Empty), CancellationToken.None);

            Assert.True(result.IsFailure);
        }

        private static void SetCheckoutStartedAt(CustomerOrder order, DateTime startedAt)
        {
            var prop = typeof(CustomerOrder).GetProperty(nameof(CustomerOrder.CheckoutStartedAt), BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic);
            prop!.SetValue(order, startedAt);
        }

        private static Product CreatePhysicalProduct(Guid vendorId, string name, string sku, string? imageUrl = "https://img.zentric.co/item.jpg")
            => new(
                name,
                "Descripción",
                new Money(50_000m, "COP"),
                vendorId,
                ProductType.Physical,
                new List<(string Sku, IEnumerable<VariantAttribute> Attributes)>
                {
                    (sku, new List<VariantAttribute> { new("Color", "Negro") })
                },
                imageUrl: imageUrl);

        private static User CreateSellerUser(string name)
            => new("NIT-900", new FullName(name), new Email("seller@zentric.co"), "hash", UserRole.Seller);

        /// <summary>
        /// Objetivo: Verificar que GetOrderByIdForBuyerQueryHandler enriquece líneas con producto y vendedor,
        /// calcula CanStillPay=true en PendingPayment vigente y CanStillPay=false en PendingPayment expirado.
        /// Entradas: Pedido PendingPayment vigente vs pedido PendingPayment expirado (CheckoutStartedAt hace 20 min).
        /// Aserciones: Result.IsSuccess, metadatos enriquecidos (ProductName, Sku, ImageUrl, VendorName) y CanStillPay exacto.
        /// </summary>
        [Fact(DisplayName = "1. GetOrderByIdForBuyer enriquece ítems y calcula CanStillPay según vigencia de 15 minutos")]
        public async Task GetOrderByIdForBuyer_EnrichesItemsAndComputesCanStillPay()
        {
            var buyerId = Guid.NewGuid();
            var seller = CreateSellerUser("Tienda Alfa");
            var product = CreatePhysicalProduct(seller.Id, "Teclado Mecánico", "TEC-01");
            var variantId = product.Variants.Single().Id;

            var activeOrder = new CustomerOrder(buyerId);
            activeOrder.AddItem(variantId, seller.Id, 1, new Money(50_000m, "COP"));
            activeOrder.Checkout();

            var expiredOrder = new CustomerOrder(buyerId);
            expiredOrder.AddItem(variantId, seller.Id, 1, new Money(50_000m, "COP"));
            expiredOrder.Checkout();
            SetCheckoutStartedAt(expiredOrder, DateTime.UtcNow.AddMinutes(-20));

            var orderRepo = new ScopedOrderRepository();
            orderRepo.Orders.Add(activeOrder);
            orderRepo.Orders.Add(expiredOrder);

            var productRepo = new Mock<IProductRepository>();
            productRepo.Setup(r => r.GetByVariantIdAsync(variantId, It.IsAny<CancellationToken>())).ReturnsAsync(product);

            var userRepo = new Mock<IUserRepository>();
            userRepo.Setup(r => r.GetByIdAsync(seller.Id)).ReturnsAsync(seller);

            var handler = new GetOrderByIdForBuyerQueryHandler(orderRepo, productRepo.Object, userRepo.Object);

            var activeResult = await handler.Handle(new GetOrderByIdForBuyerQuery(activeOrder.Id, buyerId), CancellationToken.None);
            var expiredResult = await handler.Handle(new GetOrderByIdForBuyerQuery(expiredOrder.Id, buyerId), CancellationToken.None);

            Assert.True(activeResult.IsSuccess);
            Assert.True(activeResult.Value.CanStillPay);
            var item = Assert.Single(activeResult.Value.Items);
            Assert.Equal("Teclado Mecánico", item.ProductName);
            Assert.Equal("TEC-01", item.Sku);
            Assert.Equal("https://img.zentric.co/item.jpg", item.ImageUrl);
            Assert.Equal(seller.FullName.Value, item.VendorName);
            Assert.Equal(product.Id, item.ProductId);

            Assert.True(expiredResult.IsSuccess);
            Assert.False(expiredResult.Value.CanStillPay);
        }

        /// <summary>
        /// Objetivo: Verificar que GetOrderByIdQueryHandler retorna NotFound cuando el pedido no existe
        /// y retorna OrderDto enriquecido cuando existe.
        /// Entradas: Id inexistente vs pedido existente con repositorios de producto y usuario.
        /// Aserciones: ErrorKind.NotFound cuando falta y Result.IsSuccess con ítems enriquecidos cuando existe.
        /// </summary>
        [Fact(DisplayName = "2. GetOrderByIdQuery retorna NotFound si no existe y DTO enriquecido si existe")]
        public async Task GetOrderByIdQuery_MissingReturnsNotFound_ExistingReturnsEnrichedDto()
        {
            var orderRepo = new ScopedOrderRepository();
            var seller = CreateSellerUser("Tienda Beta");
            var product = CreatePhysicalProduct(seller.Id, "Mouse Pro", "MOU-99");
            var variantId = product.Variants.Single().Id;

            var order = new CustomerOrder(Guid.NewGuid());
            order.AddItem(variantId, seller.Id, 2, new Money(40_000m, "COP"));
            order.Checkout();
            orderRepo.Orders.Add(order);

            var productRepo = new Mock<IProductRepository>();
            productRepo.Setup(r => r.GetByVariantIdAsync(variantId, It.IsAny<CancellationToken>())).ReturnsAsync(product);
            var userRepo = new Mock<IUserRepository>();
            userRepo.Setup(r => r.GetByIdAsync(seller.Id)).ReturnsAsync(seller);

            var handler = new GetOrderByIdQueryHandler(orderRepo, productRepo.Object, userRepo.Object);

            var missing = await handler.Handle(new GetOrderByIdQuery(Guid.NewGuid()), CancellationToken.None);
            var found = await handler.Handle(new GetOrderByIdQuery(order.Id), CancellationToken.None);

            Assert.True(missing.IsFailure);
            Assert.Equal(ErrorKind.NotFound, missing.ErrorKind);
            Assert.True(found.IsSuccess);
            Assert.Equal(order.Id, found.Value.Id);
            Assert.Equal(80_000m, found.Value.TotalAmount);
            Assert.Equal("Mouse Pro", Assert.Single(found.Value.Items).ProductName);
        }

        /// <summary>
        /// Objetivo: Verificar que GetOrdersQueryHandler para Buyer filtra pedidos PendingPayment expirados
        /// cuando IInventoryRepository está inyectado y los conserva con CanStillPay=false cuando es null.
        /// Entradas: 1 PendingPayment expirado y 1 PendingPayment vigente del mismo comprador.
        /// Aserciones: Con inventoryRepo != null solo retorna el vigente; con inventoryRepo == null retorna ambos.
        /// </summary>
        [Fact(DisplayName = "3. GetOrdersQuery para Buyer filtra PendingPayment expirados solo cuando hay IInventoryRepository")]
        public async Task GetOrdersQuery_BuyerExpiredPendingPayment_FilteredOnlyWhenInventoryRepoPresent()
        {
            var buyerId = Guid.NewGuid();
            var validOrder = OrderFor(buyerId);
            validOrder.Checkout();

            var expiredOrder = OrderFor(buyerId);
            expiredOrder.Checkout();
            SetCheckoutStartedAt(expiredOrder, DateTime.UtcNow.AddMinutes(-20));

            var orderRepo = new Mock<ICustomerOrderRepository>();
            orderRepo
                .Setup(r => r.GetListAsync(buyerId, null, OrderStatus.PendingPayment, It.IsAny<CancellationToken>()))
                .ReturnsAsync(new List<CustomerOrder> { validOrder, expiredOrder });

            var invRepo = new Mock<IInventoryRepository>();
            var handlerWithInv = new GetOrdersQueryHandler(orderRepo.Object, null, null, invRepo.Object);
            var handlerWithoutInv = new GetOrdersQueryHandler(orderRepo.Object, null, null, null);

            var filteredRes = await handlerWithInv.Handle(
                new GetOrdersQuery(buyerId, UserRole.Buyer, OrderStatus.PendingPayment), CancellationToken.None);
            var unfilteredRes = await handlerWithoutInv.Handle(
                new GetOrdersQuery(buyerId, UserRole.Buyer, OrderStatus.PendingPayment), CancellationToken.None);

            Assert.True(filteredRes.IsSuccess);
            var onlyValid = Assert.Single(filteredRes.Value.Items);
            Assert.Equal(validOrder.Id, onlyValid.Id);
            Assert.True(onlyValid.CanStillPay);

            Assert.True(unfilteredRes.IsSuccess);
            Assert.Equal(2, unfilteredRes.Value.Items.Count);
            Assert.False(unfilteredRes.Value.Items.Single(x => x.Id == expiredOrder.Id).CanStillPay);
        }

        /// <summary>
        /// Objetivo: Verificar que GetOrdersQueryHandler para Seller oculta BuyerId, filtra únicamente sus líneas,
        /// calcula su subtotal en TotalAmount y usa caché de producto/vendedor sin consultas redundantes.
        /// Entradas: Pedido con 2 líneas del vendedor (una con producto en repo y otra con producto ausente) y 1 de otro vendedor.
        /// Aserciones: BuyerId == null, ItemCount == 2, TotalAmount == subtotal del vendedor, fallback "Producto" en faltante, y caché hits.
        /// </summary>
        [Fact(DisplayName = "4. GetOrdersQuery para Seller aísla líneas propias, oculta BuyerId, usa caché y fallback Producto")]
        public async Task GetOrdersQuery_SellerIsolatesOwnLinesUsesCachesAndMissingProductFallback()
        {
            var sellerA = CreateSellerUser("Vendedor Alfa");
            var sellerBId = Guid.NewGuid();
            var prodA = CreatePhysicalProduct(sellerA.Id, "Silla Gamer", "SIL-1");
            var variantA = prodA.Variants.Single().Id;
            var missingVariant = Guid.NewGuid();
            var otherVariant = Guid.NewGuid();

            var order1 = new CustomerOrder(Guid.NewGuid());
            order1.AddItem(variantA, sellerA.Id, 2, new Money(50_000m, "COP"));
            order1.AddItem(missingVariant, sellerA.Id, 1, new Money(15_000m, "COP"));
            order1.AddItem(otherVariant, sellerBId, 3, new Money(100_000m, "COP"));
            order1.Checkout();

            var order2 = new CustomerOrder(Guid.NewGuid());
            order2.AddItem(variantA, sellerA.Id, 1, new Money(50_000m, "COP"));
            order2.Checkout();

            var orderRepo = new Mock<ICustomerOrderRepository>();
            orderRepo
                .Setup(r => r.GetListAsync(null, sellerA.Id, null, It.IsAny<CancellationToken>()))
                .ReturnsAsync(new List<CustomerOrder> { order1, order2 });

            var productRepo = new Mock<IProductRepository>();
            productRepo.Setup(r => r.GetByVariantIdAsync(variantA, It.IsAny<CancellationToken>())).ReturnsAsync(prodA);
            productRepo.Setup(r => r.GetByVariantIdAsync(missingVariant, It.IsAny<CancellationToken>())).ReturnsAsync((Product?)null);

            var userRepo = new Mock<IUserRepository>();
            userRepo.Setup(r => r.GetByIdAsync(sellerA.Id)).ReturnsAsync(sellerA);

            var handler = new GetOrdersQueryHandler(orderRepo.Object, productRepo.Object, userRepo.Object);
            var result = await handler.Handle(new GetOrdersQuery(sellerA.Id, UserRole.Seller, null), CancellationToken.None);

            Assert.True(result.IsSuccess);
            Assert.Equal(2, result.Value.TotalItems);

            var firstDto = result.Value.Items[0];
            Assert.Null(firstDto.BuyerId);
            Assert.Equal(2, firstDto.ItemCount);
            Assert.Equal(115_000m, firstDto.TotalAmount);
            Assert.Contains(firstDto.Items, i => i.ProductName == "Silla Gamer");
            Assert.Contains(firstDto.Items, i => i.ProductName == "Producto" && i.ProductId == null);

            productRepo.Verify(r => r.GetByVariantIdAsync(variantA, It.IsAny<CancellationToken>()), Times.Once);
            userRepo.Verify(r => r.GetByIdAsync(sellerA.Id), Times.Once);
        }

        /// <summary>
        /// Objetivo: Verificar que GetOrdersQueryHandler para roles operativos (Administrator/Supervisor/LogisticsOperator)
        /// consulta sin filtro de dueño, expone BuyerId y pagina los resultados correctamente.
        /// Entradas: 3 pedidos con paginación Page=1, Size=2 como Administrator.
        /// Aserciones: GetListAsync llamado con buyerId=null y vendorId=null, TotalItems=3, 1 elemento en página 1, BuyerId presente.
        /// </summary>
        [Fact(DisplayName = "5. GetOrdersQuery para rol operativo expone BuyerId sin filtro de dueño y pagina")]
        public async Task GetOrdersQuery_AdminRole_NoOwnerFilterAndPaginates()
        {
            var orders = new List<CustomerOrder>
            {
                OrderFor(Guid.NewGuid()),
                OrderFor(Guid.NewGuid()),
                OrderFor(Guid.NewGuid())
            };

            var orderRepo = new Mock<ICustomerOrderRepository>();
            orderRepo
                .Setup(r => r.GetListAsync(null, null, null, It.IsAny<CancellationToken>()))
                .ReturnsAsync(orders);

            var handler = new GetOrdersQueryHandler(orderRepo.Object);
            var result = await handler.Handle(
                new GetOrdersQuery(Guid.NewGuid(), UserRole.Administrator, null, Page: 1, Size: 2),
                CancellationToken.None);

            Assert.True(result.IsSuccess);
            Assert.Equal(3, result.Value.TotalItems);
            Assert.Equal(1, result.Value.Page);
            var pagedItem = Assert.Single(result.Value.Items);
            Assert.Equal(orders[2].BuyerId, pagedItem.BuyerId);
        }
    }
}