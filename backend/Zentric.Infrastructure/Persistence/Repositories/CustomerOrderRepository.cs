using System;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Zentric.Domain.Orders.Ports;
using Zentric.Domain.Orders;
using Zentric.Domain.Orders.Enums;
using Zentric.Infrastructure.Persistence.Mappers;
using Zentric.Infrastructure.Persistence.Models;

namespace Zentric.Infrastructure.Persistence.Repositories
{
    public class CustomerOrderRepository : ICustomerOrderRepository
    {
        private readonly ZentricDbContext _dbContext;

        public CustomerOrderRepository(ZentricDbContext dbContext)
        {
            _dbContext = dbContext;
        }

        public async Task<CustomerOrder?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default)
        {
            // AsNoTracking: el agregado se devuelve como objeto de dominio
            // independiente. Si la entidad quedara rastreada, un Update posterior
            // del mismo grafo fallaria con "another instance with the same key
            // value is already being tracked".
            var dbModel = await _dbContext.CustomerOrders
                .AsNoTracking()
                .AsSplitQuery()
                .Include(o => o.Items)
                .Include(o => o.DigitalDeliveries)
                .FirstOrDefaultAsync(o => o.Id == id, cancellationToken);
            return dbModel == null ? null : CustomerOrderMapper.ToDomain(dbModel);
        }

        public async Task<CustomerOrder?> GetByIdForBuyerAsync(
            Guid id, Guid buyerId, CancellationToken cancellationToken = default)
        {
            // El filtro por BuyerId va en la consulta, no despues: asi el pedido
            // de otro comprador nunca llega a materializarse.
            var dbModel = await _dbContext.CustomerOrders
                .AsNoTracking()
                .AsSplitQuery()
                .Include(o => o.Items)
                .Include(o => o.DigitalDeliveries)
                .FirstOrDefaultAsync(o => o.Id == id && o.BuyerId == buyerId, cancellationToken);

            return dbModel == null ? null : CustomerOrderMapper.ToDomain(dbModel);
        }

        public async Task<CustomerOrder?> GetByIdForVendorAsync(
            Guid id, Guid vendorId, CancellationToken cancellationToken = default)
        {
            // El filtro va en la consulta: un pedido sin lineas del vendedor no
            // se materializa, igual que en GetByIdForBuyerAsync.
            var dbModel = await _dbContext.CustomerOrders
                .AsNoTracking()
                .AsSplitQuery()
                .Include(o => o.Items)
                .Include(o => o.DigitalDeliveries)
                .FirstOrDefaultAsync(
                    o => o.Id == id && o.Items.Any(i => i.VendorId == vendorId),
                    cancellationToken);

            return dbModel == null ? null : CustomerOrderMapper.ToDomain(dbModel);
        }

        public async Task<IReadOnlyList<CustomerOrder>> GetListAsync(
            Guid? buyerId, Guid? vendorId, OrderStatus? status, CancellationToken cancellationToken = default)
        {
            // Los filtros van en la consulta. Traer todo y descartar en memoria daria el
            // mismo resultado visible, pero moveria por la base los pedidos que el llamante no
            // puede ver: eso es exactamente la superficie de datos que la propiedad oculta.
            // Tipo explicito: con "var" el compilador no logra resolver los Where encadenados sobre
            // una consulta que ya trae Include, y el error aparece lejos de la causa.
            IQueryable<CustomerOrderDbModel> query = _dbContext.CustomerOrders
                .AsNoTracking()
                .AsSplitQuery()
                .Include(o => o.Items)
                .Include(o => o.DigitalDeliveries);

            if (buyerId.HasValue)
            {
                query = query.Where(o => o.BuyerId == buyerId.Value);
            }

            if (vendorId.HasValue)
            {
                // El vendedor participa si alguna linea es suya. Es el mismo criterio que
                // GetByIdForVendorAsync, para que listar y abrir no discrepen.
                var vendor = vendorId.Value;
                query = query.Where(o => o.Items.Any(i => i.VendorId == vendor));
            }

            if (status.HasValue)
            {
                query = query.Where(o => o.Status == status.Value);
            }

            // Del mas reciente al mas antiguo: es lo que espera una lista de pedidos, donde lo
            // relevante es lo de arriba. El desempate por Id evita que dos pedidos del mismo
            // instante cambien de orden entre paginas.
            var list = await query
                .OrderByDescending(o => o.CreatedAt)
                .ThenByDescending(o => o.Id)
                .ToListAsync(cancellationToken);

            return list.Select(CustomerOrderMapper.ToDomain).ToList();
        }

        public async Task<IReadOnlyList<CustomerOrder>> GetExpiredOrdersAsync(DateTime threshold, CancellationToken cancellationToken = default)
        {
            var list = await _dbContext.CustomerOrders
                .AsNoTracking()
                .AsSplitQuery()
                .Include(o => o.Items)
                .Include(o => o.DigitalDeliveries)
                .Where(o => (o.Status == OrderStatus.Cart || o.Status == OrderStatus.PendingPayment) && o.CheckoutStartedAt.HasValue && o.CheckoutStartedAt.Value < threshold)
                .ToListAsync(cancellationToken);

            return list.Select(CustomerOrderMapper.ToDomain).ToList();
        }

        public Task AddAsync(CustomerOrder order, CancellationToken cancellationToken = default)
        {
            var dbModel = CustomerOrderMapper.ToDbModel(order);
            _dbContext.CustomerOrders.Add(dbModel);
            return Task.CompletedTask;
        }

        public Task UpdateAsync(CustomerOrder order, CancellationToken cancellationToken = default)
        {
            // GetByIdAsync lee con AsNoTracking, asi que el agregado de dominio es
            // un objeto independiente y su escritura no colisiona con el
            // IdentityMap de EF Core.
            //
            // Actualiza cabecera y sincroniza coleccion de lineas.
            var tracked = _dbContext.CustomerOrders
                .AsSplitQuery()
                .Include(o => o.Items)
                .Include(o => o.DigitalDeliveries)
                .FirstOrDefault(o => o.Id == order.Id);

            if (tracked == null)
            {
                // El pedido no existe todavia: se inserta completo.
                _dbContext.CustomerOrders.Add(CustomerOrderMapper.ToDbModel(order));
                return Task.CompletedTask;
            }

            tracked.BuyerId = order.BuyerId;
            tracked.Status = order.Status;
            tracked.CreatedAt = order.CreatedAt;
            tracked.UpdatedAt = order.UpdatedAt;
            tracked.CheckoutStartedAt = order.CheckoutStartedAt;
            tracked.CancellationCause = (int?)order.CancellationCause;
            tracked.CancellationReason = order.CancellationReason;

            var incoming = order.Items
                .Select(i => new OrderItemDbModel
                {
                    Id = i.Id,
                    CustomerOrderId = order.Id,
                    VariantId = i.VariantId,
                    VendorId = i.VendorId,
                    Quantity = i.Quantity,
                    UnitPrice = new MoneyDbModel { Amount = i.UnitPrice.Amount, Currency = i.UnitPrice.Currency },
                    DeliveredAt = i.DeliveredAt
                })
                .ToList();

            var incomingIds = incoming.Select(i => i.Id).ToHashSet();

            // Eliminar las lineas que el agregado ya no contiene.
            var toRemove = _dbContext.Set<OrderItemDbModel>()
                .Where(e => e.CustomerOrderId == order.Id && !incomingIds.Contains(e.Id))
                .ToList();

            if (toRemove.Count > 0)
            {
                _dbContext.RemoveRange(toRemove);
            }

            // Agregar las lineas nuevas; las que ya existen se actualizan a traves
            // de la instancia que el DbContext tiene rastreada.
            var existingLines = _dbContext.Set<OrderItemDbModel>()
                .Where(e => e.CustomerOrderId == order.Id)
                .ToDictionary(e => e.Id);

            foreach (var item in incoming)
            {
                if (existingLines.TryGetValue(item.Id, out var current))
                {
                    current.VariantId = item.VariantId;
                    current.Quantity = item.Quantity;
                    current.UnitPrice = item.UnitPrice;
                    current.DeliveredAt = item.DeliveredAt;
                }
                else
                {
                    _dbContext.Set<OrderItemDbModel>().Add(item);
                }
            }

            // Reconciliar la coleccion de entregas digitales (CA).
            var incomingDd = order.DigitalDeliveries
                .Select(dd => new DigitalDeliveryRecordDbModel
                {
                    Id = dd.Id,
                    OrderId = dd.OrderId,
                    OrderItemId = dd.OrderItemId,
                    ProductId = dd.ProductId,
                    VariantId = dd.VariantId,
                    ProductName = dd.ProductName,
                    VariantSku = dd.VariantSku,
                    DeliveredAt = dd.DeliveredAt,
                    DeliveredBy = dd.DeliveredBy
                })
                .ToList();

            var incomingDdIds = incomingDd.Select(d => d.Id).ToHashSet();

            var toRemoveDd = _dbContext.Set<DigitalDeliveryRecordDbModel>()
                .Where(e => e.OrderId == order.Id && !incomingDdIds.Contains(e.Id))
                .ToList();

            if (toRemoveDd.Count > 0)
            {
                _dbContext.RemoveRange(toRemoveDd);
            }

            var existingDd = _dbContext.Set<DigitalDeliveryRecordDbModel>()
                .Where(e => e.OrderId == order.Id)
                .ToDictionary(e => e.Id);

            foreach (var dd in incomingDd)
            {
                if (existingDd.TryGetValue(dd.Id, out var currentDd))
                {
                    currentDd.OrderItemId = dd.OrderItemId;
                    currentDd.ProductId = dd.ProductId;
                    currentDd.VariantId = dd.VariantId;
                    currentDd.ProductName = dd.ProductName;
                    currentDd.VariantSku = dd.VariantSku;
                    currentDd.DeliveredAt = dd.DeliveredAt;
                    currentDd.DeliveredBy = dd.DeliveredBy;
                }
                else
                {
                    _dbContext.Set<DigitalDeliveryRecordDbModel>().Add(dd);
                }
            }

            return Task.CompletedTask;
        }
    }
}
