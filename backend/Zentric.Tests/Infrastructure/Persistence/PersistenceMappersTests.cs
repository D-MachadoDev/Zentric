using System;
using System.Collections.Generic;
using System.Linq;
using Xunit;
using Zentric.Domain.Billing;
using Zentric.Domain.Billing.Enums;
using Zentric.Domain.Buyers;
using Zentric.Domain.Buyers.ValueObjects;
using Zentric.Domain.Inventories;
using Zentric.Domain.Logistics;
using Zentric.Domain.Logistics.Enums;
using Zentric.Domain.Orders;
using Zentric.Domain.Orders.Entities;
using Zentric.Domain.Orders.Enums;
using Zentric.Domain.Payments;
using Zentric.Domain.Payments.Enums;
using Zentric.Domain.Products;
using Zentric.Domain.Products.Enums;
using Zentric.Domain.Products.ValueObjects;
using Zentric.Domain.Returns;
using Zentric.Domain.Returns.Enums;
using Zentric.Domain.Users;
using Zentric.Domain.Users.Enums;
using Zentric.Domain.Users.ValueObjects;
using Zentric.Domain.Warehouses;
using Zentric.Domain.Warehouses.Enum;
using Zentric.Infrastructure.Persistence.Mappers;
using Zentric.Infrastructure.Persistence.Models;

namespace Zentric.Tests.Infrastructure.Persistence
{
    /// <summary>
    /// Pruebas unitarias de ida y vuelta y ramas nulas/límite para los 16 mapeadores de persistencia.
    /// </summary>
    public sealed class PersistenceMappersTests
    {
        private static readonly string[] SampleReviewImageUrls = ["https://a.test/1.jpg"];

        /// <summary>
        /// Objetivo: Verificar la conversión ida y vuelta de CustomerOrderMapper incluyendo ítems y entregas digitales.
        /// Entradas: CustomerOrder pagado con OrderItem y DigitalDeliveryRecord.
        /// Aserciones: Todos los campos escalares y colecciones sobreviven ToDbModel -> ToDomain sin pérdida.
        /// </summary>
        [Fact(DisplayName = "1. CustomerOrderMapper: Round-trip completo conserva ítems, entregas digitales e importes")]
        public void CustomerOrderMapper_RoundTrip_PreservesItemsAndDigitalDeliveries()
        {
            var buyerId = Guid.NewGuid();
            var variantId = Guid.NewGuid();
            var vendorId = Guid.NewGuid();
            var order = new CustomerOrder(buyerId);
            order.AddItem(variantId, vendorId, 2, new Money(45_000m, "COP"));
            order.Checkout();
            order.MarkAsPaid();
            var itemId = order.Items.Single().Id;
            order.AddDigitalDelivery(new DigitalDeliveryRecord(
                order.Id,
                itemId,
                Guid.NewGuid(),
                variantId,
                "Curso Digital",
                "SKU-DIG-1"));

            var dbModel = CustomerOrderMapper.ToDbModel(order);
            var rehydrated = CustomerOrderMapper.ToDomain(dbModel);

            Assert.Equal(order.Id, rehydrated.Id);
            Assert.Equal(buyerId, rehydrated.BuyerId);
            Assert.Equal(OrderStatus.Paid, rehydrated.Status);
            Assert.NotNull(rehydrated.CheckoutStartedAt);
            var item = Assert.Single(rehydrated.Items);
            Assert.Equal(variantId, item.VariantId);
            Assert.Equal(vendorId, item.VendorId);
            Assert.Equal(2, item.Quantity);
            Assert.Equal(45_000m, item.UnitPrice.Amount);
            Assert.Equal("COP", item.UnitPrice.Currency);
            var delivery = Assert.Single(rehydrated.DigitalDeliveries);
            Assert.Equal("Curso Digital", delivery.ProductName);
            Assert.Equal("SKU-DIG-1", delivery.VariantSku);
        }

        /// <summary>
        /// Objetivo: Verificar que CustomerOrderMapper.ToDomain maneje colecciones nulas sin lanzar excepción.
        /// Entradas: CustomerOrderDbModel con Items = null y DigitalDeliveries = null.
        /// Aserciones: Retorna colecciones vacías válidas en el agregado de dominio.
        /// </summary>
        [Fact(DisplayName = "2. CustomerOrderMapper: ToDomain con colecciones nulas inicializa listas vacías")]
        public void CustomerOrderMapper_ToDomain_WithNullCollections_ReturnsEmptyCollections()
        {
            var dbModel = new CustomerOrderDbModel
            {
                Id = Guid.NewGuid(),
                BuyerId = Guid.NewGuid(),
                Status = OrderStatus.Cart,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow,
                Items = null!,
                DigitalDeliveries = null!
            };

            var domain = CustomerOrderMapper.ToDomain(dbModel);

            Assert.Equal(dbModel.Id, domain.Id);
            Assert.Empty(domain.Items);
            Assert.Empty(domain.DigitalDeliveries);
        }

        /// <summary>
        /// Objetivo: Verificar ida y vuelta y rama de Shipments nulo en FulfillmentOrderMapper.
        /// Entradas: FulfillmentOrder con Shipment y FulfillmentOrderDbModel con Shipments = null.
        /// Aserciones: Conserva envíos en round-trip y devuelve lista vacía cuando Shipments es null.
        /// </summary>
        [Fact(DisplayName = "3. FulfillmentOrderMapper: Round-trip con envíos y manejo de Shipments nulo")]
        public void FulfillmentOrderMapper_RoundTripAndNullShipments_PreservesState()
        {
            var fulfillment = new FulfillmentOrder(Guid.NewGuid(), Guid.NewGuid());
            var warehouseId = Guid.NewGuid();
            fulfillment.AddShipment(warehouseId, "TRK-9988");
            fulfillment.CancelDueToNoStock();

            var dbModel = FulfillmentOrderMapper.ToDbModel(fulfillment);
            var rehydrated = FulfillmentOrderMapper.ToDomain(dbModel);

            Assert.Equal(fulfillment.Id, rehydrated.Id);
            Assert.Equal(FulfillmentStatus.Cancelled, rehydrated.Status);
            Assert.Equal("Stock Fantasma", rehydrated.CancellationReason);
            var shipment = Assert.Single(rehydrated.Shipments);
            Assert.Equal(warehouseId, shipment.WarehouseId);
            Assert.Equal("TRK-9988", shipment.TrackingNumber);

            dbModel.Shipments = null!;
            var withoutShipments = FulfillmentOrderMapper.ToDomain(dbModel);
            Assert.Empty(withoutShipments.Shipments);
        }

        /// <summary>
        /// Objetivo: Verificar ProductMapper en round-trip con precio por variante (__price__) y ramas nulas/inválidas.
        /// Entradas: Product físico con variante y atributo __price__, y DbModels con __price__ inválido/cero y colecciones nulas.
        /// Aserciones: __price__ válido se convierte en PriceAmount; inválido o <= 0 se ignora (null); nulos no lanzan excepción.
        /// </summary>
        [Fact(DisplayName = "4. ProductMapper: Round-trip con __price__ y tolerancia a atributos inválidos o colecciones nulas")]
        public void ProductMapper_RoundTripAndEdgeBranches_HandledCorrectly()
        {
            var vendorId = Guid.NewGuid();
            var product = new Product(
                "Teclado",
                "Mecánico",
                new Money(250_000m, "COP"),
                vendorId,
                ProductType.Physical,
                new (string Sku, IEnumerable<VariantAttribute> Attributes)[]
                {
                    ("SKU-KB-1", new[] { new VariantAttribute("Switch", "Red") })
                },
                "https://img.zentric.test/kb.png",
                "perifericos");
            product.AddVariant("SKU-KB-2", new[] { new VariantAttribute("Color", "Negro") }, priceAmount: 299_000m);

            var dbModel = ProductMapper.ToDbModel(product);
            var rehydrated = ProductMapper.ToDomain(dbModel);

            Assert.Equal(product.Id, rehydrated.Id);
            Assert.Equal(2, rehydrated.Variants.Count);
            var v1 = rehydrated.Variants.Single(v => v.Sku == "SKU-KB-1");
            Assert.Null(v1.PriceAmount);
            Assert.Single(v1.Attributes);
            var v2 = rehydrated.Variants.Single(v => v.Sku == "SKU-KB-2");
            Assert.Equal(299_000m, v2.PriceAmount);

            var invalidPriceDb = new ProductDbModel
            {
                Id = Guid.NewGuid(),
                VendorId = vendorId,
                Name = "Test",
                Description = "Desc",
                Price = new MoneyDbModel { Amount = 100m, Currency = "COP" },
                Type = ProductType.Physical,
                Status = ProductStatus.Published,
                Variants = new List<ProductVariantDbModel>
                {
                    new()
                    {
                        Id = Guid.NewGuid(),
                        Sku = "SKU-BAD-PRICE",
                        IsActive = true,
                        Attributes = new List<VariantAttributeDbModel>
                        {
                            new() { Name = "__price__", Value = "not-a-number" },
                            new() { Name = "__price__", Value = "0" }
                        }
                    },
                    new()
                    {
                        Id = Guid.NewGuid(),
                        Sku = "SKU-NULL-ATTRS",
                        IsActive = true,
                        Attributes = null!
                    }
                }
            };
            var mappedInvalid = ProductMapper.ToDomain(invalidPriceDb);
            Assert.All(mappedInvalid.Variants, v => Assert.Null(v.PriceAmount));

            invalidPriceDb.Variants = null!;
            var mappedNoVariants = ProductMapper.ToDomain(invalidPriceDb);
            Assert.Empty(mappedNoVariants.Variants);
        }

        /// <summary>
        /// Objetivo: Verificar ReturnRequestMapper en ida y vuelta conservando estado de inspección y aprobación.
        /// Entradas: ReturnRequest inspeccionado y aprobado.
        /// Aserciones: Todos los campos coinciden tras ToDbModel -> ToDomain.
        /// </summary>
        [Fact(DisplayName = "5. ReturnRequestMapper: Round-trip conserva estado, inspección y aprobación de vendedor")]
        public void ReturnRequestMapper_RoundTrip_PreservesFields()
        {
            var req = new ReturnRequest(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), 3, ProductType.Physical);
            req.InspectByLogistics(true);
            req.ApproveByVendor(isSameWarehouseAndVendor: false);

            var rehydrated = ReturnRequestMapper.ToDomain(ReturnRequestMapper.ToDbModel(req));

            Assert.Equal(req.Id, rehydrated.Id);
            Assert.Equal(req.CustomerOrderId, rehydrated.CustomerOrderId);
            Assert.Equal(req.VariantId, rehydrated.VariantId);
            Assert.Equal(req.WarehouseId, rehydrated.WarehouseId);
            Assert.Equal(3, rehydrated.Quantity);
            Assert.True(rehydrated.IsGoodCondition);
            Assert.True(rehydrated.VendorApproved);
            Assert.Equal(ReturnStatus.Approved, rehydrated.Status);
        }

        /// <summary>
        /// Objetivo: Verificar SellerPayoutMapper y SellerBankAccountMapper en round-trip.
        /// Entradas: SellerPayout completado y SellerBankAccount creado.
        /// Aserciones: Montos, estado, referencia, fechas y datos bancarios coinciden tras round-trip.
        /// </summary>
        [Fact(DisplayName = "6. SellerPayoutMapper y SellerBankAccountMapper: Round-trip conserva datos financieros")]
        public void SellerPayoutAndBankAccountMappers_RoundTrip_PreservesFields()
        {
            var sellerId = Guid.NewGuid();
            var payout = new SellerPayout(sellerId, 180_000m, "Bancolombia - Ahorros", "RET-TEST-01", "cop");
            payout.MarkAsCompleted();

            var payoutDomain = SellerPayoutMapper.ToDomain(SellerPayoutMapper.ToDbModel(payout));
            Assert.Equal(payout.Id, payoutDomain.Id);
            Assert.Equal(sellerId, payoutDomain.SellerId);
            Assert.Equal(180_000m, payoutDomain.Amount);
            Assert.Equal("COP", payoutDomain.Currency);
            Assert.Equal("Completed", payoutDomain.Status);
            Assert.Equal("RET-TEST-01", payoutDomain.ReferenceNumber);
            Assert.NotNull(payoutDomain.ProcessedAt);

            var bank = new SellerBankAccount(sellerId, "Bancolombia", "Ahorros", "12345678", "Valeria", "901222333");
            var bankDomain = SellerBankAccountMapper.ToDomain(SellerBankAccountMapper.ToDbModel(bank));
            Assert.Equal(bank.Id, bankDomain.Id);
            Assert.Equal("Bancolombia", bankDomain.BankName);
            Assert.Equal("12345678", bankDomain.AccountNumber);
            Assert.Equal("901222333", bankDomain.DocumentNumber);
        }

        /// <summary>
        /// Objetivo: Verificar PaymentReceiptMapper incluyendo créditos de reembolso y capacidad de seguir reembolsando el agregado rehidratado.
        /// Entradas: PaymentReceipt aprobado con un RefundCredit parcial.
        /// Aserciones: Rehidrata créditos y permite aplicar un segundo Refund sin NullReferenceException.
        /// </summary>
        [Fact(DisplayName = "7. PaymentReceiptMapper: Round-trip rehidrata créditos y permite reembolsos posteriores")]
        public void PaymentReceiptMapper_RoundTrip_PreservesCreditsAndMutableList()
        {
            var orderId = Guid.NewGuid();
            var receipt = PaymentReceipt.Create(orderId, new Money(100_000m, "COP"));
            receipt.Approve("TX-001");
            receipt.Refund(new RefundCredit(
                receipt.Id,
                Guid.NewGuid(),
                orderId,
                Guid.NewGuid(),
                Guid.NewGuid(),
                1,
                new Money(40_000m, "COP"),
                "partial-return",
                Guid.NewGuid(),
                DateTime.UtcNow));

            var rehydrated = PaymentReceiptMapper.ToDomain(PaymentReceiptMapper.ToDbModel(receipt));

            Assert.Equal(receipt.Id, rehydrated.Id);
            Assert.Equal(PaymentStatus.Approved, rehydrated.Status);
            Assert.Equal(40_000m, rehydrated.RefundedAmount.Amount);
            Assert.Single(rehydrated.Credits);

            rehydrated.Refund(new Money(60_000m, "COP"));
            Assert.Equal(PaymentStatus.Refunded, rehydrated.Status);
            Assert.Equal(100_000m, rehydrated.RefundedAmount.Amount);
        }

        /// <summary>
        /// Objetivo: Verificar RefundAuditMapper para auditorías automáticas (nulos) y manuales (actor presente).
        /// Entradas: RefundAudit.CreateAuto y RefundAudit.CreateManual.
        /// Aserciones: Preserva nulos en automático y actor/rol/error en manual.
        /// </summary>
        [Fact(DisplayName = "8. RefundAuditMapper: Round-trip preserva auditoría automática y manual")]
        public void RefundAuditMapper_RoundTrip_PreservesAutoAndManualFields()
        {
            var autoAudit = RefundAudit.CreateAuto(
                Guid.NewGuid(), Guid.NewGuid(), null, Guid.NewGuid(),
                "ghost-stock", RefundAuditOutcome.Credited, 50_000m, "COP");
            var autoRehydrated = RefundAuditMapper.ToDomain(RefundAuditMapper.ToDbModel(autoAudit));
            Assert.Equal(RefundDecisionType.Automatic, autoRehydrated.DecisionType);
            Assert.Null(autoRehydrated.ActorId);
            Assert.Null(autoRehydrated.ActorRole);

            var actorId = Guid.NewGuid();
            var manualAudit = RefundAudit.CreateManual(
                Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(),
                "admin-override", actorId, UserRole.Administrator, RefundAuditOutcome.InsufficientBalance,
                10_000m, "COP", "saldo insuficiente");
            var manualRehydrated = RefundAuditMapper.ToDomain(RefundAuditMapper.ToDbModel(manualAudit));
            Assert.Equal(actorId, manualRehydrated.ActorId);
            Assert.Equal(UserRole.Administrator, manualRehydrated.ActorRole);
            Assert.Equal("saldo insuficiente", manualRehydrated.ErrorMessage);
        }

        /// <summary>
        /// Objetivo: Verificar ReviewMapper con imágenes, sin imágenes y fallback de BuyerName nulo/vacío.
        /// Entradas: Review con ImageUrls, Review sin ImageUrls, y ReviewDbModel con BuyerName vacío y ImageUrlsJson nulo.
        /// Aserciones: Serializa/deserializa URLs y aplica fallback 'Comprador verificado'.
        /// </summary>
        [Fact(DisplayName = "9. ReviewMapper: Round-trip con imágenes y fallback de nombre/imágenes vacías")]
        public void ReviewMapper_RoundTripAndFallbacks_WorkCorrectly()
        {
            var withImages = new Review(Guid.NewGuid(), Guid.NewGuid(), 5, "Excelente", "Ana", SampleReviewImageUrls);
            var rehydratedWithImages = ReviewMapper.ToDomain(ReviewMapper.ToDbModel(withImages));
            Assert.Equal("Ana", rehydratedWithImages.BuyerName);
            Assert.Equal(SampleReviewImageUrls, rehydratedWithImages.ImageUrls);

            var withoutImages = new Review(Guid.NewGuid(), Guid.NewGuid(), 4, null, "Carlos");
            var dbNoImages = ReviewMapper.ToDbModel(withoutImages);
            Assert.Null(dbNoImages.ImageUrlsJson);
            var rehydratedNoImages = ReviewMapper.ToDomain(dbNoImages);
            Assert.Empty(rehydratedNoImages.ImageUrls);

            dbNoImages.BuyerName = "   ";
            var fallbackBuyer = ReviewMapper.ToDomain(dbNoImages);
            Assert.Equal("Comprador verificado", fallbackBuyer.BuyerName);
        }

        /// <summary>
        /// Objetivo: Verificar InventoryMapper, WarehouseMapper, InvoiceMapper, BuyerFavoriteMapper, SellerProfileMapper, BuyerMapper y UserDbModelMapper.
        /// Entradas: Instancias de dominio válidas y registros de ajuste de stock.
        /// Aserciones: Todos los mapeadores preservan identidad, estado, Value Objects y fechas en round-trip.
        /// </summary>
        [Fact(DisplayName = "10. Resto de mappers (Inventory, Warehouse, Invoice, Favorite, Profile, Buyer, User): Round-trip íntegro")]
        public void RemainingMappers_RoundTrip_PreserveAllProperties()
        {
            var inv = new Inventory(Guid.NewGuid(), Guid.NewGuid(), 10, 2, 1);
            var invRehydrated = InventoryMapper.ToDomain(InventoryMapper.ToDbModel(inv));
            var t1 = DateTime.UtcNow.AddMinutes(-10);
            var t2 = DateTime.UtcNow.AddMinutes(-5);
            InventoryMapper.WithAdjustments(invRehydrated, new[]
            {
                new StockAdjustmentDbModel { Id = Guid.NewGuid(), InventoryId = inv.Id, SystemQuantity = 10, PhysicalQuantity = 8, CountedBy = Guid.NewGuid(), Reason = "segundo", CountedAt = t2 },
                new StockAdjustmentDbModel { Id = Guid.NewGuid(), InventoryId = inv.Id, SystemQuantity = 12, PhysicalQuantity = 10, CountedBy = Guid.NewGuid(), Reason = "primero", CountedAt = t1 }
            });
            Assert.Equal(2, invRehydrated.AdjustmentHistory.Count);
            Assert.Equal("primero", invRehydrated.AdjustmentHistory.First().Reason);

            var wh = new Warehouse("Bodega Norte", "Bogotá", 500, WarehouseType.Vendor, Guid.NewGuid());
            wh.Deactivate();
            var whRehydrated = WarehouseMapper.ToDomain(WarehouseMapper.ToDbModel(wh));
            Assert.Equal("Bodega Norte", whRehydrated.Name);
            Assert.False(whRehydrated.IsActive);

            var invoice = Invoice.CreateMaster(Guid.NewGuid(), new Money(120_000m, "COP"));
            invoice.Annull("chargeback");
            var invDbRehydrated = InvoiceMapper.ToDomain(InvoiceMapper.ToDbModel(invoice));
            Assert.Equal(InvoiceStatus.Anulled, invDbRehydrated.Status);
            Assert.Equal("chargeback", invDbRehydrated.AnulledReason);
            Assert.NotNull(invDbRehydrated.AnulledAt);

            var fav = new BuyerFavorite(Guid.NewGuid(), Guid.NewGuid());
            var favRehydrated = BuyerFavoriteMapper.ToDomain(BuyerFavoriteMapper.ToDbModel(fav));
            Assert.Equal(fav.UserId, favRehydrated.UserId);
            Assert.Equal(fav.ProductId, favRehydrated.ProductId);

            var profile = new SellerProfile(Guid.NewGuid(), "Tienda Z", "https://logo.test/z.png", isVerified: true);
            var profileRehydrated = SellerProfileMapper.ToDomain(SellerProfileMapper.ToDbModel(profile));
            Assert.Equal("Tienda Z", profileRehydrated.StoreName);
            Assert.True(profileRehydrated.IsVerified);

            var buyer = new Buyer(Guid.NewGuid(), new Address("Cra 7", "Bogotá", "DC", "110111", "Colombia"), "+573001112233");
            var buyerRehydrated = BuyerMapper.ToDomain(BuyerMapper.ToDbModel(buyer));
            Assert.Equal("Cra 7", buyerRehydrated.MainAddress.Street);
            Assert.Equal("+573001112233", buyerRehydrated.Phone);

            var user = new User("DOC-99", new FullName("Laura", "Gómez"), new Email("laura@zentric.local"), "hash", UserRole.Seller);
            user.Block();
            var userRehydrated = UserDbModelMapper.ToDomain(UserDbModelMapper.ToDbModel(user));
            Assert.Equal(user.Id, userRehydrated.Id);
            Assert.Equal(UserStatus.Blocked, userRehydrated.Status);
            Assert.Equal("laura@zentric.local", userRehydrated.Email.Value);
        }
    }
}
