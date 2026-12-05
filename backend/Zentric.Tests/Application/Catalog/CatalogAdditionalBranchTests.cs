using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Moq;
using Xunit;
using Zentric.Application.Catalog.Commands;
using Zentric.Application.Catalog.Queries;
using Zentric.Application.Common.Models;
using Zentric.Application.Common.Ports;
using Zentric.Domain.Inventories.Ports;
using Zentric.Domain.Products;
using Zentric.Domain.Products.Enums;
using Zentric.Domain.Products.Ports;
using Zentric.Domain.Products.ValueObjects;

namespace Zentric.Tests.Application.Catalog
{
    public class CatalogAdditionalBranchTests
    {
        private readonly Mock<IProductRepository> _productRepoMock = new();
        private readonly Mock<IInventoryRepository> _inventoryRepoMock = new();
        private readonly Mock<IUserRecentlyViewedRepository> _recentRepoMock = new();
        private readonly Mock<IUnitOfWork> _uowMock = new();

        private GetRecentlyViewedQueryHandler CreateRecentlyViewedHandler()
            => new(_productRepoMock.Object, _inventoryRepoMock.Object, _recentRepoMock.Object);

        private UpdateProductCommandHandler CreateUpdateProductHandler()
            => new(_productRepoMock.Object, _uowMock.Object);

        private AddProductVariantCommandHandler CreateAddVariantHandler()
            => new(_productRepoMock.Object, _uowMock.Object);

        private static Product CreatePhysicalProduct(Guid vendorId, string name = "Laptop")
        {
            var product = new Product(
                name,
                "Descripción",
                new Money(2_500_000m, "COP"),
                vendorId,
                ProductType.Physical,
                new List<(string Sku, IEnumerable<VariantAttribute> Attributes)>
                {
                    ("LAP-16", new List<VariantAttribute> { new("RAM", "16GB") })
                },
                imageUrl: "https://img.zentric.co/lap.png",
                category: "Tecnología");
            product.Variants.Single().SetPrice(2_750_000m);
            product.SetRatingMetrics(4.5m, 3);
            return product;
        }

        // -------------------- GetRecentlyViewedQueryHandler --------------------

        /// <summary>
        /// Objetivo: Verificar que si el usuario no tiene productos vistos recientemente,
        /// GetRecentlyViewedQueryHandler retorna una colección vacía sin consultar el repositorio de productos.
        /// Entradas: GetByUserIdAsync retorna lista vacía.
        /// Aserciones: Result.IsSuccess con lista vacía y GetAllAsync nunca invocado.
        /// </summary>
        [Fact(DisplayName = "1. GetRecentlyViewed sin historial retorna lista vacía sin consultar productos")]
        public async Task GetRecentlyViewed_EmptyHistory_ReturnsEmptyWithoutProductQuery()
        {
            var callerId = Guid.NewGuid();
            _recentRepoMock.Setup(r => r.GetByUserIdAsync(callerId, 10, It.IsAny<CancellationToken>()))
                .ReturnsAsync(Array.Empty<UserRecentlyViewed>());

            var result = await CreateRecentlyViewedHandler().Handle(
                new GetRecentlyViewedQuery(callerId, 10), CancellationToken.None);

            Assert.True(result.IsSuccess);
            Assert.Empty(result.Value);
            _productRepoMock.Verify(
                p => p.GetAllAsync(It.IsAny<Guid?>(), It.IsAny<ProductStatus?>(), It.IsAny<CancellationToken>()),
                Times.Never);
        }

        /// <summary>
        /// Objetivo: Verificar que GetRecentlyViewedQueryHandler filtra productos ausentes o no publicados
        /// y mapea variantes, atributos, precio efectivo (v.PriceAmount ?? product.Price.Amount), stock y rating.
        /// Entradas: 2 registros recientes: 1 publicado (con variante y precio propio) y 1 inexistente/suspendido.
        /// Aserciones: Result.IsSuccess con 1 único ProductDto correctamente mapeado en stock, precio y calificación.
        /// </summary>
        [Fact(DisplayName = "2. GetRecentlyViewed filtra productos no publicados y mapea variantes, stock y rating")]
        public async Task GetRecentlyViewed_FiltersMissingAndMapsVariantsAndRatings()
        {
            var callerId = Guid.NewGuid();
            var publishedProduct = CreatePhysicalProduct(Guid.NewGuid(), "Ultrabook");
            var variant = publishedProduct.Variants.Single();
            var missingProductId = Guid.NewGuid();

            var entries = new List<UserRecentlyViewed>
            {
                new(callerId, missingProductId, DateTime.UtcNow),
                new(callerId, publishedProduct.Id, DateTime.UtcNow.AddMinutes(-5))
            };

            _recentRepoMock.Setup(r => r.GetByUserIdAsync(callerId, 20, It.IsAny<CancellationToken>()))
                .ReturnsAsync(entries);
            _productRepoMock.Setup(p => p.GetAllAsync(null, ProductStatus.Published, It.IsAny<CancellationToken>()))
                .ReturnsAsync(new List<Product> { publishedProduct });
            _inventoryRepoMock.Setup(i => i.GetTotalAvailableStockAsync(variant.Id, It.IsAny<CancellationToken>()))
                .ReturnsAsync(12);

            var result = await CreateRecentlyViewedHandler().Handle(
                new GetRecentlyViewedQuery(callerId, 20), CancellationToken.None);

            Assert.True(result.IsSuccess);
            var dto = Assert.Single(result.Value);
            Assert.Equal(publishedProduct.Id, dto.Id);
            Assert.Equal("Ultrabook", dto.Name);
            Assert.Equal("Tecnología", dto.Category);
            Assert.Equal(4.5m, dto.AverageRating);
            Assert.Equal(3, dto.ReviewsCount);

            var vDto = Assert.Single(dto.Variants);
            Assert.Equal(variant.Id, vDto.Id);
            Assert.Equal(12, vDto.AvailableStock);
            Assert.Equal(2_750_000m, vDto.Price);
            Assert.Single(vDto.Attributes!);
        }

        // -------------------- UpdateProductCommandHandler --------------------

        /// <summary>
        /// Objetivo: Verificar que UpdateProductCommandHandler retorna NotFound si el producto no existe,
        /// y Failure si quien llama no es el vendedor propietario.
        /// Entradas: Producto inexistente; producto existente con CallerId distinto a VendorId.
        /// Aserciones: ErrorKind.NotFound cuando falta y ErrorKind.Validation cuando es ajeno.
        /// </summary>
        [Fact(DisplayName = "3. UpdateProduct retorna NotFound si no existe y Failure si el llamante no es dueño")]
        public async Task UpdateProduct_MissingAndForeignCaller_ReturnExpectedFailures()
        {
            var missingId = Guid.NewGuid();
            _productRepoMock.Setup(r => r.GetByIdAsync(missingId, It.IsAny<CancellationToken>()))
                .ReturnsAsync((Product?)null);

            var notFound = await CreateUpdateProductHandler().Handle(
                new UpdateProductCommand(missingId, "N", "D", 100m, "COP", Guid.NewGuid()),
                CancellationToken.None);

            Assert.True(notFound.IsFailure);
            Assert.Equal(ErrorKind.NotFound, notFound.ErrorKind);

            var ownerId = Guid.NewGuid();
            var product = CreatePhysicalProduct(ownerId);
            _productRepoMock.Setup(r => r.GetByIdAsync(product.Id, It.IsAny<CancellationToken>()))
                .ReturnsAsync(product);

            var forbidden = await CreateUpdateProductHandler().Handle(
                new UpdateProductCommand(product.Id, "N", "D", 100m, "COP", Guid.NewGuid()),
                CancellationToken.None);

            Assert.True(forbidden.IsFailure);
            Assert.Equal(ErrorKind.Validation, forbidden.ErrorKind);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }

        /// <summary>
        /// Objetivo: Verificar que UpdateProductCommandHandler actualiza los datos del producto cuando es el dueño
        /// y captura ArgumentException/InvalidOperationException si falla una regla de dominio.
        /// Entradas: Actualización válida por el dueño; actualización con nombre vacío o producto eliminado.
        /// Aserciones: Success con propiedades actualizadas en caso válido; Failure en invariante rota.
        /// </summary>
        [Fact(DisplayName = "4. UpdateProduct actualiza producto válido del dueño y captura errores de dominio")]
        public async Task UpdateProduct_ValidOwnerSucceedsAndDomainErrorReturnsFailure()
        {
            var ownerId = Guid.NewGuid();
            var product = CreatePhysicalProduct(ownerId);
            _productRepoMock.Setup(r => r.GetByIdAsync(product.Id, It.IsAny<CancellationToken>()))
                .ReturnsAsync(product);

            var ok = await CreateUpdateProductHandler().Handle(
                new UpdateProductCommand(product.Id, "Laptop Pro", "Nueva desc", 3_000_000m, "COP", ownerId, "https://img.zentric.co/new.png", "Computación"),
                CancellationToken.None);

            Assert.True(ok.IsSuccess);
            Assert.Equal("Laptop Pro", product.Name);
            Assert.Equal(3_000_000m, product.Price.Amount);
            Assert.Equal("Computación", product.Category);
            _productRepoMock.Verify(r => r.UpdateAsync(product, It.IsAny<CancellationToken>()), Times.Once);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);

            var invalidArg = await CreateUpdateProductHandler().Handle(
                new UpdateProductCommand(product.Id, "   ", "Desc", 100m, "COP", ownerId),
                CancellationToken.None);
            Assert.True(invalidArg.IsFailure);
            Assert.Equal(ErrorKind.Validation, invalidArg.ErrorKind);

            product.Delete();
            var deletedErr = await CreateUpdateProductHandler().Handle(
                new UpdateProductCommand(product.Id, "Valido", "Desc", 100m, "COP", ownerId),
                CancellationToken.None);
            Assert.True(deletedErr.IsFailure);
            Assert.Equal(ErrorKind.Validation, deletedErr.ErrorKind);
        }

        // -------------------- AddProductVariantCommandHandler --------------------

        /// <summary>
        /// Objetivo: Verificar que AddProductVariantCommandHandler retorna NotFound si el producto falta o es ajeno,
        /// agrega variante válida con precio opcional y captura ArgumentException/InvalidOperationException.
        /// Entradas: Producto inexistente; vendedor ajeno; variante nueva válida; SKU vacío y SKU duplicado.
        /// Aserciones: NotFound en faltante/ajeno; Success(variantId) en válido; Failure en SKU vacío/duplicado.
        /// </summary>
        [Fact(DisplayName = "5. AddProductVariant valida existencia, dueño, éxito al agregar y errores de SKU")]
        public async Task AddProductVariant_CoversNotFoundOwnershipSuccessAndDomainExceptions()
        {
            var missingId = Guid.NewGuid();
            _productRepoMock.Setup(r => r.GetByIdAsync(missingId, It.IsAny<CancellationToken>()))
                .ReturnsAsync((Product?)null);

            var attrs = new List<VariantAttributeDto> { new("Color", "Azul") };
            var missingRes = await CreateAddVariantHandler().Handle(
                new AddProductVariantCommand(missingId, Guid.NewGuid(), "SKU-X", attrs),
                CancellationToken.None);
            Assert.Equal(ErrorKind.NotFound, missingRes.ErrorKind);

            var ownerId = Guid.NewGuid();
            var product = CreatePhysicalProduct(ownerId);
            _productRepoMock.Setup(r => r.GetByIdAsync(product.Id, It.IsAny<CancellationToken>()))
                .ReturnsAsync(product);

            var foreignRes = await CreateAddVariantHandler().Handle(
                new AddProductVariantCommand(product.Id, Guid.NewGuid(), "SKU-X", attrs),
                CancellationToken.None);
            Assert.Equal(ErrorKind.NotFound, foreignRes.ErrorKind);

            var validRes = await CreateAddVariantHandler().Handle(
                new AddProductVariantCommand(product.Id, ownerId, "lap-32", new List<VariantAttributeDto> { new("RAM", "32GB") }, 3_200_000m),
                CancellationToken.None);
            Assert.True(validRes.IsSuccess);
            Assert.NotEqual(Guid.Empty, validRes.Value);
            Assert.Contains(product.Variants, v => v.Id == validRes.Value && v.Sku == "LAP-32" && v.PriceAmount == 3_200_000m);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);

            var blankSkuRes = await CreateAddVariantHandler().Handle(
                new AddProductVariantCommand(product.Id, ownerId, "  ", attrs),
                CancellationToken.None);
            Assert.True(blankSkuRes.IsFailure);
            Assert.Equal(ErrorKind.Validation, blankSkuRes.ErrorKind);

            var duplicateSkuRes = await CreateAddVariantHandler().Handle(
                new AddProductVariantCommand(product.Id, ownerId, "LAP-32", attrs),
                CancellationToken.None);
            Assert.True(duplicateSkuRes.IsFailure);
            Assert.Equal(ErrorKind.Validation, duplicateSkuRes.ErrorKind);
        }
    }
}
