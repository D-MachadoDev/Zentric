using FluentValidation;
using Microsoft.Extensions.DependencyInjection;
using Xunit;
using Zentric.Application;
using Zentric.Application.Common.Behaviors;
using Zentric.Application.Common.Messaging;
using Zentric.Application.Logistics.Commands;
using Zentric.Domain.Logistics.Ports;
using Zentric.Domain.Logistics.Enums;
using Zentric.Application.Orders.Commands;
using Zentric.Domain.Orders.Ports;
using Zentric.Domain.Orders.Enums;
using Zentric.Domain.Logistics;
using Zentric.Domain.Orders;
using Zentric.Domain.Products.Enums;
using Zentric.Domain.Products.ValueObjects;

namespace Zentric.Tests.UseCases
{
    /// <summary>
    /// Verificación de integración en memoria del montaje de dependencias que usa
    /// <c>Zentric.Api/Program.cs</c>: descubrimiento de validadores FluentValidation,
    /// resolución del comportamiento genérico del pipeline de mensajes propio y ejecución real
    /// de los handlers.
    /// </summary>
    public class ValidationPipelineTests
    {
        private sealed class FakeCustomerOrderRepository : ICustomerOrderRepository
        {
            private readonly Dictionary<Guid, CustomerOrder> _orders = new();

            public int UpdateCalls { get; private set; }
            public int Count => _orders.Count;

            public void Seed(CustomerOrder order) => _orders[order.Id] = order;

            public Task<CustomerOrder?> GetByIdForBuyerAsync(
            Guid id, Guid buyerId, CancellationToken cancellationToken = default)
        {
            // El filtro por comprador se aplica en la consulta, igual que en el
            // repositorio real: un pedido ajeno devuelve null.
            var order = _orders.TryGetValue(id, out var found) && found.BuyerId == buyerId
                ? found
                : null;
            return Task.FromResult(order);
        }

        public Task<CustomerOrder?> GetByIdForVendorAsync(
            Guid id, Guid vendorId, CancellationToken cancellationToken = default)
        {
            // Mismo filtro-en-consulta que el repositorio real.
            var order = _orders.TryGetValue(id, out var found)
                && found.Items.Any(i => i.VendorId == vendorId)
                ? found
                : null;
            return Task.FromResult(order);
        }

        public Task<CustomerOrder?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default)
                => Task.FromResult(_orders.TryGetValue(id, out var order) ? order : null);
            public Task<IReadOnlyList<CustomerOrder>> GetListAsync(
                Guid? buyerId, Guid? vendorId, OrderStatus? status, CancellationToken cancellationToken = default)
                => Task.FromResult<IReadOnlyList<CustomerOrder>>(new List<CustomerOrder>());

            public Task<IReadOnlyList<CustomerOrder>> GetExpiredOrdersAsync(DateTime threshold, CancellationToken cancellationToken = default)
                => Task.FromResult((IReadOnlyList<CustomerOrder>)_orders.Values.Where(o => o.UpdatedAt < threshold).ToList());

            public Task AddAsync(CustomerOrder order, CancellationToken cancellationToken = default)
            {
                _orders[order.Id] = order;
                return Task.CompletedTask;
            }

            public Task UpdateAsync(CustomerOrder order, CancellationToken cancellationToken = default)
            {
                UpdateCalls++;
                _orders[order.Id] = order;
                return Task.CompletedTask;
            }
        }

        private sealed class FakeProductRepository : Zentric.Domain.Products.Ports.IProductRepository
        {
            // El dueno del producto devuelto. Los tests deben pasar este
            // mismo valor como VendorId del comando para que la validacion
            // de propiedad pase.
            public static Guid VendorIdUnderTest { get; set; } = Guid.NewGuid();

            public Task<Zentric.Domain.Products.Product?> GetByIdAsync(Guid id, CancellationToken ct = default)
                => Task.FromResult<Zentric.Domain.Products.Product?>(null);

            public Task<Zentric.Domain.Products.Product?> GetByVariantIdAsync(Guid variantId, CancellationToken ct = default)
            {
                // El handler valida que el VendorId de la linea coincida
                // con el dueno real de la variante. Este fake construye un
                // producto cuyo dueno es VendorIdUnderTest.
                var money = new Money(10m, "COP");
                var product = new Zentric.Domain.Products.Product(
                    name: "Producto",
                    description: "Descripcion",
                    price: money,
                    vendorId: VendorIdUnderTest,
                    type: Zentric.Domain.Products.Enums.ProductType.Physical,
                    variants: new (string, IEnumerable<Zentric.Domain.Products.ValueObjects.VariantAttribute>)[]
                    {
                        // Una variante debe declarar al menos un atributo (CA).
                        ("SKU-1", new[]
                        {
                            new Zentric.Domain.Products.ValueObjects.VariantAttribute("Color", "Negro")
                        })
                    });
                return Task.FromResult<Zentric.Domain.Products.Product?>(product);
            }

            public Task<IReadOnlyList<Zentric.Domain.Products.Product>> GetAllAsync(Guid? vendorId = null, ProductStatus? status = null, CancellationToken ct = default)
                => Task.FromResult((IReadOnlyList<Zentric.Domain.Products.Product>)new List<Zentric.Domain.Products.Product>());

            public Task<(IReadOnlyList<Zentric.Domain.Products.Product> Items, int TotalItems)> GetPagedAsync(Guid? vendorId, ProductStatus? status, int skip, int take, CancellationToken cancellationToken = default)
            {
                // Los fakes en memoria no necesitan paginar de verdad.
                var all = GetAllAsync(vendorId, status, cancellationToken).Result;
                return Task.FromResult<(IReadOnlyList<Zentric.Domain.Products.Product>, int)>((all.Skip(skip).Take(take).ToList(), all.Count));
            }

            public Task AddAsync(Zentric.Domain.Products.Product product, CancellationToken ct = default)
                => Task.CompletedTask;

            public Task UpdateAsync(Zentric.Domain.Products.Product product, CancellationToken ct = default)
                => Task.CompletedTask;

            public Task<IReadOnlyList<Zentric.Domain.Products.Ports.CategoryDto>> GetCategoriesWithCountAsync(CancellationToken cancellationToken = default)
                => Task.FromResult<IReadOnlyList<Zentric.Domain.Products.Ports.CategoryDto>>(Array.Empty<Zentric.Domain.Products.Ports.CategoryDto>());

            public Task<IReadOnlyList<Zentric.Domain.Products.Product>> GetHeroProductsAsync(int count, CancellationToken cancellationToken = default)
                => Task.FromResult<IReadOnlyList<Zentric.Domain.Products.Product>>(Array.Empty<Zentric.Domain.Products.Product>());
        }

        private sealed class FakeFulfillmentOrderRepository : IFulfillmentOrderRepository
        {
            public Task<FulfillmentOrder?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default)
=> Task.FromResult<FulfillmentOrder?>(null);
public Task<IReadOnlyList<FulfillmentOrder>> GetByCustomerOrderIdAsync(
                Guid customerOrderId, CancellationToken cancellationToken = default)
                => Task.FromResult<IReadOnlyList<FulfillmentOrder>>(new List<FulfillmentOrder>());
            public Task<IReadOnlyList<FulfillmentOrder>> GetListAsync(
                Guid? vendorId, Guid? buyerId, FulfillmentStatus? status, CancellationToken cancellationToken = default)
                => Task.FromResult<IReadOnlyList<FulfillmentOrder>>(new List<FulfillmentOrder>());

            public Task AddAsync(FulfillmentOrder order, CancellationToken cancellationToken = default)
                => Task.CompletedTask;

            public Task UpdateAsync(FulfillmentOrder order, CancellationToken cancellationToken = default)
                => Task.CompletedTask;
        }

        private sealed class FakeInventoryRepository : Zentric.Domain.Inventories.Ports.IInventoryRepository
        {
            public Task<IReadOnlyList<Zentric.Domain.Inventories.Inventory>> GetListAsync(Guid? vendorId, CancellationToken cancellationToken = default)
                => Task.FromResult<IReadOnlyList<Zentric.Domain.Inventories.Inventory>>(new List<Zentric.Domain.Inventories.Inventory>());
            public Task AddAsync(Zentric.Domain.Inventories.Inventory inventory, CancellationToken cancellationToken = default) => Task.CompletedTask;
            public Task<Zentric.Domain.Inventories.Inventory?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default) => Task.FromResult<Zentric.Domain.Inventories.Inventory?>(null);
            public Task<IEnumerable<Zentric.Domain.Inventories.Inventory>> GetByVariantIdAsync(Guid variantId, CancellationToken cancellationToken = default) => Task.FromResult<IEnumerable<Zentric.Domain.Inventories.Inventory>>(new List<Zentric.Domain.Inventories.Inventory>());
            public Task<Zentric.Domain.Inventories.Inventory?> GetByVariantAndWarehouseAsync(Guid variantId, Guid warehouseId, CancellationToken cancellationToken = default) => Task.FromResult<Zentric.Domain.Inventories.Inventory?>(null);
            public Task<int> GetTotalAvailableStockAsync(Guid variantId, CancellationToken cancellationToken = default) => Task.FromResult(999);
            public Task UpdateAsync(Zentric.Domain.Inventories.Inventory inventory, CancellationToken cancellationToken = default) => Task.CompletedTask;

            public Task<Zentric.Domain.Inventories.Inventory> LoadWithHistoryAsync(Guid id, CancellationToken cancellationToken = default)
                => throw new InvalidOperationException("Este fake no carga historiales.");

            public Task SaveAdjustmentAsync(Zentric.Domain.Inventories.Inventory inventory, Zentric.Domain.Inventories.StockAdjustmentRecord record, CancellationToken cancellationToken = default)
                => Task.CompletedTask;

            public Task<bool> TryReserveStockAsync(Guid inventoryId, int quantity, CancellationToken cancellationToken = default)
                => Task.FromResult(false); // Este fake no guarda filas: el UPDATE condicional afectaria cero.

            public Task ReleaseReservedStockAsync(Guid inventoryId, int quantity, CancellationToken cancellationToken = default)
                => Task.CompletedTask;

        }

        /// <summary>Reproduce el registro de servicios de la capa de presentación.</summary>
        private static (IMediator Mediator, FakeCustomerOrderRepository Orders) BuildMediator()
        {
            var orders = new FakeCustomerOrderRepository();
            var products = new FakeProductRepository();
            var services = new ServiceCollection();

            // El contenedor replica el de Zentric.Api (WebApplicationBuilder registra logging).
            services.AddLogging();
            services.AddSingleton<ICustomerOrderRepository>(orders);
            services.AddSingleton<IFulfillmentOrderRepository, FakeFulfillmentOrderRepository>();
            services.AddSingleton<Zentric.Domain.Inventories.Ports.IInventoryRepository, FakeInventoryRepository>();
            services.AddSingleton<Zentric.Application.Common.Ports.IUnitOfWork>(new Moq.Mock<Zentric.Application.Common.Ports.IUnitOfWork>().Object);
            services.AddSingleton<Zentric.Domain.Products.Ports.IProductRepository>(products);
            services.AddSingleton<Zentric.Domain.Inventories.Services.InventoryReservationService>(new Zentric.Domain.Inventories.Services.InventoryReservationService(new FakeInventoryRepository(), new FakeProductRepository()));

            // El dispatcher propio registra validadores y handlers del ensamblado.
            services.AddZentricApplication(typeof(CreateCartCommand).Assembly);

            // El comportamiento de validacion envuelve la ejecucion del handler.
            services.AddScoped(typeof(IPipelineBehavior<,>), typeof(ValidationBehavior<,>));

            var provider = services.BuildServiceProvider();
            return (provider.GetRequiredService<IMediator>(), orders);
        }

        [Fact]
        public async Task Send_ValidCreateCartCommand_ReturnsNewOrderAndPersistsIt()
        {
            var (mediator, orders) = BuildMediator();

            var result = await mediator.Send(new CreateCartCommand(Guid.NewGuid()));

            Assert.True(result.IsSuccess);
            Assert.NotEqual(Guid.Empty, result.Value);
            Assert.NotNull(await orders.GetByIdAsync(result.Value));
        }

        [Fact]
        public async Task Send_CreateCartCommandWithEmptyBuyerId_ReturnsValidationFailureWithoutPersisting()
        {
            var (mediator, orders) = BuildMediator();

            var result = await mediator.Send(new CreateCartCommand(Guid.Empty));

            Assert.True(result.IsFailure);
            Assert.Equal("El identificador del comprador es obligatorio.", result.Error);
            Assert.Equal(0, orders.Count);
        }

        [Fact]
        public async Task Send_AddOrderItemCommandWithZeroQuantity_ReturnsValidationFailure()
        {
            var (mediator, _) = BuildMediator();

            var result = await mediator.Send(new AddOrderItemCommand(Guid.NewGuid(), Guid.NewGuid(), 0, Guid.NewGuid()));

            Assert.True(result.IsFailure);
            Assert.Contains("La cantidad debe ser mayor a cero.", result.Error);
        }

        [Fact]
        public async Task Send_AddOrderItemCommandWhenOrderDoesNotExist_ReturnsNotFoundFailure()
        {
            var (mediator, _) = BuildMediator();

            var result = await mediator.Send(new AddOrderItemCommand(Guid.NewGuid(), Guid.NewGuid(), 1, Guid.NewGuid()));

            Assert.True(result.IsFailure);
            Assert.Equal("Order not found.", result.Error);
        }

        [Fact]
        public async Task Send_AddOrderItemCommandWhenOrderIsNotInCart_ReturnsBusinessFailureWithoutThrowing()
        {
            // Regresión antes, la excepción del agregado se capturaba con un
            // catch (Exception) genérico; ahora el fallo previsible se informa como Result.
            var (mediator, orders) = BuildMediator();
            var buyerId = Guid.NewGuid();
            var order = new CustomerOrder(buyerId);
            order.AddItem(Guid.NewGuid(), Guid.NewGuid(), 1, new Money(10, "COP"));
            order.Checkout();
            orders.Seed(order);

            var result = await mediator.Send(new AddOrderItemCommand(order.Id, Guid.NewGuid(), 1, buyerId));

            Assert.True(result.IsFailure);
            Assert.Equal("Items can only be added while the order is in the Cart status.", result.Error);
            Assert.Equal(0, orders.UpdateCalls);
        }

        [Fact]
        public async Task Send_AddOrderItemCommandWhenOrderIsInCart_AddsItemAndPersists()
        {
            var (mediator, orders) = BuildMediator();
            var buyerId = Guid.NewGuid();
            var order = new CustomerOrder(buyerId);
            orders.Seed(order);
            var variantId = Guid.NewGuid();

            var result = await mediator.Send(new AddOrderItemCommand(order.Id, variantId, 2, buyerId));

            Assert.True(result.IsSuccess);
            Assert.Equal(1, orders.UpdateCalls);
            Assert.Single(order.Items);
            Assert.Equal(variantId, order.Items.First().VariantId);
            // ADel total sale del precio del catalogo (10.00 x 2), no del
            // cuerpo de la peticion, que ya no admite precio.
            Assert.Equal(new Money(20m, "COP"), order.TotalAmount);
        }

        [Fact]
        public async Task Send_CreateFulfillmentOrderCommandWithEmptyVendorId_ReturnsValidationFailure()
        {
            var (mediator, _) = BuildMediator();

            var result = await mediator.Send(new CreateFulfillmentOrderCommand(Guid.NewGuid(), Guid.Empty, Guid.NewGuid(), Zentric.Domain.Users.Enums.UserRole.Administrator));

            Assert.True(result.IsFailure);
            Assert.Equal("El identificador de vendedor es obligatorio.", result.Error);
        }

        [Fact]
        public async Task Send_AddOrderItemCommandForAnotherBuyersCart_ReturnsNotFoundAndPersistsNothing()
        {
            // El carrito ajeno se trata como inexistente. Antes, cualquier
            // comprador podia agregar items al de otro con solo conocer su GUID.
            var (mediator, orders) = BuildMediator();
            var ownerId = Guid.NewGuid();
            var order = new CustomerOrder(ownerId);
            orders.Seed(order);

            var result = await mediator.Send(new AddOrderItemCommand(
                order.Id, Guid.NewGuid(), 1, Guid.NewGuid()));

            Assert.True(result.IsFailure);
            Assert.Equal("Order not found.", result.Error);
            Assert.Equal(0, orders.UpdateCalls);
            Assert.Empty(order.Items);
        }

        [Fact]
        public async Task Publish_NullNotification_ThrowsArgumentNullException()
        {
            var (mediator, _) = BuildMediator();

            await Assert.ThrowsAsync<ArgumentNullException>(() => mediator.Publish(null!));
        }

        [Fact]
        public async Task SimulatedPaymentGateway_NullAmount_ThrowsArgumentNullException()
        {
            var gateway = new Zentric.Infrastructure.Payments.SimulatedPaymentGateway();

            await Assert.ThrowsAsync<ArgumentNullException>(() => gateway.ChargeAsync(Guid.NewGuid(), null!));
        }
    }
}
