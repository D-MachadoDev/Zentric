using Zentric.Domain.Products;
using Zentric.Domain.Products.Enums;
using Zentric.Domain.Products.ValueObjects;

namespace Zentric.Tests.Products;

/// <summary>
/// Pruebas de caracterización del agregado Product.
/// Regla protegida: CA/ invariante 5 ("todo producto creado entra de
/// inmediato a estado publicado, sin aprobación previa").
/// Nota: la especificación declara ProductStatus (Published/Suspended/
/// Discontinued); el código usa IsActive + DeletedAt. Hallazgo C-05/,
/// decisión pendiente. Estas pruebas fijan el comportamiento actual.
/// </summary>
public sealed class ProductTests
{
    private static readonly Guid VendorId = Guid.NewGuid();

    // Regla (AD) — un producto Fisico exige al menos una variante, por
    // eso el helper por defecto crea un Digital (CAsin logistica ni inventario).
    private static Product CreateProduct(ProductType type = ProductType.Digital)
        => new("Camiseta", "Camiseta de algodón", new Money(25.50m, "COP"), VendorId, type);

    private static Product CreatePhysicalProduct(string sku = "CAM-M")
        => new(
            "Camiseta",
            "Camiseta de algodón",
            new Money(25.50m, "COP"),
            VendorId,
            ProductType.Physical,
            new List<(string Sku, IEnumerable<VariantAttribute> Attributes)>
            {
                (sku, new List<VariantAttribute> { new("Talla", "M") })
            });

    [Fact]
    public void Constructor_ValidData_StartsActiveAndSellable()
    {
        var product = CreateProduct();

        Assert.NotEqual(Guid.Empty, product.Id);
        Assert.Equal(VendorId, product.VendorId);
        Assert.Equal(ProductStatus.Published, product.Status);
        Assert.True(product.CanBeSold);
        Assert.False(product.IsDeleted);
    }

    [Fact]
    public void Constructor_ValidData_TrimsTextFields()
    {
        var product = new Product("  Camiseta  ", "  Tela  ", new Money(1m, "COP"), VendorId, ProductType.Digital);

        Assert.Equal("Camiseta", product.Name);
        Assert.Equal("Tela", product.Description);
    }

    [Fact]
    public void Constructor_EmptyName_ThrowsArgumentException()
    {
        var exception = Assert.Throws<ArgumentException>(
            () => new Product(" ", "Descripción", new Money(1m, "COP"), VendorId, ProductType.Physical));

        Assert.Equal("name", exception.ParamName);
    }

    [Fact]
    public void Constructor_EmptyDescription_ThrowsArgumentException()
    {
        Assert.Throws<ArgumentException>(
            () => new Product("Camiseta", " ", new Money(1m, "COP"), VendorId, ProductType.Physical));
    }

    [Fact]
    public void Constructor_EmptyVendorId_ThrowsArgumentException()
    {
        var exception = Assert.Throws<ArgumentException>(
            () => new Product("Camiseta", "Descripción", new Money(1m, "COP"), Guid.Empty, ProductType.Physical));

        Assert.Equal("vendorId", exception.ParamName);
    }

    [Fact]
    public void Constructor_UndefinedProductType_ThrowsArgumentOutOfRangeException()
    {
        Assert.Throws<ArgumentOutOfRangeException>(
            () => new Product("Camiseta", "Descripción", new Money(1m, "COP"), VendorId, (ProductType)99));
    }

    [Fact]
    public void Constructor_NullPrice_ThrowsArgumentNullException()
    {
        Assert.Throws<ArgumentNullException>(
            () => new Product("Camiseta", "Descripción", null!, VendorId, ProductType.Physical));
    }

    [Fact]
    public void UpdatePrice_ActiveProduct_ReplacesPrice()
    {
        var product = CreateProduct();
        var newPrice = new Money(30m, "COP");

        product.UpdatePrice(newPrice);

        Assert.Equal(newPrice, product.Price);
    }

    [Fact]
    public void UpdatePrice_DeletedProduct_ThrowsInvalidOperationException()
    {
        var product = CreateProduct();
        product.Delete();

        Assert.Throws<InvalidOperationException>(() => product.UpdatePrice(new Money(30m, "COP")));
    }

    [Fact]
    public void Suspend_ActiveProduct_DeactivatesAndBlocksSale()
    {
        var product = CreateProduct();

        product.Suspend();

        Assert.NotEqual(ProductStatus.Published, product.Status);
        Assert.False(product.CanBeSold);
    }

    [Fact]
    public void Suspend_AlreadyInactiveProduct_ThrowsInvalidOperationException()
    {
        var product = CreateProduct();
        product.Suspend();

        Assert.Throws<InvalidOperationException>(() => product.Suspend());
    }

    [Fact]
    public void Publish_InactiveProduct_ActivatesProduct()
    {
        var product = CreateProduct();
        product.Suspend();

        product.Publish();

        Assert.Equal(ProductStatus.Published, product.Status);
        Assert.True(product.CanBeSold);
    }

    [Fact]
    public void Deactivate_DeletedProduct_ThrowsInvalidOperationException()
    {
        var product = CreateProduct();
        product.Delete();

        Assert.Throws<InvalidOperationException>(() => product.Suspend());
    }

    [Fact]
    public void Delete_ActiveProduct_MarksAsDeletedAndNotSellable()
    {
        var product = CreateProduct();

        product.Delete();

        Assert.True(product.IsDeleted);
        Assert.False(product.CanBeSold);
    }

    [Fact]
    public void Delete_AlreadyDeletedProduct_ThrowsInvalidOperationException()
    {
        var product = CreateProduct();
        product.Delete();

        Assert.Throws<InvalidOperationException>(() => product.Delete());
    }

    [Fact]
    public void Restore_DeletedProduct_ReactivatesProduct()
    {
        var product = CreateProduct();
        product.Delete();

        product.Restore();

        Assert.False(product.IsDeleted);
        Assert.True(product.CanBeSold);
    }

    [Fact]
    public void Restore_NotDeletedProduct_ThrowsInvalidOperationException()
    {
        var product = CreateProduct();

        Assert.Throws<InvalidOperationException>(() => product.Restore());
    }

    [Fact]
    public void UpdateType_PhysicalProductToDigital_ReplacesType()
    {
        var product = CreatePhysicalProduct();

        product.UpdateType(ProductType.Digital);

        Assert.Equal(ProductType.Digital, product.Type);
    }

    [Fact]
    public void Variants_NewProduct_StartsEmpty()
    {
        var product = CreateProduct();

        Assert.Empty(product.Variants);
    }

    [Fact]
    public void AddVariant_ValidSku_AddsVariantLinkedToProduct()
    {
        var product = CreateProduct();

        var variant = product.AddVariant("cam-m", new List<VariantAttribute> { new("Talla", "M") });

        Assert.Single(product.Variants);
        Assert.Equal(product.Id, variant.ProductId);
        Assert.Contains(product.Variants, v => v.Id == variant.Id);
    }

    [Fact]
    public void AddVariant_LowerCaseSku_NormalizesToUpperCase()
    {
        var product = CreateProduct();

        var variant = product.AddVariant("  cam-m  ", new List<VariantAttribute> { new("Talla", "M") });

        Assert.Equal("CAM-M", variant.Sku);
    }

    [Fact]
    public void AddVariant_EmptySku_ThrowsArgumentException()
    {
        var product = CreateProduct();

        var exception = Assert.Throws<ArgumentException>(
            () => product.AddVariant("   ", new List<VariantAttribute> { new("Talla", "M") }));

        Assert.Equal("sku", exception.ParamName);
    }

    [Fact]
    public void AddVariant_RepeatedSkuInSameProduct_ThrowsInvalidOperationException()
    {
        var product = CreateProduct();
        product.AddVariant("CAM-M", new List<VariantAttribute> { new("Talla", "M") });

        Assert.Throws<InvalidOperationException>(
            () => product.AddVariant("cam-m", new List<VariantAttribute> { new("Talla", "L") }));

        Assert.Single(product.Variants);
    }

    [Fact]
    public void AddVariant_DeletedProduct_ThrowsInvalidOperationException()
    {
        var product = CreateProduct();
        product.Delete();

        Assert.Throws<InvalidOperationException>(
            () => product.AddVariant("CAM-M", new List<VariantAttribute> { new("Talla", "M") }));
    }

    [Fact]
    public void AddVariant_NoAttributes_ThrowsArgumentException()
    {
        var product = CreateProduct();

        Assert.Throws<ArgumentException>(() => product.AddVariant("CAM-M", new List<VariantAttribute>()));
    }

    [Fact]
    public void RemoveVariant_ExistingVariant_RemovesItFromProduct()
    {
        var product = CreateProduct();
        var variant = product.AddVariant("CAM-M", new List<VariantAttribute> { new("Talla", "M") });

        product.RemoveVariant(variant.Id);

        Assert.Empty(product.Variants);
    }

    [Fact]
    public void RemoveVariant_UnknownVariant_ThrowsInvalidOperationException()
    {
        var product = CreateProduct();

        Assert.Throws<InvalidOperationException>(() => product.RemoveVariant(Guid.NewGuid()));
    }

    [Fact]
    public void RemoveVariant_DeletedProduct_ThrowsInvalidOperationException()
    {
        var product = CreateProduct();
        var variant = product.AddVariant("CAM-M", new List<VariantAttribute> { new("Talla", "M") });
        product.Delete();

        Assert.Throws<InvalidOperationException>(() => product.RemoveVariant(variant.Id));
    }

    [Fact]
    public void Variants_ExposedAsReadOnly_MutableCastThrowsNotSupportedException()
    {
        var product = CreateProduct();
        var variants = (IList<ProductVariant>)product.Variants;

        Assert.Throws<NotSupportedException>(
            () => variants.Add(product.AddVariant("CAM-M", new List<VariantAttribute> { new("Talla", "M") })));
    }

    // La variante es obligatoria unicamente para productos fisicos.

    [Fact]
    public void Constructor_PhysicalWithoutVariants_ThrowsArgumentException()
    {
        var exception = Assert.Throws<ArgumentException>(
            () => new Product("Camiseta", "Algodón", new Money(1m, "COP"), VendorId, ProductType.Physical));

        Assert.Equal("variants", exception.ParamName);
    }

    [Fact]
    public void Constructor_PhysicalWithEmptyVariantList_ThrowsArgumentException()
    {
        Assert.Throws<ArgumentException>(
            () => new Product(
                "Camiseta",
                "Algodón",
                new Money(1m, "COP"),
                VendorId,
                ProductType.Physical,
                new List<(string Sku, IEnumerable<VariantAttribute> Attributes)>()));
    }

    [Fact]
    public void Constructor_DigitalWithoutVariants_CreatesProductWithoutVariants()
    {
        var product = new Product("Ebook", "PDF", new Money(1m, "COP"), VendorId, ProductType.Digital);

        Assert.Empty(product.Variants);
        Assert.False(product.HasVariant);
        Assert.True(product.CanBeSold);
    }

    [Fact]
    public void Constructor_PhysicalWithVariants_CreatesProductWithVariant()
    {
        var product = CreatePhysicalProduct();

        Assert.Single(product.Variants);
        Assert.True(product.HasVariant);
        Assert.True(product.CanBeSold);
        Assert.All(product.Variants, variant => Assert.Equal(product.Id, variant.ProductId));
    }

    [Fact]
    public void Constructor_DigitalWithVariants_CreatesProductWithVariant()
    {
        var product = new Product(
            "Ebook",
            "PDF",
            new Money(1m, "COP"),
            VendorId,
            ProductType.Digital,
            new List<(string Sku, IEnumerable<VariantAttribute> Attributes)>
            {
                ("EBK-PRO", new List<VariantAttribute> { new("Edicion", "Pro") })
            });

        Assert.Single(product.Variants);
        Assert.True(product.CanBeSold);
    }

    [Fact]
    public void Constructor_PhysicalWithRepeatedSkuInSeeds_ThrowsInvalidOperationException()
    {
        var seeds = new List<(string Sku, IEnumerable<VariantAttribute> Attributes)>
        {
            ("CAM-M", new List<VariantAttribute> { new("Talla", "M") }),
            ("cam-m", new List<VariantAttribute> { new("Talla", "L") })
        };

        Assert.Throws<InvalidOperationException>(
            () => new Product("Camiseta", "Algodón", new Money(1m, "COP"), VendorId, ProductType.Physical, seeds));
    }

    [Fact]
    public void UpdateType_ProductWithoutVariantsToPhysical_ThrowsInvalidOperationException()
    {
        var product = CreateProduct(ProductType.Digital);

        Assert.Throws<InvalidOperationException>(() => product.UpdateType(ProductType.Physical));
        Assert.Equal(ProductType.Digital, product.Type);
    }

    [Fact]
    public void UpdateType_ProductWithVariantToPhysical_ReplacesType()
    {
        var product = CreateProduct(ProductType.Digital);
        product.AddVariant("CAM-M", new List<VariantAttribute> { new("Talla", "M") });

        product.UpdateType(ProductType.Physical);

        Assert.Equal(ProductType.Physical, product.Type);
        Assert.True(product.CanBeSold);
    }

    [Fact]
    public void RemoveVariant_LastVariantOfPhysicalProduct_ThrowsInvalidOperationException()
    {
        var product = CreatePhysicalProduct();
        var variantId = product.Variants.First().Id;

        Assert.Throws<InvalidOperationException>(() => product.RemoveVariant(variantId));
        Assert.Single(product.Variants);
    }

    [Fact]
    public void RemoveVariant_NonLastVariantOfPhysicalProduct_RemovesOnlyThatVariant()
    {
        var product = CreatePhysicalProduct();
        var firstVariantId = product.Variants.First().Id;
        product.AddVariant("CAM-L", new List<VariantAttribute> { new("Talla", "L") });

        product.RemoveVariant(firstVariantId);

        Assert.Single(product.Variants);
        Assert.Equal("CAM-L", product.Variants.First().Sku);
    }

    [Fact]
    public void RemoveVariant_LastVariantOfDigitalProduct_RemovesIt()
    {
        var product = CreateProduct(ProductType.Digital);
        var variant = product.AddVariant("EBK-PRO", new List<VariantAttribute> { new("Edicion", "Pro") });

        product.RemoveVariant(variant.Id);

        Assert.Empty(product.Variants);
        Assert.True(product.CanBeSold);
    }

    [Fact]
    public void HasVariant_PhysicalProductWithDeletedVariant_ReturnsFalse()
    {
        var product = CreatePhysicalProduct();

        product.Variants.First().Delete();

        Assert.False(product.HasVariant);
    }

    [Fact]
    public void CanBeSold_PhysicalProductWithDeletedOnlyVariant_ReturnsFalse()
    {
        var product = CreatePhysicalProduct();

        product.Variants.First().Delete();

        Assert.False(product.CanBeSold);
    }

    [Fact]
    public void CanBeSold_PhysicalProductWithDeactivatedVariant_ReturnsFalse()
    {
        var product = CreatePhysicalProduct();

        product.Variants.First().Deactivate();

        Assert.True(product.HasVariant);
        Assert.False(product.CanBeSold);
    }

    [Fact]
    public void UpdateType_InvalidEnumValue_ThrowsArgumentOutOfRangeException()
    {
        var product = CreateProduct(ProductType.Digital);

        Assert.Throws<ArgumentOutOfRangeException>(() => product.UpdateType((ProductType)999));
    }

    [Fact]
    public void RemoveVariant_PhysicalProductWithOnlyOtherVariantDeleted_ThrowsInvalidOperationException()
    {
        var product = CreatePhysicalProduct();
        var deletedVariant = product.Variants.First();
        var activeVariant = product.AddVariant("CAM-ACT", new List<VariantAttribute> { new("Talla", "M") });
        deletedVariant.Delete();

        Assert.Throws<InvalidOperationException>(() => product.RemoveVariant(activeVariant.Id));
    }

    /// <summary>
    /// Objetivo: Validar que el constructor rechaza URLs de descarga digital no absolutas o no http(s)
    /// y recorta URLs http(s) válidas.
    /// Entradas: URL inválida ("ftp://cdn.zentric.co/a", "relativa/a.pdf") vs URL https con espacios.
    /// Aserciones: ArgumentException con ParamName="digitalDownloadUrl" en inválidas y URL recortada en válida.
    /// </summary>
    [Fact(DisplayName = "1. Constructor valida URL de descarga digital http(s) absoluta y la recorta")]
    public void Constructor_DigitalDownloadUrl_ValidatesAndTrims()
    {
        var invalidRelative = Assert.Throws<ArgumentException>(() =>
            new Product("Ebook", "PDF", new Money(10m, "COP"), VendorId, ProductType.Digital, digitalDownloadUrl: "curso/ebook.pdf"));
        Assert.Equal("digitalDownloadUrl", invalidRelative.ParamName);

        var invalidFtp = Assert.Throws<ArgumentException>(() =>
            new Product("Ebook", "PDF", new Money(10m, "COP"), VendorId, ProductType.Digital, digitalDownloadUrl: "ftp://cdn.zentric.co/ebook.pdf"));
        Assert.Equal("digitalDownloadUrl", invalidFtp.ParamName);

        var valid = new Product("Ebook", "PDF", new Money(10m, "COP"), VendorId, ProductType.Digital, digitalDownloadUrl: "  https://cdn.zentric.co/ebook.pdf  ");
        Assert.Equal("https://cdn.zentric.co/ebook.pdf", valid.DigitalDownloadUrl);
    }

    /// <summary>
    /// Objetivo: Validar UpdateCategory y UpdateImageUrl (recorte, limpieza con whitespace a null y rechazo si está eliminado).
    /// Entradas: Producto activo actualizado con valores con espacios y luego whitespace; producto eliminado.
    /// Aserciones: Valores recortados, luego null con whitespace, e InvalidOperationException cuando está eliminado.
    /// </summary>
    [Fact(DisplayName = "2. UpdateCategory y UpdateImageUrl recortan, limpian con blanco y rechazan producto eliminado")]
    public void UpdateCategoryAndImageUrl_TrimClearAndGuardDeleted()
    {
        var product = CreateProduct();

        product.UpdateCategory("  Electrónica  ");
        product.UpdateImageUrl("  https://img.zentric.co/1.png  ");
        Assert.Equal("Electrónica", product.Category);
        Assert.Equal("https://img.zentric.co/1.png", product.ImageUrl);

        product.UpdateCategory("   ");
        product.UpdateImageUrl(null);
        Assert.Null(product.Category);
        Assert.Null(product.ImageUrl);

        product.Delete();
        Assert.Throws<InvalidOperationException>(() => product.UpdateCategory("Moda"));
        Assert.Throws<InvalidOperationException>(() => product.UpdateImageUrl("https://img.zentric.co/2.png"));
    }

    /// <summary>
    /// Objetivo: Validar todas las ramas de Update (preservación cuando null, actualización/limpieza cuando no null,
    /// y guardas de producto eliminado, nombre/descripción vacíos y precio null).
    /// Entradas: Llamadas a Update válidas e inválidas sobre producto activo y eliminado.
    /// Aserciones: Preservación de ImageUrl/Category con null, limpieza con whitespace, y excepciones exactas.
    /// </summary>
    [Fact(DisplayName = "3. Update actualiza o preserva campos opcionales y valida invariantes de producto")]
    public void Update_ValidatesInvariantsAndOptionalFields()
    {
        var product = new Product(
            "Camisa",
            "Algodón",
            new Money(50m, "COP"),
            VendorId,
            ProductType.Digital,
            imageUrl: "https://img.zentric.co/a.png",
            category: "Ropa");

        product.Update("  Camisa Pro  ", "  Algodón Premium  ", new Money(60m, "COP"), imageUrl: null, category: null);
        Assert.Equal("Camisa Pro", product.Name);
        Assert.Equal("Algodón Premium", product.Description);
        Assert.Equal(60m, product.Price.Amount);
        Assert.Equal("https://img.zentric.co/a.png", product.ImageUrl);
        Assert.Equal("Ropa", product.Category);

        product.Update("Camisa Pro", "Algodón Premium", new Money(65m, "COP"), imageUrl: "   ", category: "  Hogar  ");
        Assert.Null(product.ImageUrl);
        Assert.Equal("Hogar", product.Category);

        Assert.Throws<ArgumentException>(() => product.Update(" ", "Desc", new Money(10m, "COP")));
        Assert.Throws<ArgumentException>(() => product.Update("Nombre", " ", new Money(10m, "COP")));
        Assert.Throws<ArgumentNullException>(() => product.Update("Nombre", "Desc", null!));

        product.Delete();
        Assert.Throws<InvalidOperationException>(() => product.Update("X", "Y", new Money(10m, "COP")));
    }

    /// <summary>
    /// Objetivo: Validar guardas faltantes de ciclo de vida y precio: UpdatePrice(null),
    /// UpdateType sobre eliminado, y Publish sobre ya publicado o eliminado.
    /// Entradas: Producto digital activo, publicado y eliminado.
    /// Aserciones: ArgumentNullException y InvalidOperationException correspondientes.
    /// </summary>
    [Fact(DisplayName = "4. UpdatePrice(null), UpdateType en eliminado y Publish inválido lanzan excepciones de dominio")]
    public void LifecycleAndPriceGuards_ThrowExpectedExceptions()
    {
        var product = CreateProduct();

        Assert.Throws<ArgumentNullException>(() => product.UpdatePrice(null!));
        Assert.Throws<InvalidOperationException>(() => product.Publish());

        product.Delete();
        Assert.Equal(ProductStatus.Discontinued, product.Status);
        Assert.Throws<InvalidOperationException>(() => product.UpdateType(ProductType.Digital));
        Assert.Throws<InvalidOperationException>(() => product.Publish());
    }

    /// <summary>
    /// Objetivo: Validar SetRatingMetrics (redondeo a 2 decimales y validación de rangos [0..5] y conteo >= 0).
    /// Entradas: Métricas válidas (4.555, 10) e inválidas (-0.1, 5.1, conteo negativo).
    /// Aserciones: AverageRating redondeado AwayFromZero y ArgumentOutOfRangeException en valores inválidos.
    /// </summary>
    [Fact(DisplayName = "5. SetRatingMetrics redondea a 2 decimales y rechaza rangos fuera de [0..5] o conteo negativo")]
    public void SetRatingMetrics_RoundsAndValidatesBounds()
    {
        var product = CreateProduct();

        product.SetRatingMetrics(4.555m, 10);
        Assert.Equal(4.56m, product.AverageRating);
        Assert.Equal(10, product.ReviewsCount);

        Assert.Throws<ArgumentOutOfRangeException>(() => product.SetRatingMetrics(-0.1m, 1));
        Assert.Throws<ArgumentOutOfRangeException>(() => product.SetRatingMetrics(5.1m, 1));
        Assert.Throws<ArgumentOutOfRangeException>(() => product.SetRatingMetrics(4.0m, -1));
    }

    /// <summary>
    /// Objetivo: Validar ApplyReview y RemoveReview en todos sus caminos: primera reseña, segunda reseña,
    /// actualización con oldRating (con y sin ReviewsCount <= 0), eliminación cuando ReviewsCount <= 1 vs > 1, y rangos inválidos.
    /// Entradas: Secuencia de calificaciones 1..5 y parámetros fuera de [1..5].
    /// Aserciones: AverageRating y ReviewsCount exactos en cada paso y ArgumentOutOfRangeException en rangos inválidos.
    /// </summary>
    [Fact(DisplayName = "6. ApplyReview y RemoveReview recalculan promedio, manejan borde ReviewsCount y validan rangos")]
    public void ApplyAndRemoveReview_CoverAllCalculationAndGuardBranches()
    {
        var product = CreateProduct();

        Assert.Throws<ArgumentOutOfRangeException>(() => product.ApplyReview(0));
        Assert.Throws<ArgumentOutOfRangeException>(() => product.ApplyReview(6));
        Assert.Throws<ArgumentOutOfRangeException>(() => product.ApplyReview(4, oldRating: 0));
        Assert.Throws<ArgumentOutOfRangeException>(() => product.ApplyReview(4, oldRating: 6));
        Assert.Throws<ArgumentOutOfRangeException>(() => product.RemoveReview(0));
        Assert.Throws<ArgumentOutOfRangeException>(() => product.RemoveReview(6));

        // Guardia ReviewsCount <= 0 cuando llega oldRating antes de tener conteo positivo
        product.ApplyReview(5, oldRating: 3);
        Assert.Equal(1, product.ReviewsCount);

        product.SetRatingMetrics(0m, 0);
        product.ApplyReview(5);
        product.ApplyReview(4);
        Assert.Equal(2, product.ReviewsCount);
        Assert.Equal(4.5m, product.AverageRating);

        // Actualización de reseña previa (cambia 4 por 2 -> promedio (9 - 4 + 2)/2 = 3.5)
        product.ApplyReview(2, oldRating: 4);
        Assert.Equal(2, product.ReviewsCount);
        Assert.Equal(3.5m, product.AverageRating);

        // Remover una cuando hay 2 (> 1) -> queda 1 con promedio (7 - 2)/1 = 5
        product.RemoveReview(2);
        Assert.Equal(1, product.ReviewsCount);
        Assert.Equal(5m, product.AverageRating);

        // Remover la última (<= 1) -> resetea a 0 y 0m
        product.RemoveReview(5);
        Assert.Equal(0, product.ReviewsCount);
        Assert.Equal(0m, product.AverageRating);
    }
}






