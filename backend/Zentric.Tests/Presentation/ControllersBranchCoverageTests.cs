using System;
using System.Collections.Generic;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Security.Claims;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Infrastructure;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using Microsoft.EntityFrameworkCore;
using Moq;
using Xunit;
using Zentric.Api.Contracts;
using Zentric.Api.Controllers;
using Zentric.Api.Security;
using Zentric.Application.Billing.Commands;
using Zentric.Application.Billing.Queries;
using Zentric.Application.Catalog.Commands;
using Zentric.Application.Catalog.Queries;
using Zentric.Application.Common.Messaging;
using Zentric.Application.Common.Models;
using Zentric.Application.Inventories.Commands;
using Zentric.Application.Inventories.Queries;
using Zentric.Application.Logistics.Commands;
using Zentric.Application.Logistics.Queries;
using Zentric.Application.Orders.Commands;
using Zentric.Application.Orders.Queries;
using Zentric.Application.Returns.Commands;
using Zentric.Application.Returns.Queries;
using Zentric.Application.Users.Commands;
using Zentric.Application.Users.Queries;
using Zentric.Application.Warehouses.Commands;
using Zentric.Application.Warehouses.Queries;
using Zentric.Domain.Billing.Enums;
using Zentric.Domain.Logistics.Enums;
using Zentric.Domain.Orders.Enums;
using Zentric.Domain.Products.Enums;
using Zentric.Domain.Returns.Enums;
using Zentric.Domain.Users;
using Zentric.Domain.Users.Enums;
using Zentric.Domain.Users.Ports;
using Zentric.Domain.Users.ValueObjects;
using Zentric.Domain.Warehouses.Enum;
using Zentric.Infrastructure.Persistence;
using Zentric.Infrastructure.Persistence.Models;

namespace Zentric.Tests.Presentation
{
    /// <summary>
    /// Pruebas unitarias directas para cubrir ramas condicionales en los 12 controladores de la API sin levantar Testcontainers.
    /// </summary>
    public sealed class ControllersBranchCoverageTests
    {
        private sealed class StubProblemDetailsFactory : ProblemDetailsFactory
        {
            public override ProblemDetails CreateProblemDetails(
                HttpContext httpContext,
                int? statusCode = null,
                string? title = null,
                string? type = null,
                string? detail = null,
                string? instance = null) =>
                new()
                {
                    Status = statusCode ?? 500,
                    Title = title,
                    Type = type,
                    Detail = detail,
                    Instance = instance
                };

            public override ValidationProblemDetails CreateValidationProblemDetails(
                HttpContext httpContext,
                ModelStateDictionary modelStateDictionary,
                int? statusCode = null,
                string? title = null,
                string? type = null,
                string? detail = null,
                string? instance = null) =>
                new(modelStateDictionary)
                {
                    Status = statusCode ?? 400,
                    Title = title,
                    Type = type,
                    Detail = detail,
                    Instance = instance
                };
        }

        private static ControllerContext CreateContext(Guid? userId, UserRole? role, params Claim[] extraClaims)
        {
            var claims = new List<Claim>();
            if (userId.HasValue)
            {
                claims.Add(new Claim("sub", userId.Value.ToString()));
            }
            if (role.HasValue)
            {
                claims.Add(new Claim(ClaimTypes.Role, role.Value.ToString()));
            }
            claims.AddRange(extraClaims);

            var identity = userId.HasValue || role.HasValue || extraClaims.Length > 0
                ? new ClaimsIdentity(claims, "TestAuth")
                : new ClaimsIdentity();

            return new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    User = new ClaimsPrincipal(identity)
                }
            };
        }

        private static (Mock<IMediator> Mediator, Mock<ICurrentUserAccessor> CurrentUser) CreateMocks(Guid? userId)
        {
            var mediator = new Mock<IMediator>();
            var currentUser = new Mock<ICurrentUserAccessor>();
            currentUser.Setup(u => u.UserId).Returns(userId);
            return (mediator, currentUser);
        }

        private static ZentricDbContext CreateInMemoryDb()
        {
            var options = new DbContextOptionsBuilder<ZentricDbContext>()
                .UseInMemoryDatabase($"CtrlBranch_{Guid.NewGuid()}")
                .Options;
            return new ZentricDbContext(options);
        }

        // ==================== 1. OrdersController ====================

        /// <summary>
        /// Objetivo: Verificar que OrdersController rechace identidades ausentes con 401 ProblemDetails en todas sus acciones protegidas.
        /// Entradas: CurrentUserAccessor con UserId = null y ClaimsPrincipal sin rol.
        /// Aserciones: Todas las acciones retornan UnauthorizedObjectResult con Detail = "Missing or invalid bearer token." sin invocar a IMediator.
        /// </summary>
        [Fact(DisplayName = "1. OrdersController: Identidad ausente responde 401 ProblemDetails en todos los endpoints")]
        public async Task OrdersController_MissingIdentity_ReturnsUnauthorizedAcrossActions()
        {
            var (mediator, currentUser) = CreateMocks(null);
            var controller = new OrdersController(mediator.Object, currentUser.Object)
            {
                ControllerContext = CreateContext(null, null)
            };

            var results = new IActionResult[]
            {
                await controller.GetOrders(null),
                await controller.GetBuyerOrders(null),
                await controller.CreateCart(),
                await controller.AddOrderItem(new AddOrderItemCommand(Guid.NewGuid(), Guid.NewGuid(), 1, Guid.Empty)),
                await controller.Checkout(Guid.NewGuid()),
                await controller.CancelOrder(Guid.NewGuid()),
                await controller.RemoveOrderItem(Guid.NewGuid(), Guid.NewGuid()),
                await controller.UpdateCartItemQuantity(Guid.NewGuid(), Guid.NewGuid(), new UpdateCartItemQuantityRequest(2)),
                await controller.Pay(Guid.NewGuid()),
                await controller.GetOrderById(Guid.NewGuid())
            };

            foreach (var actionResult in results)
            {
                var unauth = Assert.IsType<UnauthorizedObjectResult>(actionResult);
                var problem = Assert.IsType<ProblemDetails>(unauth.Value);
                Assert.Equal("Missing or invalid bearer token.", problem.Detail);
            }

            mediator.VerifyNoOtherCalls();
        }

        /// <summary>
        /// Objetivo: Verificar validación de estado enum, paginación 1-based y ruteo por rol en OrdersController.
        /// Entradas: Estados inválidos, estado válido case-insensitive y llamadas de Buyer, Seller y Supervisor.
        /// Aserciones: Estado inválido responde 400 listando valores válidos; GetOrderById despacha query específico por rol y traduce errores 404/400.
        /// </summary>
        [Fact(DisplayName = "2. OrdersController: Valida estado enum, enruta GetOrderById por rol y mapea fallos")]
        public async Task OrdersController_StatusParsingRoleSwitchAndFailures_ReturnExpectedResponses()
        {
            var userId = Guid.NewGuid();
            var orderId = Guid.NewGuid();
            var variantId = Guid.NewGuid();
            var (mediator, currentUser) = CreateMocks(userId);
            var controller = new OrdersController(mediator.Object, currentUser.Object)
            {
                ControllerContext = CreateContext(userId, UserRole.Buyer)
            };

            var badStatus = Assert.IsType<BadRequestObjectResult>(await controller.GetOrders("BadStatus"));
            var badProblem = Assert.IsType<ProblemDetails>(badStatus.Value);
            Assert.Contains("is not a valid order status", badProblem.Detail);
            Assert.Contains(nameof(OrderStatus.PendingPayment), badProblem.Detail);

            var badBuyerStatus = Assert.IsType<BadRequestObjectResult>(await controller.GetBuyerOrders("Wrong"));
            Assert.IsType<ProblemDetails>(badBuyerStatus.Value);

            var emptyPage = new PagedResult<OrderListItemDto>(Array.Empty<OrderListItemDto>(), 0, 20, 0);
            mediator.Setup(m => m.Send(It.Is<GetOrdersQuery>(q => q.Status == OrderStatus.PendingPayment && q.Page == 1), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<PagedResult<OrderListItemDto>>.Success(emptyPage));
            Assert.IsType<OkObjectResult>(await controller.GetOrders("pendingpayment", page: 2));

            mediator.Setup(m => m.Send(It.Is<GetOrdersQuery>(q => q.CallerRole == UserRole.Buyer && q.Status == null), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<PagedResult<OrderListItemDto>>.Failure("err"));
            Assert.IsType<BadRequestObjectResult>(await controller.GetBuyerOrders(null));

            mediator.Setup(m => m.Send(It.IsAny<CreateCartCommand>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<Guid>.Failure("cart error"));
            Assert.IsType<BadRequestObjectResult>(await controller.CreateCart());

            mediator.Setup(m => m.Send(It.Is<AddOrderItemCommand>(c => c.BuyerId == userId), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result.Success());
            Assert.IsType<OkResult>(await controller.AddOrderItem(new AddOrderItemCommand(orderId, variantId, 1, Guid.NewGuid())));

            mediator.Setup(m => m.Send(It.IsAny<CheckoutOrderCommand>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<bool>.Failure("empty"));
            Assert.IsType<BadRequestObjectResult>(await controller.Checkout(orderId));

            mediator.Setup(m => m.Send(It.IsAny<CancelOrderCommand>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result.NotFound("missing"));
            Assert.IsType<NotFoundObjectResult>(await controller.CancelOrder(orderId));

            mediator.Setup(m => m.Send(It.IsAny<RemoveOrderItemCommand>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result.Success());
            Assert.IsType<NoContentResult>(await controller.RemoveOrderItem(orderId, variantId));

            mediator.Setup(m => m.Send(It.IsAny<UpdateCartItemQuantityCommand>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result.NotFound("not found"));
            Assert.IsType<NotFoundObjectResult>(await controller.UpdateCartItemQuantity(orderId, variantId, new UpdateCartItemQuantityRequest(3)));

            mediator.Setup(m => m.Send(It.IsAny<PayOrderCommand>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<bool>.Failure("declined"));
            Assert.IsType<BadRequestObjectResult>(await controller.Pay(orderId));

            var orderDto = new OrderDto(orderId, userId, "Paid", 100m, "COP", Array.Empty<OrderItemDto>(), DateTime.UtcNow, DateTime.UtcNow.AddMinutes(15));
            mediator.Setup(m => m.Send(It.Is<GetOrderByIdForBuyerQuery>(q => q.OrderId == orderId && q.BuyerId == userId), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<OrderDto>.Success(orderDto));
            Assert.IsType<OkObjectResult>(await controller.GetOrderById(orderId));

            controller.ControllerContext = CreateContext(userId, UserRole.Seller);
            mediator.Setup(m => m.Send(It.Is<GetOrderByIdForSellerQuery>(q => q.OrderId == orderId && q.VendorId == userId), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<SellerOrderViewDto>.NotFound("not found"));
            Assert.IsType<NotFoundObjectResult>(await controller.GetOrderById(orderId));

            controller.ControllerContext = CreateContext(userId, UserRole.Supervisor);
            mediator.Setup(m => m.Send(It.Is<GetOrderByIdQuery>(q => q.OrderId == orderId), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<OrderDto>.Success(orderDto));
            Assert.IsType<OkObjectResult>(await controller.GetOrderById(orderId));
        }

        // ==================== 2. CatalogController ====================

        /// <summary>
        /// Objetivo: Verificar ramas de identidad, clamp de paginación/vistos recientes, fallos y cadena de claims de CreateProductReview en CatalogController.
        /// Entradas: Peticiones con/sin identidad, page <= 0, maxItems fuera de rango y distintas combinaciones de claims de nombre/email.
        /// Aserciones: Clamps exactos (page -> 0, maxItems 1..50), fallback correcto en BuyerName y respuestas 401/400/404/200/204.
        /// </summary>
        [Fact(DisplayName = "3. CatalogController: Cubre clamps, 401/400/404, atributos nulos y fallbacks de reseña")]
        public async Task CatalogController_AllBranches_HandledCorrectly()
        {
            var (mediatorAnon, currentUserAnon) = CreateMocks(null);
            var anonController = new CatalogController(mediatorAnon.Object, currentUserAnon.Object)
            {
                ControllerContext = CreateContext(null, null)
            };

            Assert.IsType<UnauthorizedObjectResult>(await anonController.CreateProduct(
                new CreateProductRequest("Prod", "Desc", 10m, "COP", ProductType.Digital)));
            Assert.IsType<UnauthorizedObjectResult>(await anonController.AddProductVariant(
                Guid.NewGuid(), new AddProductVariantRequest("SKU-1")));
            Assert.IsType<UnauthorizedObjectResult>(await anonController.UpdateProduct(
                Guid.NewGuid(), new UpdateProductCommand(Guid.Empty, "N", "D", 10m, "COP", Guid.Empty)));
            Assert.IsType<UnauthorizedObjectResult>(await anonController.GetRecentlyViewed());
            Assert.IsType<UnauthorizedObjectResult>(await anonController.TrackProductView(Guid.NewGuid()));
            Assert.IsType<UnauthorizedObjectResult>(await anonController.CreateProductReview(
                Guid.NewGuid(), new CreateProductReviewRequest(5)));

            var userId = Guid.NewGuid();
            var productId = Guid.NewGuid();
            var (mediator, currentUser) = CreateMocks(userId);
            var controller = new CatalogController(mediator.Object, currentUser.Object)
            {
                ControllerContext = CreateContext(userId, UserRole.Seller)
            };

            mediator.Setup(m => m.Send(It.Is<CreateProductCommand>(c => c.VendorId == userId), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<CreatedProductDto>.Failure("invalid"));
            Assert.IsType<BadRequestObjectResult>(await controller.CreateProduct(
                new CreateProductRequest("P", "D", 10m, "COP", ProductType.Digital)));

            mediator.Setup(m => m.Send(It.Is<AddProductVariantCommand>(c => c.Attributes.Count == 0), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<Guid>.NotFound("foreign"));
            Assert.IsType<NotFoundObjectResult>(await controller.AddProductVariant(productId, new AddProductVariantRequest("SKU-1", null)));

            mediator.Setup(m => m.Send(It.IsAny<PublishProductCommand>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result.Failure("already published"));
            Assert.IsType<BadRequestObjectResult>(await controller.PublishProduct(productId));

            mediator.Setup(m => m.Send(It.IsAny<SuspendProductCommand>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result.Success());
            Assert.IsType<OkResult>(await controller.SuspendProduct(productId));

            mediator.Setup(m => m.Send(It.Is<UpdateProductCommand>(c => c.ProductId == productId && c.CallerId == userId), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result.NotFound("missing"));
            Assert.IsType<NotFoundObjectResult>(await controller.UpdateProduct(
                productId, new UpdateProductCommand(Guid.Empty, "N", "D", 10m, "COP", Guid.Empty)));

            mediator.Setup(m => m.Send(It.Is<GetProductsPagedQuery>(q => q.Page == 0), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<PagedResult<ProductDto>>.Failure("invalid sort"));
            Assert.IsType<BadRequestObjectResult>(await controller.GetProductsPaged(page: -3, sort: "bad"));

            mediator.Setup(m => m.Send(It.Is<GetRecentlyViewedQuery>(q => q.MaxItems == 1), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<IReadOnlyList<ProductDto>>.Success(Array.Empty<ProductDto>()));
            Assert.IsType<OkObjectResult>(await controller.GetRecentlyViewed(maxItems: 0));

            mediator.Setup(m => m.Send(It.Is<GetRecentlyViewedQuery>(q => q.MaxItems == 50), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<IReadOnlyList<ProductDto>>.Success(Array.Empty<ProductDto>()));
            Assert.IsType<OkObjectResult>(await controller.GetRecentlyViewed(maxItems: 999));

            mediator.Setup(m => m.Send(It.IsAny<TrackProductViewCommand>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result.Success());
            Assert.IsType<NoContentResult>(await controller.TrackProductView(productId));

            mediator.Setup(m => m.Send(It.IsAny<GetProductByIdQuery>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<ProductDto>.NotFound("not found"));
            Assert.IsType<NotFoundObjectResult>(await controller.GetProductById(productId));

            mediator.Setup(m => m.Send(It.IsAny<GetCatalogHomeQuery>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<CatalogHomeDto>.Failure("err"));
            Assert.IsType<BadRequestObjectResult>(await controller.GetCatalogHome());

            mediator.Setup(m => m.Send(It.IsAny<GetProductReviewsQuery>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<IReadOnlyList<ReviewDto>>.NotFound("missing"));
            Assert.IsType<NotFoundObjectResult>(await controller.GetProductReviews(productId));

            mediator.Setup(m => m.Send(It.IsAny<GetCategoriesQuery>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<IReadOnlyList<CategoryDto>>.Success(Array.Empty<CategoryDto>()));
            Assert.IsType<OkObjectResult>(await controller.GetCategories());

            mediator.Setup(m => m.Send(It.IsAny<GetHeroProductsQuery>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<IReadOnlyList<ProductDto>>.Success(Array.Empty<ProductDto>()));
            Assert.IsType<OkObjectResult>(await controller.GetHeroProducts());

            // Fallback chain en CreateProductReview: email prefix y "Comprador verificado"
            controller.ControllerContext = CreateContext(userId, UserRole.Buyer, new Claim("email", "andres.castillo@zentric.local"));
            mediator.Setup(m => m.Send(It.Is<CreateProductReviewCommand>(c => c.BuyerName == "andres.castillo"), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<ReviewDto>.Success(new ReviewDto(Guid.NewGuid(), productId, userId, 5, "Top", DateTime.UtcNow, "andres.castillo")));
            Assert.IsType<OkObjectResult>(await controller.CreateProductReview(productId, new CreateProductReviewRequest(5, "Top")));

            controller.ControllerContext = CreateContext(userId, UserRole.Buyer);
            mediator.Setup(m => m.Send(It.Is<CreateProductReviewCommand>(c => c.BuyerName == "Comprador verificado"), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<ReviewDto>.Failure("invalid rating"));
            Assert.IsType<BadRequestObjectResult>(await controller.CreateProductReview(productId, new CreateProductReviewRequest(9)));
        }

        // ==================== 3. LogisticsController ====================

        /// <summary>
        /// Objetivo: Verificar todas las acciones de LogisticsController ante identidad ausente, estado enum inválido, forwarding de CallerId/CallerRole y mapeo de errores.
        /// Entradas: Peticiones con identidad nula y con identidad Seller/Operator.
        /// Aserciones: 401 sin identidad, 400 en estado inválido, 404/400/200 en cada endpoint y reescritura de CallerId/CallerRole.
        /// </summary>
        [Fact(DisplayName = "4. LogisticsController: Cubre los 7 endpoints con 401, validación enum y mapeo 200/400/404")]
        public async Task LogisticsController_AllSevenActions_CoverBranches()
        {
            var (mediatorAnon, currentUserAnon) = CreateMocks(null);
            var anonController = new LogisticsController(mediatorAnon.Object, currentUserAnon.Object)
            {
                ControllerContext = CreateContext(null, null)
            };

            Assert.IsType<UnauthorizedObjectResult>(await anonController.CreateFulfillment(
                new CreateFulfillmentOrderCommand(Guid.NewGuid(), Guid.NewGuid(), Guid.Empty, UserRole.Buyer)));
            Assert.IsType<UnauthorizedObjectResult>(await anonController.DispatchFulfillment(Guid.NewGuid()));
            Assert.IsType<UnauthorizedObjectResult>(await anonController.PackFulfillment(Guid.NewGuid()));
            Assert.IsType<UnauthorizedObjectResult>(await anonController.DeliverFulfillment(Guid.NewGuid()));
            Assert.IsType<UnauthorizedObjectResult>(await anonController.CancelGhostStock(
                new CancelFulfillmentOrderDueToNoStockCommand(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), 1, Guid.Empty, UserRole.Buyer)));
            Assert.IsType<UnauthorizedObjectResult>(await anonController.GetFulfillments(null));
            Assert.IsType<UnauthorizedObjectResult>(await anonController.GetFulfillmentById(Guid.NewGuid()));

            var userId = Guid.NewGuid();
            var fulfillmentId = Guid.NewGuid();
            var (mediator, currentUser) = CreateMocks(userId);
            var controller = new LogisticsController(mediator.Object, currentUser.Object)
            {
                ControllerContext = CreateContext(userId, UserRole.LogisticsOperator)
            };

            mediator.Setup(m => m.Send(It.Is<CreateFulfillmentOrderCommand>(c => c.CallerId == userId && c.CallerRole == UserRole.LogisticsOperator), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<Guid>.Success(fulfillmentId));
            Assert.IsType<OkObjectResult>(await controller.CreateFulfillment(
                new CreateFulfillmentOrderCommand(Guid.NewGuid(), Guid.NewGuid(), Guid.Empty, UserRole.Buyer)));

            mediator.Setup(m => m.Send(It.IsAny<PackFulfillmentCommand>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<bool>.NotFound("not found"));
            Assert.IsType<NotFoundObjectResult>(await controller.PackFulfillment(fulfillmentId));

            mediator.Setup(m => m.Send(It.IsAny<DispatchFulfillmentCommand>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<bool>.Failure("not packed"));
            Assert.IsType<BadRequestObjectResult>(await controller.DispatchFulfillment(fulfillmentId));

            mediator.Setup(m => m.Send(It.IsAny<DeliverFulfillmentCommand>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<bool>.Success(true));
            Assert.IsType<OkResult>(await controller.DeliverFulfillment(fulfillmentId));

            mediator.Setup(m => m.Send(It.Is<CancelFulfillmentOrderDueToNoStockCommand>(c => c.CallerId == userId && c.CallerRole == UserRole.LogisticsOperator), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<bool>.Failure("already closed"));
            Assert.IsType<BadRequestObjectResult>(await controller.CancelGhostStock(
                new CancelFulfillmentOrderDueToNoStockCommand(fulfillmentId, Guid.NewGuid(), Guid.NewGuid(), 1, Guid.Empty, UserRole.Buyer)));

            var badStatus = Assert.IsType<BadRequestObjectResult>(await controller.GetFulfillments("UnknownState"));
            Assert.Contains("is not a valid fulfillment status", Assert.IsType<ProblemDetails>(badStatus.Value).Detail);

            mediator.Setup(m => m.Send(It.Is<GetFulfillmentsQuery>(q => q.Status == FulfillmentStatus.Packed && q.Page == 0), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<PagedResult<FulfillmentOrderDto>>.Success(
                    new PagedResult<FulfillmentOrderDto>(Array.Empty<FulfillmentOrderDto>(), 0, 20, 0)));
            Assert.IsType<OkObjectResult>(await controller.GetFulfillments("packed"));

            mediator.Setup(m => m.Send(It.IsAny<GetFulfillmentByIdQuery>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<FulfillmentOrderDto>.NotFound("missing"));
            Assert.IsType<NotFoundObjectResult>(await controller.GetFulfillmentById(fulfillmentId));
        }

        // ==================== 4. ReturnsController ====================

        /// <summary>
        /// Objetivo: Verificar ReturnsController incluyendo discrepancia ruta/cuerpo en ApproveReturn, 401 sin identidad, validación enum en GetReturns y fallos 400/404.
        /// Entradas: Peticiones con ruta != body, identidad ausente, estado inválido y resultados de éxito/fallo.
        /// Aserciones: Mensaje exacto de discrepancia en ApproveReturn, 401/400/404/200 según corresponda.
        /// </summary>
        [Fact(DisplayName = "5. ReturnsController: Cubre discrepancia de ID en ApproveReturn, 401, enum y mapeo 200/400/404")]
        public async Task ReturnsController_AllActions_CoverBranches()
        {
            var (mediatorAnon, currentUserAnon) = CreateMocks(null);
            var anonController = new ReturnsController(mediatorAnon.Object, currentUserAnon.Object)
            {
                ControllerContext = CreateContext(null, null)
            };

            var id = Guid.NewGuid();
            Assert.IsType<UnauthorizedObjectResult>(await anonController.RequestReturn(new RequestReturnCommand(Guid.NewGuid(), Guid.NewGuid(), 1, Guid.Empty)));
            Assert.IsType<UnauthorizedObjectResult>(await anonController.ApproveReturn(id, new ApproveReturnCommand(id, Guid.Empty, UserRole.Seller)));
            Assert.IsType<UnauthorizedObjectResult>(await anonController.RejectReturn(id));
            Assert.IsType<UnauthorizedObjectResult>(await anonController.RefundReturn(id));
            Assert.IsType<UnauthorizedObjectResult>(await anonController.GetReturns(null));
            Assert.IsType<UnauthorizedObjectResult>(await anonController.GetReturnById(id));

            var userId = Guid.NewGuid();
            var (mediator, currentUser) = CreateMocks(userId);
            var controller = new ReturnsController(mediator.Object, currentUser.Object)
            {
                ControllerContext = CreateContext(userId, UserRole.Seller)
            };

            var mismatch = Assert.IsType<BadRequestObjectResult>(
                await controller.ApproveReturn(id, new ApproveReturnCommand(Guid.NewGuid(), Guid.Empty, UserRole.Seller)));
            Assert.Equal("El identificador de ruta no coincide con el cuerpo del comando.", Assert.IsType<ProblemDetails>(mismatch.Value).Detail);

            mediator.Setup(m => m.Send(It.Is<RequestReturnCommand>(c => c.BuyerId == userId), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<Guid>.Success(id));
            Assert.IsType<OkObjectResult>(await controller.RequestReturn(new RequestReturnCommand(Guid.NewGuid(), Guid.NewGuid(), 1, Guid.Empty)));

            mediator.Setup(m => m.Send(It.IsAny<InspectReturnCommand>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<bool>.Failure("bad status"));
            Assert.IsType<BadRequestObjectResult>(await controller.InspectReturn(id, new InspectReturnRequestDto(true)));

            mediator.Setup(m => m.Send(It.Is<ApproveReturnCommand>(c => c.CallerId == userId && c.CallerRole == UserRole.Seller), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<bool>.Success(true));
            Assert.IsType<OkResult>(await controller.ApproveReturn(id, new ApproveReturnCommand(id, Guid.Empty, UserRole.Buyer)));

            mediator.Setup(m => m.Send(It.IsAny<RejectReturnCommand>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<bool>.NotFound("not found"));
            Assert.IsType<NotFoundObjectResult>(await controller.RejectReturn(id));

            mediator.Setup(m => m.Send(It.IsAny<RefundReturnCommand>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<bool>.Failure("not approved"));
            Assert.IsType<BadRequestObjectResult>(await controller.RefundReturn(id));

            var badStatus = Assert.IsType<BadRequestObjectResult>(await controller.GetReturns("Nope"));
            Assert.Contains("is not a valid return status", Assert.IsType<ProblemDetails>(badStatus.Value).Detail);

            mediator.Setup(m => m.Send(It.Is<GetReturnsQuery>(q => q.Status == ReturnStatus.Approved), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<PagedResult<ReturnRequestDto>>.Success(
                    new PagedResult<ReturnRequestDto>(Array.Empty<ReturnRequestDto>(), 0, 20, 0)));
            Assert.IsType<OkObjectResult>(await controller.GetReturns("approved"));

            mediator.Setup(m => m.Send(It.IsAny<GetReturnByIdQuery>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<ReturnRequestDto>.NotFound("missing"));
            Assert.IsType<NotFoundObjectResult>(await controller.GetReturnById(id));
        }

        // ==================== 5. AuthController ====================

        /// <summary>
        /// Objetivo: Verificar todas las ramas de AuthController: Login 200/401, Me() con fallbacks de claims, ForgotPassword uniforme, ValidateResetToken y ResetPassword.
        /// Entradas: Comandos simulados exitosos y fallidos y ClaimsPrincipal con diferentes conjuntos de claims.
        /// Aserciones: Login 401 con Title="Authentication failed", Me() extrae sub/email/name/role o string.Empty, reset tokens devuelven 200/400 exactos.
        /// </summary>
        [Fact(DisplayName = "6. AuthController: Login 200/401, Me() con fallbacks de claims y flujo reset-password")]
        public async Task AuthController_AllActionsAndClaimFallbacks_HandledCorrectly()
        {
            var mediator = new Mock<IMediator>();
            var controller = new AuthController(mediator.Object)
            {
                ControllerContext = CreateContext(null, null)
            };

            mediator.Setup(m => m.Send(It.IsAny<LoginCommand>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<AuthTokenResponse>.Failure("Invalid email or password."));
            var loginFail = Assert.IsType<UnauthorizedObjectResult>(await controller.Login(new LoginCommand("a@b.com", "wrong")));
            var loginProblem = Assert.IsType<ProblemDetails>(loginFail.Value);
            Assert.Equal("Authentication failed", loginProblem.Title);
            Assert.Equal(401, loginProblem.Status);

            var tokenDto = new AuthTokenResponse("jwt", DateTimeOffset.UtcNow.AddHours(1), Guid.NewGuid(), "a@b.com", "Ana", "Buyer");
            mediator.Setup(m => m.Send(It.IsAny<LoginCommand>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<AuthTokenResponse>.Success(tokenDto));
            Assert.IsType<OkObjectResult>(await controller.Login(new LoginCommand("a@b.com", "good")));

            // Me() sin claims -> strings vacíos
            var emptyMe = Assert.IsType<OkObjectResult>(controller.Me());
            var emptyUser = Assert.IsType<CurrentUserResponse>(emptyMe.Value);
            Assert.Equal(string.Empty, emptyUser.UserId);
            Assert.Equal(string.Empty, emptyUser.Email);
            Assert.Equal(string.Empty, emptyUser.FullName);
            Assert.Equal(string.Empty, emptyUser.Role);

            // Me() con claims alternativos (NameIdentifier, JwtRegisteredClaimNames.Email/Name, "role")
            var uid = Guid.NewGuid().ToString();
            controller.ControllerContext = CreateContext(
                null,
                null,
                new Claim(ClaimTypes.NameIdentifier, uid),
                new Claim(JwtRegisteredClaimNames.Email, "alt@zentric.local"),
                new Claim(JwtRegisteredClaimNames.Name, "Nombre JWT"),
                new Claim("role", "Seller"));
            var richMe = Assert.IsType<OkObjectResult>(controller.Me());
            var richUser = Assert.IsType<CurrentUserResponse>(richMe.Value);
            Assert.Equal(uid, richUser.UserId);
            Assert.Equal("alt@zentric.local", richUser.Email);
            Assert.Equal("Nombre JWT", richUser.FullName);
            Assert.Equal("Seller", richUser.Role);

            mediator.Setup(m => m.Send(It.IsAny<ForgotPasswordCommand>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<bool>.Success(true));
            var forgot = Assert.IsType<OkObjectResult>(await controller.ForgotPassword(new ForgotPasswordRequest("x@y.com")));
            Assert.Contains("recibirás un enlace", Assert.IsType<ForgotPasswordResponse>(forgot.Value).Message);

            mediator.Setup(m => m.Send(It.IsAny<ValidateResetTokenQuery>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<bool>.Failure("expired"));
            Assert.IsType<BadRequestObjectResult>(await controller.ValidateResetToken("bad"));

            mediator.Setup(m => m.Send(It.IsAny<ValidateResetTokenQuery>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<bool>.Success(true));
            var validToken = Assert.IsType<OkObjectResult>(await controller.ValidateResetToken("ok"));
            Assert.True(Assert.IsType<ValidateResetTokenResponse>(validToken.Value).Valid);

            mediator.Setup(m => m.Send(It.IsAny<ResetPasswordCommand>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<bool>.Failure("invalid"));
            Assert.IsType<BadRequestObjectResult>(await controller.ResetPassword(new ResetPasswordRequest("bad", "NewPass123")));

            mediator.Setup(m => m.Send(It.IsAny<ResetPasswordCommand>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<bool>.Success(true));
            Assert.IsType<OkObjectResult>(await controller.ResetPassword(new ResetPasswordRequest("ok", "NewPass123")));
        }

        // ==================== 6. InventoriesController & WarehousesController ====================

        /// <summary>
        /// Objetivo: Verificar InventoriesController y WarehousesController en rutas 401, conversión Seller en CreateWarehouse y fallos 400/404.
        /// Entradas: Peticiones sin identidad, Seller creando bodega, Admin creando bodega y errores de IMediator.
        /// Aserciones: Seller fuerza WarehouseType.Vendor y VendorId=userId; 401 sin identidad; 200/204/400/404 según resultado.
        /// </summary>
        [Fact(DisplayName = "7. InventoriesController y WarehousesController: 401, forzado de bodega Seller y mapeo 200/204/400/404")]
        public async Task InventoriesAndWarehousesControllers_AllBranches_HandledCorrectly()
        {
            var (mediatorAnon, currentUserAnon) = CreateMocks(null);
            var anonInv = new InventoriesController(mediatorAnon.Object, currentUserAnon.Object) { ControllerContext = CreateContext(null, null) };
            var anonWh = new WarehousesController(mediatorAnon.Object, currentUserAnon.Object) { ControllerContext = CreateContext(null, null) };

            Assert.IsType<UnauthorizedObjectResult>(await anonInv.AddStock(new AddStockCommand(Guid.NewGuid(), Guid.NewGuid(), 1, Guid.Empty, UserRole.Seller)));
            Assert.IsType<UnauthorizedObjectResult>(await anonInv.GetInventories());
            Assert.IsType<UnauthorizedObjectResult>(await anonInv.GetInventoryByVariant(Guid.NewGuid()));
            Assert.IsType<UnauthorizedObjectResult>(await anonInv.AdjustInventory(Guid.NewGuid(), new InventoriesController.AdjustInventoryRequest(1, "reason")));
            Assert.IsType<UnauthorizedObjectResult>(await anonInv.DeleteInventory(Guid.NewGuid()));

            Assert.IsType<UnauthorizedObjectResult>(await anonWh.CreateWarehouse(new CreateWarehouseCommand("B", "L", 10, WarehouseType.Marketplace, null)));
            Assert.IsType<UnauthorizedObjectResult>(await anonWh.GetWarehouses());
            Assert.IsType<UnauthorizedObjectResult>(await anonWh.GetWarehouseById(Guid.NewGuid()));
            Assert.IsType<UnauthorizedObjectResult>(await anonWh.UpdateWarehouse(Guid.NewGuid(), new UpdateWarehouseRequest("B", "L", 10, true)));

            var sellerId = Guid.NewGuid();
            var invId = Guid.NewGuid();
            var (mediator, currentUser) = CreateMocks(sellerId);
            var invCtrl = new InventoriesController(mediator.Object, currentUser.Object) { ControllerContext = CreateContext(sellerId, UserRole.Seller) };
            var whCtrl = new WarehousesController(mediator.Object, currentUser.Object) { ControllerContext = CreateContext(sellerId, UserRole.Seller) };

            mediator.Setup(m => m.Send(It.IsAny<AddStockCommand>(), It.IsAny<CancellationToken>())).ReturnsAsync(Result<Guid>.Success(invId));
            Assert.IsType<OkObjectResult>(await invCtrl.AddStock(new AddStockCommand(Guid.NewGuid(), Guid.NewGuid(), 5, Guid.Empty, UserRole.Buyer)));

            mediator.Setup(m => m.Send(It.Is<GetInventoriesQuery>(q => q.Page == 0), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<PagedResult<InventoryDto>>.Failure("err"));
            Assert.IsType<BadRequestObjectResult>(await invCtrl.GetInventories());

            mediator.Setup(m => m.Send(It.IsAny<GetInventoryByVariantQuery>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<IReadOnlyList<InventoryDto>>.NotFound("missing"));
            Assert.IsType<NotFoundObjectResult>(await invCtrl.GetInventoryByVariant(Guid.NewGuid()));

            mediator.Setup(m => m.Send(It.IsAny<AdjustInventoryCommand>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<AdjustInventoryResult>.Failure("invalid count"));
            Assert.IsType<BadRequestObjectResult>(await invCtrl.AdjustInventory(invId, new InventoriesController.AdjustInventoryRequest(1, "conteo")));

            mediator.Setup(m => m.Send(It.IsAny<DeleteInventoryCommand>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result.Success());
            Assert.IsType<NoContentResult>(await invCtrl.DeleteInventory(invId));

            // Seller creando bodega -> fuerza Vendor + VendorId = sellerId
            mediator.Setup(m => m.Send(
                    It.Is<CreateWarehouseCommand>(c => c.Type == WarehouseType.Vendor && c.VendorId == sellerId),
                    It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<Guid>.Success(Guid.NewGuid()));
            Assert.IsType<OkObjectResult>(await whCtrl.CreateWarehouse(new CreateWarehouseCommand("Mi Bodega", "Cali", 100, WarehouseType.Marketplace, null)));

            // Admin creando bodega -> conserva Marketplace y VendorId null
            whCtrl.ControllerContext = CreateContext(sellerId, UserRole.Administrator);
            mediator.Setup(m => m.Send(
                    It.Is<CreateWarehouseCommand>(c => c.Type == WarehouseType.Marketplace && c.VendorId == null),
                    It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<Guid>.Failure("duplicate"));
            Assert.IsType<BadRequestObjectResult>(await whCtrl.CreateWarehouse(new CreateWarehouseCommand("Hub", "Bogotá", 500, WarehouseType.Marketplace, null)));

            mediator.Setup(m => m.Send(It.IsAny<GetWarehousesQuery>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<PagedResult<WarehouseDto>>.Failure("forbidden vendor"));
            Assert.IsType<BadRequestObjectResult>(await whCtrl.GetWarehouses());

            mediator.Setup(m => m.Send(It.IsAny<GetWarehouseByIdQuery>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<WarehouseDto>.NotFound("missing"));
            Assert.IsType<NotFoundObjectResult>(await whCtrl.GetWarehouseById(Guid.NewGuid()));

            mediator.Setup(m => m.Send(It.IsAny<UpdateWarehouseCommand>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result.Success());
            Assert.IsType<OkResult>(await whCtrl.UpdateWarehouse(Guid.NewGuid(), new UpdateWarehouseRequest("Hub 2", "Bogotá", 600, true)));
        }

        // ==================== 7. UsersController & BillingController ====================

        /// <summary>
        /// Objetivo: Verificar UsersController (403 no-Buyer sin Admin, auto-registro Buyer, Admin creando Seller, perfil 401/200) y BillingController (401/404/200 PDF).
        /// Entradas: Comandos de creación de usuarios por rol, consultas de perfil y descarga de PDF de factura.
        /// Aserciones: 403 con título exacto para no-Admin, FileContentResult application/pdf en GetInvoicePdf y mapeo correcto de errores.
        /// </summary>
        [Fact(DisplayName = "8. UsersController y BillingController: 403 por rol, perfil 401/200 y descarga PDF")]
        public async Task UsersAndBillingControllers_AllBranches_HandledCorrectly()
        {
            var userId = Guid.NewGuid();
            var (mediator, currentUser) = CreateMocks(userId);
            var usersCtrl = new UsersController(mediator.Object, currentUser.Object)
            {
                ControllerContext = CreateContext(null, null),
                ProblemDetailsFactory = new StubProblemDetailsFactory()
            };

            // No autenticado intentando registrar Seller -> 403
            var forbiddenResult = Assert.IsType<ObjectResult>(await usersCtrl.CreateUser(
                new CreateUserCommand("DOC-1", "Valeria Mendoza", "v@zentric.local", "Pass12345!", UserRole.Seller)));
            Assert.Equal(StatusCodes.Status403Forbidden, forbiddenResult.StatusCode);
            Assert.Equal("Only an administrator can register this role", Assert.IsType<ProblemDetails>(forbiddenResult.Value).Title);

            // Auto-registro Buyer -> permitido
            mediator.Setup(m => m.Send(It.Is<CreateUserCommand>(c => c.Role == UserRole.Buyer), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<Guid>.Success(userId));
            Assert.IsType<OkObjectResult>(await usersCtrl.CreateUser(
                new CreateUserCommand("DOC-2", "Andrés Castillo", "b@zentric.local", "Pass12345!", UserRole.Buyer)));

            // Admin registrando Seller -> permitido
            usersCtrl.ControllerContext = CreateContext(userId, UserRole.Administrator);
            mediator.Setup(m => m.Send(It.Is<CreateUserCommand>(c => c.Role == UserRole.Seller), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<Guid>.Failure("dup email"));
            Assert.IsType<BadRequestObjectResult>(await usersCtrl.CreateUser(
                new CreateUserCommand("DOC-3", "Valeria Mendoza", "v@zentric.local", "Pass12345!", UserRole.Seller)));

            mediator.Setup(m => m.Send(It.IsAny<GetUsersQuery>(), It.IsAny<CancellationToken>())).ReturnsAsync(Result<PagedResult<UserDto>>.Failure("err"));
            Assert.IsType<BadRequestObjectResult>(await usersCtrl.GetUsers());

            mediator.Setup(m => m.Send(It.IsAny<GetUserByIdQuery>(), It.IsAny<CancellationToken>())).ReturnsAsync(Result<UserDto>.NotFound("missing"));
            Assert.IsType<NotFoundObjectResult>(await usersCtrl.GetUserById(userId));

            mediator.Setup(m => m.Send(It.IsAny<BlockUserCommand>(), It.IsAny<CancellationToken>())).ReturnsAsync(Result.Success());
            Assert.IsType<OkResult>(await usersCtrl.BlockUser(userId));

            mediator.Setup(m => m.Send(It.IsAny<ActivateUserCommand>(), It.IsAny<CancellationToken>())).ReturnsAsync(Result.Failure("already active"));
            Assert.IsType<BadRequestObjectResult>(await usersCtrl.ActivateUser(userId));

            currentUser.Setup(u => u.UserId).Returns((Guid?)null);
            Assert.IsType<UnauthorizedObjectResult>(await usersCtrl.GetProfile());
            Assert.IsType<UnauthorizedObjectResult>(await usersCtrl.UpdateProfile(new UpdateUserProfileRequest("Ana Gómez")));

            currentUser.Setup(u => u.UserId).Returns(userId);
            mediator.Setup(m => m.Send(It.IsAny<GetUserProfileQuery>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<UserProfileDto>.NotFound("missing"));
            Assert.IsType<NotFoundObjectResult>(await usersCtrl.GetProfile());

            // BillingController
            var billingAnon = new BillingController(mediator.Object, CreateMocks(null).CurrentUser.Object) { ControllerContext = CreateContext(null, null) };
            Assert.IsType<UnauthorizedObjectResult>(await billingAnon.GetInvoices());
            Assert.IsType<UnauthorizedObjectResult>(await billingAnon.GetInvoicesByOrder(Guid.NewGuid()));
            Assert.IsType<UnauthorizedObjectResult>(await billingAnon.GetInvoicePdf(Guid.NewGuid()));

            var billingCtrl = new BillingController(mediator.Object, currentUser.Object) { ControllerContext = CreateContext(userId, UserRole.Buyer) };
            mediator.Setup(m => m.Send(It.IsAny<GenerateInvoicesCommand>(), It.IsAny<CancellationToken>())).ReturnsAsync(Result<bool>.Failure("unpaid"));
            Assert.IsType<BadRequestObjectResult>(await billingCtrl.GenerateInvoices(Guid.NewGuid()));

            mediator.Setup(m => m.Send(It.IsAny<AnnullMasterInvoiceCommand>(), It.IsAny<CancellationToken>())).ReturnsAsync(Result.NotFound("missing"));
            Assert.IsType<NotFoundObjectResult>(await billingCtrl.AnnullMasterInvoice(Guid.NewGuid(), new AnnullMasterInvoiceRequest("chargeback")));

            mediator.Setup(m => m.Send(It.IsAny<GetInvoicePdfQuery>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result<InvoicePdfResult>.Success(new InvoicePdfResult(new byte[] { 0x25, 0x50, 0x44, 0x46 }, "factura.pdf", "application/pdf")));
            var pdfFile = Assert.IsType<FileContentResult>(await billingCtrl.GetInvoicePdf(Guid.NewGuid()));
            Assert.Equal("application/pdf", pdfFile.ContentType);
            Assert.Equal("factura.pdf", pdfFile.FileDownloadName);
        }

        // ==================== 8. BuyerFavoritesController, SellerPayoutsController & SellerProfileController ====================

        /// <summary>
        /// Objetivo: Cubrir ramas de BuyerFavoritesController (401, Guid.Empty 400, 404, Price nulo, reseñas/stock y re-agregado idempotente).
        /// Entradas: ZentricDbContext InMemory con producto con reseñas y existencias, más peticiones con y sin identidad.
        /// Aserciones: Responde 401/400/404/200/204 con cálculos de calificación y stock exactos.
        /// </summary>
        [Fact(DisplayName = "9. BuyerFavoritesController: Cubre 401, 400 Guid.Empty, 404, agregados y re-agregado idempotente")]
        public async Task BuyerFavoritesController_AllBranches_HandledCorrectly()
        {
            await using var db = CreateInMemoryDb();
            var (_, currentUserAnon) = CreateMocks(null);
            var anonCtrl = new BuyerFavoritesController(db, currentUserAnon.Object);
            Assert.IsType<UnauthorizedObjectResult>(await anonCtrl.GetFavorites(CancellationToken.None));
            Assert.IsType<UnauthorizedObjectResult>(await anonCtrl.AddFavorite(new AddBuyerFavoriteRequest(Guid.NewGuid()), CancellationToken.None));
            Assert.IsType<UnauthorizedObjectResult>(await anonCtrl.RemoveFavorite(Guid.NewGuid(), CancellationToken.None));

            var userId = Guid.NewGuid();
            var prodId = Guid.NewGuid();
            var variantId = Guid.NewGuid();
            db.Products.Add(new ProductDbModel
            {
                Id = prodId,
                VendorId = Guid.NewGuid(),
                Name = "Monitor 4K",
                Description = "IPS",
                Price = new MoneyDbModel { Amount = 1_200_000m, Currency = "COP" },
                Type = ProductType.Physical,
                Status = ProductStatus.Published,
                Variants = new List<ProductVariantDbModel>
                {
                    new() { Id = variantId, ProductId = prodId, Sku = "MON-1", IsActive = true }
                }
            });
            db.Reviews.Add(new ReviewDbModel { Id = Guid.NewGuid(), ProductId = prodId, UserId = userId, Rating = 5, BuyerName = "Ana" });
            db.Inventories.Add(new InventoryDbModel { Id = Guid.NewGuid(), VariantId = variantId, WarehouseId = Guid.NewGuid(), AvailableQuantity = 7 });
            await db.SaveChangesAsync();

            var (_, currentUser) = CreateMocks(userId);
            var ctrl = new BuyerFavoritesController(db, currentUser.Object);

            Assert.IsType<BadRequestObjectResult>(await ctrl.AddFavorite(new AddBuyerFavoriteRequest(Guid.Empty), CancellationToken.None));
            Assert.IsType<NotFoundObjectResult>(await ctrl.AddFavorite(new AddBuyerFavoriteRequest(Guid.NewGuid()), CancellationToken.None));

            var addedOk = Assert.IsType<OkObjectResult>(await ctrl.AddFavorite(new AddBuyerFavoriteRequest(prodId), CancellationToken.None));
            var addedDto = Assert.IsType<BuyerFavoriteItemDto>(addedOk.Value);
            Assert.Equal(5m, addedDto.AverageRating);
            Assert.Equal(1, addedDto.ReviewsCount);

            var idempotentOk = Assert.IsType<OkObjectResult>(await ctrl.AddFavorite(new AddBuyerFavoriteRequest(prodId), CancellationToken.None));
            Assert.Equal(addedDto.Id, Assert.IsType<BuyerFavoriteItemDto>(idempotentOk.Value).Id);

            var listOk = Assert.IsType<OkObjectResult>(await ctrl.GetFavorites(CancellationToken.None));
            var list = Assert.IsType<List<BuyerFavoriteItemDto>>(listOk.Value);
            var item = Assert.Single(list);
            Assert.Equal(7, item.AvailableQuantity);

            Assert.IsType<NoContentResult>(await ctrl.RemoveFavorite(prodId, CancellationToken.None));
            Assert.IsType<NoContentResult>(await ctrl.RemoveFavorite(prodId, CancellationToken.None));
        }

        /// <summary>
        /// Objetivo: Cubrir ramas de SellerPayoutsController: 401, cálculo de saldo excluyendo Rejected e incluyendo Pending, resumen bancario enmascarado/fallback y validaciones.
        /// Entradas: Facturas VendorDetail Issued, retiros Pending/Rejected, cuenta bancaria corta/nula y peticiones de retiro/cuenta.
        /// Aserciones: Saldos exactos, mensajes de error 400 COP y actualización de cuenta bancaria.
        /// </summary>
        [Fact(DisplayName = "10. SellerPayoutsController: Cubre cálculo de saldos, Rejected/Pending, enmascarado y validaciones")]
        public async Task SellerPayoutsController_AllBranches_HandledCorrectly()
        {
            await using var db = CreateInMemoryDb();
            var (_, currentUserAnon) = CreateMocks(null);
            var anonCtrl = new SellerPayoutsController(db, currentUserAnon.Object);
            Assert.IsType<UnauthorizedObjectResult>(await anonCtrl.GetSummary(CancellationToken.None));
            Assert.IsType<UnauthorizedObjectResult>(await anonCtrl.GetHistory(CancellationToken.None));
            Assert.IsType<UnauthorizedObjectResult>(await anonCtrl.RequestPayout(new RequestPayoutRequest(1000m), CancellationToken.None));
            Assert.IsType<UnauthorizedObjectResult>(await anonCtrl.SaveBankAccount(new SaveSellerBankAccountRequest("B", "A", "1", "H", "D"), CancellationToken.None));

            var sellerId = Guid.NewGuid();
            db.Invoices.Add(new InvoiceDbModel
            {
                Id = Guid.NewGuid(),
                CustomerOrderId = Guid.NewGuid(),
                VendorId = sellerId,
                Type = InvoiceType.VendorDetail,
                Status = InvoiceStatus.Issued,
                TotalAmount = new MoneyDbModel { Amount = 500_000m, Currency = "COP" },
                IssuedAt = DateTime.UtcNow
            });
            db.SellerPayouts.AddRange(
                new SellerPayoutDbModel { Id = Guid.NewGuid(), SellerId = sellerId, Amount = 100_000m, Currency = "COP", Status = "Pending", BankSummary = "B", ReferenceNumber = "R1", RequestedAt = DateTime.UtcNow },
                new SellerPayoutDbModel { Id = Guid.NewGuid(), SellerId = sellerId, Amount = 900_000m, Currency = "COP", Status = "Rejected", BankSummary = "B", ReferenceNumber = "R2", RequestedAt = DateTime.UtcNow });
            await db.SaveChangesAsync();

            var (_, currentUser) = CreateMocks(sellerId);
            var ctrl = new SellerPayoutsController(db, currentUser.Object);

            // Sin cuenta bancaria: saldo disponible = 500k - 100k = 400k (Rejected ignorado)
            var summary = Assert.IsType<SellerPayoutSummaryDto>(Assert.IsType<OkObjectResult>(await ctrl.GetSummary(CancellationToken.None)).Value);
            Assert.Equal(500_000m, summary.TotalSettled);
            Assert.Equal(100_000m, summary.PendingOrdersCredit);
            Assert.Equal(400_000m, summary.AvailableBalance);
            Assert.Null(summary.BankAccount);

            Assert.IsType<BadRequestObjectResult>(await ctrl.RequestPayout(new RequestPayoutRequest(0m), CancellationToken.None));
            var exceedBad = Assert.IsType<BadRequestObjectResult>(await ctrl.RequestPayout(new RequestPayoutRequest(450_000m), CancellationToken.None));
            Assert.Contains("excede tu saldo disponible", Assert.IsType<ProblemDetails>(exceedBad.Value).Detail);

            // Retiro válido sin cuenta bancaria usa resumen por defecto
            var payoutDefault = Assert.IsType<SellerPayoutDto>(Assert.IsType<OkObjectResult>(
                await ctrl.RequestPayout(new RequestPayoutRequest(150_000m, null), CancellationToken.None)).Value);
            Assert.Equal("Bancolombia - Cuenta comercial predeterminada", payoutDefault.BankSummary);
            Assert.Equal("COP", payoutDefault.Currency);

            // Validación de campos vacíos y creación + actualización de cuenta bancaria
            Assert.IsType<BadRequestObjectResult>(await ctrl.SaveBankAccount(
                new SaveSellerBankAccountRequest(" ", "Ahorros", "1234", "Titular", "900"), CancellationToken.None));

            Assert.IsType<OkObjectResult>(await ctrl.SaveBankAccount(
                new SaveSellerBankAccountRequest("Nequi", "Ahorros", "12", "Titular", "900"), CancellationToken.None));
            var updatedBank = Assert.IsType<SellerBankAccountDto>(Assert.IsType<OkObjectResult>(
                await ctrl.SaveBankAccount(
                    new SaveSellerBankAccountRequest("Bancolombia", "Corriente", "98765432", "Titular 2", "901"), CancellationToken.None)).Value);
            Assert.Equal("Bancolombia", updatedBank.BankName);

            var payoutWithBank = Assert.IsType<SellerPayoutDto>(Assert.IsType<OkObjectResult>(
                await ctrl.RequestPayout(new RequestPayoutRequest(50_000m, "COP"), CancellationToken.None)).Value);
            Assert.Contains("terminada en 5432", payoutWithBank.BankSummary);

            var history = Assert.IsType<List<SellerPayoutDto>>(Assert.IsType<OkObjectResult>(await ctrl.GetHistory(CancellationToken.None)).Value);
            Assert.Equal(4, history.Count);
        }

        /// <summary>
        /// Objetivo: Cubrir ramas de SellerProfileController: 401, auto-creación desde usuario con truncado a 150 chars, fallback 'Mi Tienda Oficial' y validaciones de UpdateProfile.
        /// Entradas: Mocks de ISellerProfileRepository e IUserRepository con usuario nulo, nombre largo y perfil existente.
        /// Aserciones: Trunca nombre a 150 caracteres, usa fallback cuando user es null y rechaza blanco o >150 chars con 400.
        /// </summary>
        [Fact(DisplayName = "11. SellerProfileController: Cubre 401, truncado 150 chars, fallback usuario nulo y creación/actualización")]
        public async Task SellerProfileController_AllBranches_HandledCorrectly()
        {
            var profileRepo = new Mock<ISellerProfileRepository>();
            var userRepo = new Mock<IUserRepository>();
            var (_, currentUserAnon) = CreateMocks(null);
            var anonCtrl = new SellerProfileController(profileRepo.Object, userRepo.Object, currentUserAnon.Object);

            Assert.IsType<UnauthorizedObjectResult>(await anonCtrl.GetProfile(CancellationToken.None));
            Assert.IsType<UnauthorizedObjectResult>(await anonCtrl.UpdateProfile(new UpdateSellerProfileRequest("Store", null), CancellationToken.None));

            var sellerId = Guid.NewGuid();
            var (_, currentUser) = CreateMocks(sellerId);
            var ctrl = new SellerProfileController(profileRepo.Object, userRepo.Object, currentUser.Object);

            // Auto-creación con usuario nulo -> "Mi Tienda Oficial"
            profileRepo.Setup(r => r.GetByUserIdAsync(sellerId, It.IsAny<CancellationToken>())).ReturnsAsync((SellerProfile?)null);
            userRepo.Setup(r => r.GetByIdAsync(sellerId)).ReturnsAsync((User?)null);
            var fallbackDto = Assert.IsType<SellerProfileDto>(Assert.IsType<OkObjectResult>(await ctrl.GetProfile(CancellationToken.None)).Value);
            Assert.Equal("Mi Tienda Oficial", fallbackDto.StoreName);

            // Auto-creación con nombre muy largo -> truncado exacto a 150 chars
            var longUser = new User("DOC-L", new FullName(new string('X', 80), new string('Y', 80)), new Email("long@zentric.local"), "h", UserRole.Seller);
            userRepo.Setup(r => r.GetByIdAsync(sellerId)).ReturnsAsync(longUser);
            var truncatedDto = Assert.IsType<SellerProfileDto>(Assert.IsType<OkObjectResult>(await ctrl.GetProfile(CancellationToken.None)).Value);
            Assert.Equal(150, truncatedDto.StoreName.Length);

            // UpdateProfile validaciones + creación + actualización
            Assert.IsType<BadRequestObjectResult>(await ctrl.UpdateProfile(new UpdateSellerProfileRequest("   ", null), CancellationToken.None));
            Assert.IsType<BadRequestObjectResult>(await ctrl.UpdateProfile(new UpdateSellerProfileRequest(new string('Z', 151), null), CancellationToken.None));

            var createdDto = Assert.IsType<SellerProfileDto>(Assert.IsType<OkObjectResult>(
                await ctrl.UpdateProfile(new UpdateSellerProfileRequest("Nueva Tienda", "https://logo.test/1.png"), CancellationToken.None)).Value);
            Assert.Equal("Nueva Tienda", createdDto.StoreName);
            profileRepo.Verify(r => r.AddAsync(It.IsAny<SellerProfile>(), It.IsAny<CancellationToken>()), Times.AtLeast(3));

            var existingProfile = new SellerProfile(sellerId, "Vieja", null);
            profileRepo.Setup(r => r.GetByUserIdAsync(sellerId, It.IsAny<CancellationToken>())).ReturnsAsync(existingProfile);
            var updatedDto = Assert.IsType<SellerProfileDto>(Assert.IsType<OkObjectResult>(
                await ctrl.UpdateProfile(new UpdateSellerProfileRequest("Actualizada", null), CancellationToken.None)).Value);
            Assert.Equal("Actualizada", updatedDto.StoreName);
            profileRepo.Verify(r => r.UpdateAsync(existingProfile, It.IsAny<CancellationToken>()), Times.Once);
        }
    }
}
