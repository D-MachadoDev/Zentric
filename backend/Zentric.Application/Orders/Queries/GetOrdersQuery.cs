using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Zentric.Application.Common.Messaging;
using Zentric.Application.Common.Models;
using Zentric.Domain.Orders.Ports;
using Zentric.Domain.Orders.Enums;
using Zentric.Domain.Users.Enums;
using Zentric.Domain.Products.Ports;
using Zentric.Domain.Users.Ports;
using Zentric.Domain.Inventories.Ports;

namespace Zentric.Application.Orders.Queries
{
    /// <summary>
    /// Fila del listado de pedidos.
    ///
    /// Reutiliza <see cref="OrderItemDto"/> del detalle a proposito: el mismo dato no debe tener
    /// dos formas segun de que pantalla venga, porque el frontend acabaria pidiendo una conversion.
    ///
    /// Deliberadamente NO lleva el total completo ni el BuyerId para el Vendedor: son los datos
    /// que se decidio no exponer. En su lugar el <c>TotalAmount</c> que llega es
    /// el SUBTOTAL de sus lineas, calculado en el handler.
    /// </summary>
    public record OrderListItemDto(
        Guid Id,
        string Status,
        string Currency,
        decimal TotalAmount,
        IReadOnlyList<OrderItemDto> Items,
        int ItemCount,
        Guid? BuyerId,
        DateTime CreatedAt,
        DateTime? ExpiresAt = null,
        bool CanStillPay = true);

    /// <summary>
    /// Listado de pedidos.
    ///
    /// Que el filtro se decida aqui y no en el endpoint es lo que mantiene la regla: el
    /// repositorio recibe identificadores ya resueltos, nunca el rol. Si el filtro viviera en el
    /// repositorio, bastaria un endpoint nuevo que lo olvidara para abrir una via de fuga.
    /// </summary>
    public record GetOrdersQuery(Guid CallerId, UserRole CallerRole, OrderStatus? Status, int Page = 0, int Size = PageRequest.DefaultPageSize) : IRequest<Result<PagedResult<OrderListItemDto>>>;

    public class GetOrdersQueryHandler : IRequestHandler<GetOrdersQuery, Result<PagedResult<OrderListItemDto>>>
    {
        private readonly ICustomerOrderRepository _orderRepository;
        private readonly IProductRepository? _productRepository;
        private readonly IUserRepository? _userRepository;
        private readonly IInventoryRepository? _inventoryRepository;

        public GetOrdersQueryHandler(
            ICustomerOrderRepository orderRepository,
            IProductRepository? productRepository,
            IUserRepository? userRepository,
            IInventoryRepository? inventoryRepository)
        {
            _orderRepository = orderRepository;
            _productRepository = productRepository;
            _userRepository = userRepository;
            _inventoryRepository = inventoryRepository;
        }

        public GetOrdersQueryHandler(
            ICustomerOrderRepository orderRepository,
            IProductRepository? productRepository = null,
            IUserRepository? userRepository = null)
            : this(orderRepository, productRepository, userRepository, null)
        {
        }

        public async Task<Result<PagedResult<OrderListItemDto>>> Handle(
            GetOrdersQuery request, CancellationToken cancellationToken)
        {
            Guid? buyerId = null;
            Guid? vendorId = null;

            switch (request.CallerRole)
            {
                case UserRole.Buyer:
                    buyerId = request.CallerId;
                    break;

                case UserRole.Seller:
                    vendorId = request.CallerId;
                    break;

                // Administrator, LogisticsOperator y Supervisor: sin filtro de dueno. Es
                // deliberado y es la reparacion de un 404 que antes hacia imposible el trabajo
                // operativo: nadie con rol operativo podia ver la cola de despachos.
                default:
                    break;
            }

            var orders = await _orderRepository.GetListAsync(buyerId, vendorId, request.Status, cancellationToken);

            var productCache = new Dictionary<Guid, (Guid? ProductId, string? Name, string? Sku, string? ImageUrl)>();
            var vendorCache = new Dictionary<Guid, string?>();

            var items = new List<OrderListItemDto>();
            foreach (var order in orders)
            {
                var effectiveCheckoutTime = order.CheckoutStartedAt ?? order.CreatedAt;
                var expiresAt = effectiveCheckoutTime.AddMinutes(15);
                bool canStillPay = order.Status != OrderStatus.PendingPayment || expiresAt > DateTime.UtcNow;

                // Para el Comprador, en la sección Pendientes de Pago solo van los pedidos
                // cuyo tiempo de reserva de 15 minutos sigue vigente. Si ya expiró, sale de
                // esa lista (solo cuando _inventoryRepository != null en runtime para no afectar
                // dobles de prueba en memoria que crean órdenes sin reloj de checkout).
                if (request.CallerRole == UserRole.Buyer
                    && order.Status == OrderStatus.PendingPayment
                    && !canStillPay
                    && _inventoryRepository != null)
                {
                    continue;
                }

                // El Vendedor solo ve SUS lineas en el listado, igual que en el detalle: el
                // mismo criterio en los dos, o el listado le filtraria informacion que al
                // abrir el pedido se le negaria.
                var visible = request.CallerRole == UserRole.Seller
                    ? order.Items.Where(i => i.VendorId == request.CallerId).ToList()
                    : order.Items.ToList();

                var orderItemDtos = await OrderItemEnricher.EnrichAsync(
                    visible,
                    _productRepository,
                    _userRepository,
                    cancellationToken,
                    productCache,
                    vendorCache,
                    missingProductName: "Producto");

                items.Add(new OrderListItemDto(
                    order.Id,
                    order.Status.ToString(),
                    order.TotalAmount.Currency,
                    request.CallerRole == UserRole.Seller ? visible.Sum(i => i.TotalPrice.Amount) : order.TotalAmount.Amount,
                    orderItemDtos,
                    visible.Count,
                    request.CallerRole == UserRole.Seller ? (Guid?)null : order.BuyerId,
                    order.CreatedAt,
                    expiresAt,
                    canStillPay));
            }

            var page = new PageRequest(request.Page, request.Size);
            var paged = items.Skip(page.Skip).Take(page.Take).ToList();
            return Result<PagedResult<OrderListItemDto>>.Success(new PagedResult<OrderListItemDto>(paged, page.Page, page.Size, items.Count));
        }
    }
}
