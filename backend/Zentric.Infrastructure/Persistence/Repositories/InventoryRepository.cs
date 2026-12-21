using System;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Zentric.Domain.Inventories.Ports;
using Zentric.Domain.Inventories;
using Zentric.Infrastructure.Persistence.Models;
using Zentric.Infrastructure.Persistence.Mappers;

namespace Zentric.Infrastructure.Persistence.Repositories
{
    public class InventoryRepository : IInventoryRepository
    {
        private readonly ZentricDbContext _dbContext;

        public InventoryRepository(ZentricDbContext dbContext)
        {
            _dbContext = dbContext;
        }

        public async Task<IReadOnlyList<Inventory>> GetListAsync(
            Guid? vendorId, CancellationToken cancellationToken = default)
        {
            IQueryable<InventoryDbModel> query = _dbContext.Inventories
                .AsNoTracking()
                .Where(i => i.DeletedAt == null);

            if (vendorId.HasValue)
            {
                // La existencia no guarda al vendedor: guarda la variante. Se resuelve por ahi, que
                // es donde vive el dueno del producto. Mismo criterio que el detalle.
                var vendor = vendorId.Value;
                query = query.Where(i => _dbContext.Products
                    .Any(p => p.VendorId == vendor && p.Variants.Any(v => v.Id == i.VariantId)));
            }

            // Ordena por variante y bodega para agrupar filas del mismo producto.
            var list = await query
                .OrderBy(i => i.VariantId)
                .ThenBy(i => i.WarehouseId)
                .ToListAsync(cancellationToken);

            return list.Select(InventoryMapper.ToDomain).ToList();
        }

        public async Task<(IReadOnlyList<InventoryListRow> Items, int TotalItems)> GetPagedAsync(
            Guid? vendorId,
            Guid? warehouseId,
            string? search,
            int skip,
            int take,
            CancellationToken cancellationToken = default)
        {
            // La identidad comercial se resuelve en el JOIN: producto y variante son
            // los duenos del nombre y del SKU. Una fila huerfana (variante borrada)
            // queda fuera del listado en lugar de mostrarse como un UUID.
            var query =
                from i in _dbContext.Inventories.AsNoTracking()
                join v in _dbContext.Set<ProductVariantDbModel>() on i.VariantId equals v.Id
                join p in _dbContext.Products.AsNoTracking() on v.ProductId equals p.Id
                where i.DeletedAt == null
                select new { Inventory = i, Variant = v, Product = p };

            if (vendorId.HasValue)
            {
                var vendor = vendorId.Value;
                query = query.Where(x => x.Product.VendorId == vendor);
            }

            if (warehouseId.HasValue)
            {
                var warehouse = warehouseId.Value;
                query = query.Where(x => x.Inventory.WarehouseId == warehouse);
            }

            if (!string.IsNullOrWhiteSpace(search))
            {
                var term = search.Trim().ToLowerInvariant();
                // EF Core IQueryable: StringComparison no se traduce a SQL; ToLower() garantiza lower() en Postgres/SQLite.
#pragma warning disable CA1862
                query = query.Where(x =>
                    x.Product.Name.ToLower().Contains(term) ||
                    x.Variant.Sku.ToLower().Contains(term));
#pragma warning restore CA1862
            }

            // El total se cuenta con los mismos filtros y antes del Skip/Take: un
            // contador calculado sobre la pagina mentiria sobre cuantas filas hay.
            var totalItems = await query.CountAsync(cancellationToken);

            var rows = await query
                .OrderBy(x => x.Inventory.VariantId)
                .ThenBy(x => x.Inventory.WarehouseId)
                .Skip(skip)
                .Take(take)
                .Select(x => new { x.Inventory, x.Product.Name, x.Variant.Sku })
                .ToListAsync(cancellationToken);

            var items = rows
                .Select(r => new InventoryListRow(InventoryMapper.ToDomain(r.Inventory), r.Name, r.Sku))
                .ToList();

            return (items, totalItems);
        }

        public async Task<Inventory?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default)
        {
            var dbModel = await _dbContext.Inventories
                .AsNoTracking()
                .FirstOrDefaultAsync(o => o.Id == id && o.DeletedAt == null, cancellationToken);
            return dbModel == null ? null : InventoryMapper.ToDomain(dbModel);
        }

        public Task AddAsync(Inventory inventory, CancellationToken cancellationToken = default)
        {
            var dbModel = InventoryMapper.ToDbModel(inventory);
            _dbContext.Inventories.Add(dbModel);
            return Task.CompletedTask;
        }

        public Task UpdateAsync(Inventory inventory, CancellationToken cancellationToken = default)
        {
            // Se actualiza la fila existente en lugar de llamar a DbSet.Update:
            // el checkout lee el stock y lo modifica dentro de la misma unidad de
            // trabajo, y Update provocaba un choque de clave en el IdentityMap.
            var tracked = _dbContext.Inventories
                .FirstOrDefault(i => i.Id == inventory.Id);

            if (tracked == null)
            {
                _dbContext.Inventories.Add(InventoryMapper.ToDbModel(inventory));
                return Task.CompletedTask;
            }

            tracked.VariantId = inventory.VariantId;
            tracked.WarehouseId = inventory.WarehouseId;
            tracked.AvailableQuantity = inventory.AvailableQuantity;
            tracked.ReservedQuantity = inventory.ReservedQuantity;
            tracked.DamagedQuantity = inventory.DamagedQuantity;
            tracked.UsedQuantity = inventory.UsedQuantity;
            tracked.UpdatedAt = inventory.UpdatedAt;
            tracked.DeletedAt = inventory.DeletedAt;

            return Task.CompletedTask;
        }

        public async Task<Inventory?> GetByVariantAndWarehouseAsync(Guid variantId, Guid warehouseId, CancellationToken cancellationToken = default)
        {
            var dbModel = await _dbContext.Inventories
                .AsNoTracking()
                .FirstOrDefaultAsync(i => i.VariantId == variantId && i.WarehouseId == warehouseId && i.DeletedAt == null, cancellationToken);
            return dbModel == null ? null : InventoryMapper.ToDomain(dbModel);
        }

        public async Task<int> GetTotalAvailableStockAsync(Guid variantId, CancellationToken cancellationToken = default)
        {
            return await _dbContext.Inventories
                .Where(i => i.VariantId == variantId && i.DeletedAt == null)
                .SumAsync(i => i.AvailableQuantity, cancellationToken);
        }

        public async Task<IReadOnlyDictionary<Guid, int>> GetTotalAvailableStockByVariantIdsAsync(
            IEnumerable<Guid> variantIds,
            CancellationToken cancellationToken = default)
        {
            var ids = variantIds?
                .Where(id => id != Guid.Empty)
                .Distinct()
                .ToList() ?? new List<Guid>();

            if (ids.Count == 0)
            {
                return new Dictionary<Guid, int>();
            }

            return await _dbContext.Inventories
                .AsNoTracking()
                .Where(i => ids.Contains(i.VariantId) && i.DeletedAt == null)
                .GroupBy(i => i.VariantId)
                .Select(g => new { VariantId = g.Key, Available = g.Sum(i => i.AvailableQuantity) })
                .ToDictionaryAsync(x => x.VariantId, x => x.Available, cancellationToken);
        }

        public async Task<Inventory> LoadWithHistoryAsync(Guid id, CancellationToken cancellationToken = default)
        {
            // La auditoria solo sirve si sobrevive a la recarga: el historial
            // se guarda en su tabla y se reconstruye en orden cronologico.
            var dbModel = await _dbContext.Inventories
                .AsNoTracking()
                .FirstOrDefaultAsync(i => i.Id == id && i.DeletedAt == null, cancellationToken)
                ?? throw new InvalidOperationException($"Inventory {id} not found.");

            var inventory = InventoryMapper.ToDomain(dbModel);

            var records = await _dbContext.StockAdjustments
                .AsNoTracking()
                .Where(a => a.InventoryId == id)
                .ToListAsync(cancellationToken);

            return InventoryMapper.WithAdjustments(inventory, records);
        }

        public async Task SaveAdjustmentAsync(Inventory inventory, StockAdjustmentRecord record, CancellationToken cancellationToken = default)
        {
            // El agregado ya aplico el ajuste en memoria; aca se persiste el
            // contador nuevo y el registro de auditoria en la misma unidad.
            await UpdateAsync(inventory, cancellationToken);

            _dbContext.StockAdjustments.Add(new StockAdjustmentDbModel
            {
                Id = Guid.NewGuid(),
                InventoryId = inventory.Id,
                SystemQuantity = record.SystemQuantity,
                PhysicalQuantity = record.PhysicalQuantity,
                CountedBy = record.CountedBy,
                Reason = record.Reason,
                CountedAt = record.CountedAt
            });
        }

        public async Task LockByVariantIdsAsync(IReadOnlyCollection<Guid> variantIds, CancellationToken cancellationToken = default)
        {
            if (variantIds.Count == 0) return;
            var ids = variantIds.Distinct().ToArray();
            await _dbContext.Inventories
                .FromSqlInterpolated($"SELECT * FROM \"Inventories\" WHERE \"VariantId\" = ANY ({ids}) AND \"DeletedAt\" IS NULL ORDER BY \"Id\" FOR UPDATE")
                .AsNoTracking()
                .ToListAsync(cancellationToken);
        }

        public async Task<IEnumerable<Inventory>> GetByVariantIdAsync(Guid variantId, CancellationToken cancellationToken = default)
        {
            var dbModels = await _dbContext.Inventories
                .AsNoTracking()
                .Where(i => i.VariantId == variantId && i.DeletedAt == null)
                .ToListAsync(cancellationToken);
            return dbModels.Select(InventoryMapper.ToDomain);
        }

        public async Task<bool> TryReserveStockAsync(Guid inventoryId, int quantity, CancellationToken cancellationToken = default)
        {
            // Actualizacion atomica en una sola sentencia SQL. La condicion de stock disponible
            // se valida en el WHERE para prevenir condiciones de carrera y saldos negativos.
            // Si el numero de filas afectadas es cero, no habia stock suficiente.
            if (quantity <= 0)
            {
                throw new ArgumentOutOfRangeException(nameof(quantity), "Quantity to reserve must be greater than zero.");
            }

            var affected = await _dbContext.Inventories
                .Where(i => i.Id == inventoryId && i.AvailableQuantity >= quantity && i.DeletedAt == null)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(i => i.AvailableQuantity, i => i.AvailableQuantity - quantity)
                    .SetProperty(i => i.ReservedQuantity, i => i.ReservedQuantity + quantity)
                    .SetProperty(i => i.UpdatedAt, DateTime.UtcNow), cancellationToken);

            return affected > 0;
        }

        public async Task ReleaseReservedStockAsync(Guid inventoryId, int quantity, CancellationToken cancellationToken = default)
        {
            // Compensacion de ADen el mismo estilo atomico que la reserva:
            // el WHERE reservado >= quantity impide que la liberacion deje la
            // columna reservado en negativo si otra peticion toco la fila.
            if (quantity <= 0)
            {
                throw new ArgumentOutOfRangeException(nameof(quantity), "Quantity to release must be greater than zero.");
            }

            await _dbContext.Inventories
                .Where(i => i.Id == inventoryId && i.ReservedQuantity >= quantity && i.DeletedAt == null)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(i => i.AvailableQuantity, i => i.AvailableQuantity + quantity)
                    .SetProperty(i => i.ReservedQuantity, i => i.ReservedQuantity - quantity)
                    .SetProperty(i => i.UpdatedAt, DateTime.UtcNow), cancellationToken);
        }
    }
}
