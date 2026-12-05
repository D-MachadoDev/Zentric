using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Zentric.Application.Common.Ports;
using Zentric.Domain.Inventories;
using Zentric.Domain.Orders;
using Zentric.Domain.Orders.Entities;
using Zentric.Domain.Orders.Enums;
using Zentric.Domain.Orders.Ports;
using Zentric.Domain.Products;
using Zentric.Domain.Products.Enums;
using Zentric.Domain.Products.Ports;
using Zentric.Domain.Products.ValueObjects;
using Zentric.Domain.Returns;
using Zentric.Domain.Returns.Enums;
using Zentric.Domain.Returns.Ports;
using Zentric.Infrastructure.Persistence;
using Zentric.Infrastructure.Persistence.Models;
using IInventoryRepository = Zentric.Domain.Inventories.Ports.IInventoryRepository;

namespace Zentric.Tests.E2E
{
    /// <summary>
    /// Pruebas E2E reales sobre PostgreSQL para traducción SQL de EF Core, consultas con JOIN/subconsultas,
    /// reconciliación de entidades desconectadas, auditoría y restricciones únicas (SQLSTATE 23505).
    /// </summary>
    [Collection(ApiCollection.Name)]
    public sealed class PostgresSqlRepositoriesE2ETests
    {
        private readonly ZentricApiFactory _factory;

        public PostgresSqlRepositoriesE2ETests(ZentricApiFactory factory) => _factory = factory;

        /// <summary>
        /// Objetivo: Verificar que InventoryRepository.GetPagedAsync traduce en PostgreSQL real el JOIN con ProductVariants y Products,
        /// aplica filtros por vendorId/warehouseId/search insensible a mayúsculas, calcula TotalItems antes de Skip/Take
        /// y excluye filas soft-deleted o variantes huérfanas.
        /// Entradas: Dos vendedores, dos bodegas, productos con variantes, un inventario soft-deleted y una fila huérfana sin variante.
        /// Aserciones: TotalItems y Items paginados excluyen datos ajenos/borrados/huérfanos y resuelven ProductName y Sku correctamente.
        /// </summary>
        [Fact(DisplayName = "1. InventoryRepository.GetPagedAsync ejecuta JOIN, búsqueda insensible, TotalItems y excluye borrados/huérfanos en PostgreSQL")]
        public async Task InventoryRepository_GetPagedAsync_TranslatesJoinSearchAndExcludesDeletedAndOrphans()
        {
            var vendorA = Guid.NewGuid();
            var vendorB = Guid.NewGuid();
            var warehouse1 = Guid.NewGuid();
            var warehouse2 = Guid.NewGuid();

            var productLaptop = new Product(
                "Laptop Gamer Pro E2E",
                "Equipo portátil de alto rendimiento",
                new Money(3_500_000m, "COP"),
                vendorA,
                ProductType.Physical,
                new (string Sku, IEnumerable<VariantAttribute> Attributes)[]
                {
                    ("LGP-E2E-001", new[] { new VariantAttribute("Color", "Negro") })
                },
                category: "Tecnologia");

            var productMouse = new Product(
                "Mouse Inalambrico E2E",
                "Periférico ergonómico",
                new Money(120_000m, "COP"),
                vendorA,
                ProductType.Physical,
                new (string Sku, IEnumerable<VariantAttribute> Attributes)[]
                {
                    ("MWL-E2E-002", new[] { new VariantAttribute("DPI", "16000") })
                },
                category: "Tecnologia");

            var productVendorB = new Product(
                "Teclado Mecanico E2E",
                "Teclado de otro vendedor",
                new Money(280_000m, "COP"),
                vendorB,
                ProductType.Physical,
                new (string Sku, IEnumerable<VariantAttribute> Attributes)[]
                {
                    ("TEC-E2E-003", new[] { new VariantAttribute("Switch", "Red") })
                },
                category: "Tecnologia");

            var variantLaptop = productLaptop.Variants.Single().Id;
            var variantMouse = productMouse.Variants.Single().Id;
            var variantVendorB = productVendorB.Variants.Single().Id;
            var orphanVariantId = Guid.NewGuid();

            var invLaptop = new Inventory(variantLaptop, warehouse1, availableQuantity: 8, reservedQuantity: 0, damagedQuantity: 0);
            var invMouse = new Inventory(variantMouse, warehouse2, availableQuantity: 15, reservedQuantity: 0, damagedQuantity: 0);
            var invVendorB = new Inventory(variantVendorB, warehouse1, availableQuantity: 20, reservedQuantity: 0, damagedQuantity: 0);
            var deletedInventoryId = Guid.NewGuid();
            var orphanInventoryId = Guid.NewGuid();

            using (var setupScope = _factory.Services.CreateScope())
            {
                var db = setupScope.ServiceProvider.GetRequiredService<ZentricDbContext>();
                var productRepo = setupScope.ServiceProvider.GetRequiredService<IProductRepository>();
                var inventoryRepo = setupScope.ServiceProvider.GetRequiredService<IInventoryRepository>();

                await productRepo.AddAsync(productLaptop);
                await productRepo.AddAsync(productMouse);
                await productRepo.AddAsync(productVendorB);

                await inventoryRepo.AddAsync(invLaptop);
                await inventoryRepo.AddAsync(invMouse);
                await inventoryRepo.AddAsync(invVendorB);

                db.Inventories.Add(new InventoryDbModel
                {
                    Id = deletedInventoryId,
                    VariantId = variantLaptop,
                    WarehouseId = warehouse2,
                    AvailableQuantity = 50,
                    ReservedQuantity = 0,
                    DamagedQuantity = 0,
                    UsedQuantity = 0,
                    CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow,
                    DeletedAt = DateTime.UtcNow
                });

                db.Inventories.Add(new InventoryDbModel
                {
                    Id = orphanInventoryId,
                    VariantId = orphanVariantId,
                    WarehouseId = warehouse1,
                    AvailableQuantity = 99,
                    ReservedQuantity = 0,
                    DamagedQuantity = 0,
                    UsedQuantity = 0,
                    CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow
                });

                await db.SaveChangesAsync();
            }

            try
            {
                using var readScope = _factory.Services.CreateScope();
                var inventoryRepo = readScope.ServiceProvider.GetRequiredService<IInventoryRepository>();

                // Pagina de tamaño 1 sobre vendorA: TotalItems debe ser 2 (sin vendorB, sin soft-deleted, sin huérfana)
                var (pagedItems, totalForVendorA) = await inventoryRepo.GetPagedAsync(
                    vendorId: vendorA,
                    warehouseId: null,
                    search: null,
                    skip: 0,
                    take: 1);

                Assert.Equal(2, totalForVendorA);
                Assert.Single(pagedItems);

                // Filtro combinado con warehouse1 y búsqueda case-insensitive por nombre de producto
                var (laptopRows, laptopTotal) = await inventoryRepo.GetPagedAsync(
                    vendorId: vendorA,
                    warehouseId: warehouse1,
                    search: "laptop gamer",
                    skip: 0,
                    take: 10);

                Assert.Equal(1, laptopTotal);
                var laptopRow = Assert.Single(laptopRows);
                Assert.Equal(invLaptop.Id, laptopRow.Inventory.Id);
                Assert.Equal("Laptop Gamer Pro E2E", laptopRow.ProductName);
                Assert.Equal("LGP-E2E-001", laptopRow.Sku);

                // Búsqueda case-insensitive por SKU
                var (mouseRows, mouseTotal) = await inventoryRepo.GetPagedAsync(
                    vendorId: vendorA,
                    warehouseId: null,
                    search: "mwl-e2e-002",
                    skip: 0,
                    take: 10);

                Assert.Equal(1, mouseTotal);
                var mouseRow = Assert.Single(mouseRows);
                Assert.Equal(invMouse.Id, mouseRow.Inventory.Id);
                Assert.Equal("MWL-E2E-002", mouseRow.Sku);
            }
            finally
            {
                using var cleanupScope = _factory.Services.CreateScope();
                var db = cleanupScope.ServiceProvider.GetRequiredService<ZentricDbContext>();
                var invIds = new[] { invLaptop.Id, invMouse.Id, invVendorB.Id, deletedInventoryId, orphanInventoryId };
                await db.Inventories.Where(i => invIds.Contains(i.Id)).ExecuteDeleteAsync();
                var prodIds = new[] { productLaptop.Id, productMouse.Id, productVendorB.Id };
                await db.Products.Where(p => prodIds.Contains(p.Id)).ExecuteDeleteAsync();
            }
        }

        /// <summary>
        /// Objetivo: Verificar que InventoryRepository.LoadWithHistoryAsync y SaveAdjustmentAsync persisten el ajuste físico,
        /// reconstruyen el historial de conteos y generan entradas reales en AuditLogs al guardar en PostgreSQL.
        /// Entradas: Un inventario inicial con 10 unidades ajustado a 7 unidades mediante ApplyPhysicalCount y SaveAdjustmentAsync.
        /// Aserciones: LoadWithHistoryAsync reconstruye AvailableQuantity=7, AdjustmentHistory con 1 registro y AuditLogs contiene los cambios.
        /// </summary>
        [Fact(DisplayName = "2. InventoryRepository.LoadWithHistoryAsync y SaveAdjustmentAsync persisten conteo físico y AuditLogs en PostgreSQL")]
        public async Task InventoryRepository_LoadWithHistoryAndSaveAdjustment_PersistsHistoryAndAuditLogs()
        {
            var inventory = new Inventory(Guid.NewGuid(), Guid.NewGuid(), availableQuantity: 10, reservedQuantity: 0, damagedQuantity: 0);
            var countedBy = Guid.NewGuid();
            const string reason = "Conteo fisico E2E bodega norte";

            using (var scope1 = _factory.Services.CreateScope())
            {
                var db = scope1.ServiceProvider.GetRequiredService<ZentricDbContext>();
                var repo = scope1.ServiceProvider.GetRequiredService<IInventoryRepository>();
                await repo.AddAsync(inventory);
                await db.SaveChangesAsync();
            }

            try
            {
                using (var scope2 = _factory.Services.CreateScope())
                {
                    var db = scope2.ServiceProvider.GetRequiredService<ZentricDbContext>();
                    var repo = scope2.ServiceProvider.GetRequiredService<IInventoryRepository>();

                    var loaded = await repo.LoadWithHistoryAsync(inventory.Id);
                    loaded.ApplyPhysicalCount(7, countedBy, reason);
                    var record = Assert.Single(loaded.AdjustmentHistory);

                    await repo.SaveAdjustmentAsync(loaded, record);
                    await db.SaveChangesAsync();
                }

                using var scope3 = _factory.Services.CreateScope();
                var readDb = scope3.ServiceProvider.GetRequiredService<ZentricDbContext>();
                var readRepo = scope3.ServiceProvider.GetRequiredService<IInventoryRepository>();

                var reloaded = await readRepo.LoadWithHistoryAsync(inventory.Id);
                Assert.Equal(7, reloaded.AvailableQuantity);

                var persistedRecord = Assert.Single(reloaded.AdjustmentHistory);
                Assert.Equal(10, persistedRecord.SystemQuantity);
                Assert.Equal(7, persistedRecord.PhysicalQuantity);
                Assert.Equal(countedBy, persistedRecord.CountedBy);
                Assert.Equal(reason, persistedRecord.Reason);

                var auditActions = await readDb.AuditLogs
                    .AsNoTracking()
                    .Where(a => a.EntityId == inventory.Id.ToString())
                    .Select(a => new { a.EntityName, a.Action })
                    .ToListAsync();

                Assert.Contains(auditActions, a => a.EntityName == nameof(InventoryDbModel) && a.Action == "Added");
                Assert.Contains(auditActions, a => a.EntityName == nameof(InventoryDbModel) && a.Action == "Modified");

                var adjustmentId = await readDb.StockAdjustments
                    .AsNoTracking()
                    .Where(s => s.InventoryId == inventory.Id)
                    .Select(s => s.Id)
                    .SingleAsync();

                Assert.True(await readDb.AuditLogs.AsNoTracking()
                    .AnyAsync(a => a.EntityName == nameof(StockAdjustmentDbModel) && a.EntityId == adjustmentId.ToString()));
            }
            finally
            {
                using var cleanupScope = _factory.Services.CreateScope();
                var db = cleanupScope.ServiceProvider.GetRequiredService<ZentricDbContext>();
                await db.StockAdjustments.Where(s => s.InventoryId == inventory.Id).ExecuteDeleteAsync();
                await db.Inventories.Where(i => i.Id == inventory.Id).ExecuteDeleteAsync();
            }
        }

        /// <summary>
        /// Objetivo: Verificar que InventoryRepository.GetTotalAvailableStockByVariantIdsAsync agrega existencias disponibles
        /// entre múltiples bodegas por variante en SQL, excluyendo filas soft-deleted y variantes inexistentes.
        /// Entradas: Variante 1 en dos bodegas activas (4 + 6) más una fila soft-deleted (99), y Variante 2 en una bodega (3).
        /// Aserciones: El diccionario retorna Variante1=10, Variante2=3 y omite Guid.Empty o variantes sin inventario.
        /// </summary>
        [Fact(DisplayName = "3. InventoryRepository.GetTotalAvailableStockByVariantIdsAsync suma múltiples bodegas y excluye borrados")]
        public async Task InventoryRepository_GetTotalAvailableStockByVariantIdsAsync_AggregatesAcrossWarehouses()
        {
            var variant1 = Guid.NewGuid();
            var variant2 = Guid.NewGuid();
            var missingVariant = Guid.NewGuid();

            var inv1 = new Inventory(variant1, Guid.NewGuid(), availableQuantity: 4, reservedQuantity: 1, damagedQuantity: 0);
            var inv2 = new Inventory(variant1, Guid.NewGuid(), availableQuantity: 6, reservedQuantity: 0, damagedQuantity: 0);
            var inv3 = new Inventory(variant2, Guid.NewGuid(), availableQuantity: 3, reservedQuantity: 0, damagedQuantity: 0);
            var deletedId = Guid.NewGuid();

            using (var setupScope = _factory.Services.CreateScope())
            {
                var db = setupScope.ServiceProvider.GetRequiredService<ZentricDbContext>();
                var repo = setupScope.ServiceProvider.GetRequiredService<IInventoryRepository>();
                await repo.AddAsync(inv1);
                await repo.AddAsync(inv2);
                await repo.AddAsync(inv3);
                db.Inventories.Add(new InventoryDbModel
                {
                    Id = deletedId,
                    VariantId = variant1,
                    WarehouseId = Guid.NewGuid(),
                    AvailableQuantity = 99,
                    ReservedQuantity = 0,
                    DamagedQuantity = 0,
                    UsedQuantity = 0,
                    CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow,
                    DeletedAt = DateTime.UtcNow
                });
                await db.SaveChangesAsync();
            }

            try
            {
                using var readScope = _factory.Services.CreateScope();
                var repo = readScope.ServiceProvider.GetRequiredService<IInventoryRepository>();

                var totals = await repo.GetTotalAvailableStockByVariantIdsAsync(
                    new[] { variant1, variant2, missingVariant, Guid.Empty });

                Assert.Equal(2, totals.Count);
                Assert.Equal(10, totals[variant1]);
                Assert.Equal(3, totals[variant2]);
                Assert.False(totals.ContainsKey(missingVariant));
                Assert.False(totals.ContainsKey(Guid.Empty));
            }
            finally
            {
                using var cleanupScope = _factory.Services.CreateScope();
                var db = cleanupScope.ServiceProvider.GetRequiredService<ZentricDbContext>();
                var ids = new[] { inv1.Id, inv2.Id, inv3.Id, deletedId };
                await db.Inventories.Where(i => ids.Contains(i.Id)).ExecuteDeleteAsync();
            }
        }

        /// <summary>
        /// Objetivo: Verificar que ProductRepository.GetPagedAsync ejecuta filtros SQL (search, category insensible, type, status),
        /// ordenamiento (PriceAsc, PriceDesc, Relevance), paginación exacta de TotalItems y agregación viva desde Reviews.
        /// Entradas: Productos físicos/digitales, publicados/suspendidos de un vendedor aislado y dos reseñas sobre un producto.
        /// Aserciones: Coinciden los totales, el orden por cada ProductSort y AverageRating/ReviewsCount calculados desde Reviews.
        /// </summary>
        [Fact(DisplayName = "4. ProductRepository.GetPagedAsync filtra por búsqueda/categoría/tipo, ordena y agrega reseñas vivas en PostgreSQL")]
        public async Task ProductRepository_GetPagedAsync_FiltersSortsPaginatesAndAggregatesLiveReviews()
        {
            var vendorId = Guid.NewGuid();
            var baseTime = new DateTime(2026, 11, 1, 10, 0, 0, DateTimeKind.Utc);
            var p1Id = Guid.NewGuid();
            var p2Id = Guid.NewGuid();
            var p3Id = Guid.NewGuid();
            var p4Id = Guid.NewGuid();

            using (var setupScope = _factory.Services.CreateScope())
            {
                var db = setupScope.ServiceProvider.GetRequiredService<ZentricDbContext>();

                db.Products.AddRange(
                    new ProductDbModel
                    {
                        Id = p1Id,
                        VendorId = vendorId,
                        Name = "Auriculares Studio Pro",
                        Description = "Audio de alta fidelidad",
                        Price = new MoneyDbModel { Amount = 200_000m, Currency = "COP" },
                        Type = ProductType.Physical,
                        Status = ProductStatus.Published,
                        Category = "Electronica",
                        AverageRating = 0m,
                        ReviewsCount = 0,
                        CreatedAt = baseTime,
                        UpdatedAt = baseTime,
                        Variants = new List<ProductVariantDbModel>
                        {
                            new()
                            {
                                Id = Guid.NewGuid(),
                                ProductId = p1Id,
                                Sku = $"AUR-{p1Id:N}"[..16],
                                IsActive = true,
                                CreatedAt = baseTime,
                                UpdatedAt = baseTime
                            }
                        }
                    },
                    new ProductDbModel
                    {
                        Id = p2Id,
                        VendorId = vendorId,
                        Name = "Parlante Compacto",
                        Description = "Audio portatil resistente",
                        Price = new MoneyDbModel { Amount = 100_000m, Currency = "COP" },
                        Type = ProductType.Physical,
                        Status = ProductStatus.Published,
                        Category = "electronica",
                        AverageRating = 0m,
                        ReviewsCount = 0,
                        CreatedAt = baseTime.AddSeconds(1),
                        UpdatedAt = baseTime.AddSeconds(1),
                        Variants = new List<ProductVariantDbModel>
                        {
                            new()
                            {
                                Id = Guid.NewGuid(),
                                ProductId = p2Id,
                                Sku = $"PAR-{p2Id:N}"[..16],
                                IsActive = true,
                                CreatedAt = baseTime.AddSeconds(1),
                                UpdatedAt = baseTime.AddSeconds(1)
                            }
                        }
                    },
                    new ProductDbModel
                    {
                        Id = p3Id,
                        VendorId = vendorId,
                        Name = "Suite Editor Audio",
                        Description = "Software digital de audio",
                        Price = new MoneyDbModel { Amount = 150_000m, Currency = "COP" },
                        Type = ProductType.Digital,
                        Status = ProductStatus.Published,
                        Category = "Electronica",
                        CreatedAt = baseTime.AddSeconds(2),
                        UpdatedAt = baseTime.AddSeconds(2)
                    },
                    new ProductDbModel
                    {
                        Id = p4Id,
                        VendorId = vendorId,
                        Name = "Audio Suspendido",
                        Description = "No visible en catalogo publicado",
                        Price = new MoneyDbModel { Amount = 50_000m, Currency = "COP" },
                        Type = ProductType.Physical,
                        Status = ProductStatus.Suspended,
                        Category = "Electronica",
                        CreatedAt = baseTime.AddSeconds(3),
                        UpdatedAt = baseTime.AddSeconds(3)
                    });

                db.Reviews.AddRange(
                    new ReviewDbModel
                    {
                        Id = Guid.NewGuid(),
                        ProductId = p1Id,
                        UserId = Guid.NewGuid(),
                        BuyerName = "Comprador Uno",
                        Rating = 5,
                        Comment = "Excelente",
                        CreatedAt = baseTime,
                        UpdatedAt = baseTime
                    },
                    new ReviewDbModel
                    {
                        Id = Guid.NewGuid(),
                        ProductId = p1Id,
                        UserId = Guid.NewGuid(),
                        BuyerName = "Comprador Dos",
                        Rating = 4,
                        Comment = "Muy bueno",
                        CreatedAt = baseTime,
                        UpdatedAt = baseTime
                    });

                await db.SaveChangesAsync();
            }

            try
            {
                using var readScope = _factory.Services.CreateScope();
                var repo = readScope.ServiceProvider.GetRequiredService<IProductRepository>();

                // PriceAsc + búsqueda por descripción + categoría case-insensitive + tipo Physical + estado Published
                var (ascItems, ascTotal) = await repo.GetPagedAsync(
                    vendorId: vendorId,
                    status: ProductStatus.Published,
                    skip: 0,
                    take: 10,
                    category: "ELECTRONICA",
                    search: "audio",
                    sort: ProductSort.PriceAsc,
                    type: ProductType.Physical);

                Assert.Equal(2, ascTotal);
                Assert.Equal(new[] { p2Id, p1Id }, ascItems.Select(p => p.Id).ToArray());

                // Agregación viva desde Reviews sobre p1 aunque la caché denormalizada de Products esté en 0
                var studioProduct = ascItems.Single(p => p.Id == p1Id);
                Assert.Equal(4.5m, studioProduct.AverageRating);
                Assert.Equal(2, studioProduct.ReviewsCount);

                // PriceDesc
                var (descItems, descTotal) = await repo.GetPagedAsync(
                    vendorId: vendorId,
                    status: ProductStatus.Published,
                    skip: 0,
                    take: 10,
                    category: "Electronica",
                    search: "audio",
                    sort: ProductSort.PriceDesc,
                    type: ProductType.Physical);

                Assert.Equal(2, descTotal);
                Assert.Equal(new[] { p1Id, p2Id }, descItems.Select(p => p.Id).ToArray());

                // Relevance (CreatedAt asc) + paginación Skip/Take conservando TotalItems completo
                var (relPage, relTotal) = await repo.GetPagedAsync(
                    vendorId: vendorId,
                    status: ProductStatus.Published,
                    skip: 1,
                    take: 1,
                    category: "Electronica",
                    search: "audio",
                    sort: ProductSort.Relevance,
                    type: null);

                Assert.Equal(3, relTotal);
                Assert.Single(relPage);
                Assert.Equal(p2Id, relPage[0].Id);
            }
            finally
            {
                using var cleanupScope = _factory.Services.CreateScope();
                var db = cleanupScope.ServiceProvider.GetRequiredService<ZentricDbContext>();
                var ids = new[] { p1Id, p2Id, p3Id, p4Id };
                await db.Products.Where(p => ids.Contains(p.Id)).ExecuteDeleteAsync();
            }
        }

        /// <summary>
        /// Objetivo: Verificar que CustomerOrderRepository.UpdateAsync reconcilia agregados leídos con AsNoTracking()
        /// (ítems agregados, actualizados, eliminados con MoneyDbModel y DigitalDeliveryRecords) sin choques de rastreo,
        /// y que GetExpiredOrdersAsync traduce CheckoutStartedAt &lt; threshold en PostgreSQL.
        /// Entradas: Un pedido con dos líneas que luego se muta desconectado, y 4 pedidos en estados Cart/PendingPayment/Paid respecto a un umbral.
        /// Aserciones: La reconciliación persiste exactamente las líneas y entregas digitales vigentes; GetExpiredOrdersAsync devuelve solo los expirados.
        /// </summary>
        [Fact(DisplayName = "5. CustomerOrderRepository.UpdateAsync reconcilia entidades desconectadas y GetExpiredOrdersAsync filtra por CheckoutStartedAt")]
        public async Task CustomerOrderRepository_UpdateAndGetExpiredOrders_WorkAgainstRealPostgres()
        {
            var buyerId = Guid.NewGuid();
            var vendorId = Guid.NewGuid();
            var variantA = Guid.NewGuid();
            var variantB = Guid.NewGuid();
            var variantC = Guid.NewGuid();

            var order = new CustomerOrder(buyerId);
            order.AddItem(variantA, vendorId, 1, new Money(10_000m, "COP"));
            order.AddItem(variantB, vendorId, 2, new Money(20_000m, "COP"));

            var expiredPendingId = Guid.NewGuid();
            var activePendingId = Guid.NewGuid();
            var expiredCartId = Guid.NewGuid();
            var paidOldId = Guid.NewGuid();
            var threshold = new DateTime(2026, 12, 1, 12, 0, 0, DateTimeKind.Utc);

            using (var scope1 = _factory.Services.CreateScope())
            {
                var db = scope1.ServiceProvider.GetRequiredService<ZentricDbContext>();
                var repo = scope1.ServiceProvider.GetRequiredService<ICustomerOrderRepository>();
                await repo.AddAsync(order);

                db.CustomerOrders.AddRange(
                    new CustomerOrderDbModel
                    {
                        Id = expiredPendingId,
                        BuyerId = buyerId,
                        Status = OrderStatus.PendingPayment,
                        CreatedAt = threshold.AddMinutes(-20),
                        UpdatedAt = threshold.AddMinutes(-20),
                        CheckoutStartedAt = threshold.AddMinutes(-1)
                    },
                    new CustomerOrderDbModel
                    {
                        Id = activePendingId,
                        BuyerId = buyerId,
                        Status = OrderStatus.PendingPayment,
                        CreatedAt = threshold.AddMinutes(-10),
                        UpdatedAt = threshold.AddMinutes(-10),
                        CheckoutStartedAt = threshold.AddMinutes(1)
                    },
                    new CustomerOrderDbModel
                    {
                        Id = expiredCartId,
                        BuyerId = buyerId,
                        Status = OrderStatus.Cart,
                        CreatedAt = threshold.AddMinutes(-25),
                        UpdatedAt = threshold.AddMinutes(-25),
                        CheckoutStartedAt = threshold.AddMinutes(-2)
                    },
                    new CustomerOrderDbModel
                    {
                        Id = paidOldId,
                        BuyerId = buyerId,
                        Status = OrderStatus.Paid,
                        CreatedAt = threshold.AddMinutes(-60),
                        UpdatedAt = threshold.AddMinutes(-60),
                        CheckoutStartedAt = threshold.AddMinutes(-30)
                    });

                await db.SaveChangesAsync();
            }

            try
            {
                // Reconciliación desconectada de OrderItems (actualizar A, borrar B, agregar C)
                using (var scope2 = _factory.Services.CreateScope())
                {
                    var db = scope2.ServiceProvider.GetRequiredService<ZentricDbContext>();
                    var repo = scope2.ServiceProvider.GetRequiredService<ICustomerOrderRepository>();

                    var detached = await repo.GetByIdAsync(order.Id);
                    Assert.NotNull(detached);

                    detached.UpdateItemQuantity(variantA, 3);
                    detached.RemoveItem(variantB);
                    detached.AddItem(variantC, vendorId, 1, new Money(5_000m, "COP"));

                    await repo.UpdateAsync(detached);
                    await db.SaveChangesAsync();
                }

                // Reconciliación de transición a Paid + DigitalDeliveryRecord
                using (var scope3 = _factory.Services.CreateScope())
                {
                    var db = scope3.ServiceProvider.GetRequiredService<ZentricDbContext>();
                    var repo = scope3.ServiceProvider.GetRequiredService<ICustomerOrderRepository>();

                    var reloaded = await repo.GetByIdAsync(order.Id);
                    Assert.NotNull(reloaded);
                    Assert.Equal(2, reloaded.Items.Count);
                    Assert.Equal(3, reloaded.Items.Single(i => i.VariantId == variantA).Quantity);
                    Assert.DoesNotContain(reloaded.Items, i => i.VariantId == variantB);
                    Assert.Contains(reloaded.Items, i => i.VariantId == variantC);

                    reloaded.Checkout();
                    reloaded.MarkAsPaid();
                    var lineC = reloaded.Items.Single(i => i.VariantId == variantC);
                    reloaded.AddDigitalDelivery(new DigitalDeliveryRecord(
                        reloaded.Id,
                        lineC.Id,
                        Guid.NewGuid(),
                        variantC,
                        "Ebook E2E",
                        "SKU-EBOOK-E2E"));

                    await repo.UpdateAsync(reloaded);
                    await db.SaveChangesAsync();
                }

                using var verifyScope = _factory.Services.CreateScope();
                var verifyRepo = verifyScope.ServiceProvider.GetRequiredService<ICustomerOrderRepository>();

                var finalOrder = await verifyRepo.GetByIdAsync(order.Id);
                Assert.NotNull(finalOrder);
                Assert.Equal(OrderStatus.Paid, finalOrder.Status);
                Assert.Single(finalOrder.DigitalDeliveries);

                var expired = await verifyRepo.GetExpiredOrdersAsync(threshold);
                var expiredIds = expired.Select(o => o.Id).ToHashSet();

                Assert.Contains(expiredPendingId, expiredIds);
                Assert.Contains(expiredCartId, expiredIds);
                Assert.DoesNotContain(activePendingId, expiredIds);
                Assert.DoesNotContain(paidOldId, expiredIds);
            }
            finally
            {
                using var cleanupScope = _factory.Services.CreateScope();
                var db = cleanupScope.ServiceProvider.GetRequiredService<ZentricDbContext>();
                var ids = new[] { order.Id, expiredPendingId, activePendingId, expiredCartId, paidOldId };
                await db.CustomerOrders.Where(o => ids.Contains(o.Id)).ExecuteDeleteAsync();
            }
        }

        /// <summary>
        /// Objetivo: Verificar que ReturnRequestRepository.GetListAsync traduce las subconsultas SQL correlacionadas
        /// contra CustomerOrders (buyerId) y Products.Variants (vendorId), junto con el filtro status.
        /// Entradas: Dos devoluciones de compradores y vendedores distintos en estados Requested y Approved.
        /// Aserciones: Cada combinación de buyerId, vendorId y status retorna exclusivamente las devoluciones correspondientes.
        /// </summary>
        [Fact(DisplayName = "6. ReturnRequestRepository.GetListAsync filtra por subconsultas correlacionadas de comprador, vendedor y estado")]
        public async Task ReturnRequestRepository_GetListAsync_TranslatesCorrelatedSubqueries()
        {
            var buyerA = Guid.NewGuid();
            var buyerB = Guid.NewGuid();
            var vendorA = Guid.NewGuid();
            var vendorB = Guid.NewGuid();

            var productA = new Product(
                "Producto Dev A",
                "Producto para devolución A",
                new Money(50_000m, "COP"),
                vendorA,
                ProductType.Physical,
                new (string Sku, IEnumerable<VariantAttribute> Attributes)[]
                {
                    ("RET-A-001", new[] { new VariantAttribute("Talla", "M") })
                });

            var productB = new Product(
                "Producto Dev B",
                "Producto para devolución B",
                new Money(75_000m, "COP"),
                vendorB,
                ProductType.Physical,
                new (string Sku, IEnumerable<VariantAttribute> Attributes)[]
                {
                    ("RET-B-001", new[] { new VariantAttribute("Talla", "L") })
                });

            var variantA = productA.Variants.Single().Id;
            var variantB = productB.Variants.Single().Id;

            var orderA = new CustomerOrder(buyerA);
            orderA.AddItem(variantA, vendorA, 1, new Money(50_000m, "COP"));

            var orderB = new CustomerOrder(buyerB);
            orderB.AddItem(variantB, vendorB, 2, new Money(75_000m, "COP"));

            var returnA = new ReturnRequest(orderA.Id, variantA, Guid.NewGuid(), 1, ProductType.Physical);
            var returnB = new ReturnRequest(orderB.Id, variantB, Guid.NewGuid(), 2, ProductType.Physical);
            returnB.InspectByLogistics(isGoodCondition: true);
            returnB.ApproveByVendor(isSameWarehouseAndVendor: false);

            using (var setupScope = _factory.Services.CreateScope())
            {
                var db = setupScope.ServiceProvider.GetRequiredService<ZentricDbContext>();
                var productRepo = setupScope.ServiceProvider.GetRequiredService<IProductRepository>();
                var orderRepo = setupScope.ServiceProvider.GetRequiredService<ICustomerOrderRepository>();
                var returnRepo = setupScope.ServiceProvider.GetRequiredService<IReturnRequestRepository>();

                await productRepo.AddAsync(productA);
                await productRepo.AddAsync(productB);
                await orderRepo.AddAsync(orderA);
                await orderRepo.AddAsync(orderB);
                await returnRepo.AddAsync(returnA);
                await returnRepo.AddAsync(returnB);
                await db.SaveChangesAsync();
            }

            try
            {
                using var readScope = _factory.Services.CreateScope();
                var returnRepo = readScope.ServiceProvider.GetRequiredService<IReturnRequestRepository>();

                var byBuyerA = await returnRepo.GetListAsync(buyerId: buyerA, vendorId: null, status: null);
                var itemBuyerA = Assert.Single(byBuyerA);
                Assert.Equal(returnA.Id, itemBuyerA.Id);

                var byVendorARequested = await returnRepo.GetListAsync(buyerId: null, vendorId: vendorA, status: ReturnStatus.Requested);
                var itemVendorA = Assert.Single(byVendorARequested);
                Assert.Equal(returnA.Id, itemVendorA.Id);

                var byVendorBRequested = await returnRepo.GetListAsync(buyerId: null, vendorId: vendorB, status: ReturnStatus.Requested);
                Assert.Empty(byVendorBRequested);

                var byVendorBApproved = await returnRepo.GetListAsync(buyerId: null, vendorId: vendorB, status: ReturnStatus.Approved);
                var itemVendorB = Assert.Single(byVendorBApproved);
                Assert.Equal(returnB.Id, itemVendorB.Id);
            }
            finally
            {
                using var cleanupScope = _factory.Services.CreateScope();
                var db = cleanupScope.ServiceProvider.GetRequiredService<ZentricDbContext>();
                var rrIds = new[] { returnA.Id, returnB.Id };
                await db.ReturnRequests.Where(r => rrIds.Contains(r.Id)).ExecuteDeleteAsync();
                var ordIds = new[] { orderA.Id, orderB.Id };
                await db.CustomerOrders.Where(o => ordIds.Contains(o.Id)).ExecuteDeleteAsync();
                var prodIds = new[] { productA.Id, productB.Id };
                await db.Products.Where(p => prodIds.Contains(p.Id)).ExecuteDeleteAsync();
            }
        }

        /// <summary>
        /// Objetivo: Verificar que PostgreSQL aplica las restricciones únicas reales (SQLSTATE 23505) en buyer_favorites,
        /// reviews e IdempotencyKeys ante inserciones duplicadas.
        /// Entradas: Un producto sembrado y duplicados de (UserId, ProductId) en buyer_favorites, (ProductId, UserId) en reviews y Key en IdempotencyKeys.
        /// Aserciones: Cada inserción duplicada lanza DbUpdateException con PostgresException.SqlState == "23505".
        /// </summary>
        [Fact(DisplayName = "7. PostgreSQL impone restricciones únicas (SQLSTATE 23505) en buyer_favorites, reviews e IdempotencyKeys")]
        public async Task PostgresUniqueConstraints_DuplicateInserts_ThrowSqlState23505()
        {
            var userId = Guid.NewGuid();
            var product = new Product(
                "Producto Unico E2E",
                "Producto para probar restricciones únicas",
                new Money(25_000m, "COP"),
                Guid.NewGuid(),
                ProductType.Digital);
            var idempotencyKey = $"unique-key-{Guid.NewGuid():N}";

            using (var setupScope = _factory.Services.CreateScope())
            {
                var db = setupScope.ServiceProvider.GetRequiredService<ZentricDbContext>();
                var productRepo = setupScope.ServiceProvider.GetRequiredService<IProductRepository>();
                await productRepo.AddAsync(product);
                await db.SaveChangesAsync();

                db.BuyerFavorites.Add(new BuyerFavoriteDbModel
                {
                    Id = Guid.NewGuid(),
                    UserId = userId,
                    ProductId = product.Id,
                    CreatedAt = DateTime.UtcNow
                });
                db.Reviews.Add(new ReviewDbModel
                {
                    Id = Guid.NewGuid(),
                    ProductId = product.Id,
                    UserId = userId,
                    BuyerName = "Tester Unico",
                    Rating = 5,
                    Comment = "Primera reseña",
                    CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow
                });
                db.IdempotencyKeys.Add(new IdempotencyKeyDbModel
                {
                    Id = Guid.NewGuid(),
                    Key = idempotencyKey,
                    RequestPath = "/api/orders/cart",
                    RequestMethod = "POST",
                    ResponseStatusCode = (int)HttpStatusCode.OK,
                    ResponseBody = "\"11111111-1111-1111-1111-111111111111\"",
                    CreatedAt = DateTime.UtcNow,
                    ExpiresAt = DateTime.UtcNow.AddHours(1)
                });
                await db.SaveChangesAsync();
            }

            try
            {
                // 1. Duplicado en buyer_favorites (UserId, ProductId)
                using (var scopeFav = _factory.Services.CreateScope())
                {
                    var db = scopeFav.ServiceProvider.GetRequiredService<ZentricDbContext>();
                    db.BuyerFavorites.Add(new BuyerFavoriteDbModel
                    {
                        Id = Guid.NewGuid(),
                        UserId = userId,
                        ProductId = product.Id,
                        CreatedAt = DateTime.UtcNow
                    });

                    var ex = await Assert.ThrowsAsync<DbUpdateException>(() => db.SaveChangesAsync());
                    AssertUniqueViolation23505(ex);
                }

                // 2. Duplicado en reviews (ProductId, UserId)
                using (var scopeRev = _factory.Services.CreateScope())
                {
                    var db = scopeRev.ServiceProvider.GetRequiredService<ZentricDbContext>();
                    db.Reviews.Add(new ReviewDbModel
                    {
                        Id = Guid.NewGuid(),
                        ProductId = product.Id,
                        UserId = userId,
                        BuyerName = "Tester Duplicado",
                        Rating = 4,
                        Comment = "Segunda reseña",
                        CreatedAt = DateTime.UtcNow,
                        UpdatedAt = DateTime.UtcNow
                    });

                    var ex = await Assert.ThrowsAsync<DbUpdateException>(() => db.SaveChangesAsync());
                    AssertUniqueViolation23505(ex);
                }

                // 3. Duplicado en IdempotencyKeys (Key)
                using (var scopeIdem = _factory.Services.CreateScope())
                {
                    var db = scopeIdem.ServiceProvider.GetRequiredService<ZentricDbContext>();
                    db.IdempotencyKeys.Add(new IdempotencyKeyDbModel
                    {
                        Id = Guid.NewGuid(),
                        Key = idempotencyKey,
                        RequestPath = "/api/orders/cart",
                        RequestMethod = "POST",
                        ResponseStatusCode = (int)HttpStatusCode.OK,
                        ResponseBody = "\"22222222-2222-2222-2222-222222222222\"",
                        CreatedAt = DateTime.UtcNow,
                        ExpiresAt = DateTime.UtcNow.AddHours(1)
                    });

                    var ex = await Assert.ThrowsAsync<DbUpdateException>(() => db.SaveChangesAsync());
                    AssertUniqueViolation23505(ex);
                }
            }
            finally
            {
                using var cleanupScope = _factory.Services.CreateScope();
                var db = cleanupScope.ServiceProvider.GetRequiredService<ZentricDbContext>();
                await db.IdempotencyKeys.Where(k => k.Key == idempotencyKey).ExecuteDeleteAsync();
                await db.Products.Where(p => p.Id == product.Id).ExecuteDeleteAsync();
            }
        }

        private static void AssertUniqueViolation23505(DbUpdateException exception)
        {
            PostgresException? pgEx = null;
            for (Exception? current = exception; current != null; current = current.InnerException)
            {
                if (current is PostgresException candidate)
                {
                    pgEx = candidate;
                    break;
                }
            }

            Assert.NotNull(pgEx);
            Assert.Equal(PostgresErrorCodes.UniqueViolation, pgEx.SqlState);
        }
    }
}
