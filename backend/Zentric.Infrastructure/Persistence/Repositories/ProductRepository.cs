using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Zentric.Application.Catalog.Search;
using Zentric.Domain.Products;
using Zentric.Domain.Products.Enums;
using Zentric.Domain.Products.Ports;
using Zentric.Infrastructure.Persistence.Mappers;
using Zentric.Infrastructure.Persistence.Models;


namespace Zentric.Infrastructure.Persistence.Repositories
{
    public class ProductRepository : Zentric.Domain.Products.Ports.IProductRepository
    {
        private readonly ZentricDbContext _dbContext;

        public ProductRepository(ZentricDbContext dbContext)
        {
            _dbContext = dbContext;
        }

        public async Task<Product?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default)
        {
            // AsNoTracking por el mismo motivo que los listados de este repositorio
            // y que CustomerOrderRepository: el Update posterior adjunta un DbModel
            // nuevo y chocaria con la fila rastreada .
            var dbModel = await _dbContext.Products
                .AsNoTracking()
                .Include(p => p.Variants)
                .ThenInclude(v => v.Attributes)
                .FirstOrDefaultAsync(o => o.Id == id, cancellationToken);
            return await MapSingleWithLiveRatingAsync(dbModel, cancellationToken);
        }

        public async Task<Product?> GetByVariantIdAsync(Guid variantId, CancellationToken cancellationToken = default)
        {
            var dbModel = await _dbContext.Products
                .AsNoTracking()
                .Include(p => p.Variants)
                .ThenInclude(v => v.Attributes)
                .FirstOrDefaultAsync(p => p.Variants.Any(v => v.Id == variantId), cancellationToken);
            return await MapSingleWithLiveRatingAsync(dbModel, cancellationToken);
        }

        public Task<IReadOnlyList<Product>> GetAllAsync(
            Guid? vendorId = null, ProductStatus? status = null, CancellationToken cancellationToken = default)
            => GetAllAsync(vendorId, status, null, cancellationToken);

        public async Task<IReadOnlyList<Product>> GetAllAsync(
            Guid? vendorId, ProductStatus? status, string? category, CancellationToken cancellationToken = default)
        {
            var query = BuildFilteredProductQuery(vendorId, status, category);

            var list = await query.ToListAsync(cancellationToken);
            return await MapWithLiveRatingsAsync(list, cancellationToken);
        }

        public Task<(IReadOnlyList<Product> Items, int TotalItems)> GetPagedAsync(
            Guid? vendorId, ProductStatus? status, int skip, int take, CancellationToken cancellationToken = default)
            => GetPagedAsync(vendorId, status, skip, take, null, null, ProductSort.Relevance, null, cancellationToken);

        public Task<(IReadOnlyList<Product> Items, int TotalItems)> GetPagedAsync(
            Guid? vendorId, ProductStatus? status, int skip, int take, string? category, CancellationToken cancellationToken = default)
            => GetPagedAsync(vendorId, status, skip, take, category, null, ProductSort.Relevance, null, cancellationToken);

        public async Task<(IReadOnlyList<Product> Items, int TotalItems)> GetPagedAsync(
            Guid? vendorId, ProductStatus? status, int skip, int take, string? category,
            string? search, ProductSort sort, ProductType? type, CancellationToken cancellationToken = default)
        {
            var query = BuildFilteredProductQuery(vendorId, status, category);

            // S3: busqueda libre sobre nombre o descripcion, insensible a mayusculas y acentos.
            // PostgreSQL no pliega acentos, asi que cada token se compara contra la columna
            // plegada en SQL (lower + replace). La consulta llega plegada desde Application;
            // se vuelve a plegar aqui porque el overload es publico y un llamante directo puede
            // pasar texto crudo (Fold es idempotente). Cada token es un AND estricto: todos
            // deben aparecer en Name o en Description.
            if (!string.IsNullOrWhiteSpace(search))
            {
                var tokens = (SearchTextNormalizer.NormalizeQuery(search) ?? string.Empty)
                    .Split(' ', StringSplitOptions.RemoveEmptyEntries);

                foreach (var token in tokens)
                {
                    // La cadena de Replace va inline porque EF Core solo traduce string.Replace
                    // a replace(); un helper de C# normal rompe la traduccion a SQL. ToLower()
                    // va antes de los Replace porque lower('Á') da á, no a.
                    var value = token;
#pragma warning disable CA1862
                    query = query.Where(p =>
                        p.Name.ToLower()
                            .Replace("a\u0301", "a").Replace("e\u0301", "e").Replace("i\u0301", "i")
                            .Replace("o\u0301", "o").Replace("u\u0301", "u").Replace("u\u0308", "u").Replace("n\u0303", "n")
                            .Replace("á", "a").Replace("é", "e").Replace("í", "i")
                            .Replace("ó", "o").Replace("ú", "u").Replace("ü", "u").Replace("ñ", "n")
                            .Contains(value)
                        || p.Description.ToLower()
                            .Replace("a\u0301", "a").Replace("e\u0301", "e").Replace("i\u0301", "i")
                            .Replace("o\u0301", "o").Replace("u\u0301", "u").Replace("u\u0308", "u").Replace("n\u0303", "n")
                            .Replace("á", "a").Replace("é", "e").Replace("í", "i")
                            .Replace("ó", "o").Replace("ú", "u").Replace("ü", "u").Replace("ñ", "n")
                            .Contains(value));
#pragma warning restore CA1862
                }
            }

            // S3: el tipo acota el catalogo (Fisico con stock/logistica vs Digital).
            if (type.HasValue)
            {
                query = query.Where(p => p.Type == type.Value);
            }

            // El total se cuenta antes de aplicar Skip/Take: es lo que permite
            // al cliente saber cuantas paginas existen.
            var total = await query.CountAsync(cancellationToken);

            // S3: relevance conserva el orden historico (CreatedAt asc); los ordenes por
            // precio usan CreatedAt como desempate para que la paginacion sea estable
            // cuando dos productos comparten precio.
            query = sort switch
            {
                ProductSort.PriceAsc => query.OrderBy(p => p.Price.Amount).ThenBy(p => p.CreatedAt),
                ProductSort.PriceDesc => query.OrderByDescending(p => p.Price.Amount).ThenBy(p => p.CreatedAt),
                _ => query.OrderBy(p => p.CreatedAt),
            };

            var page = await query
                .Skip(skip)
                .Take(take)
                .ToListAsync(cancellationToken);

            var items = await MapWithLiveRatingsAsync(page, cancellationToken);
            return (items, total);
        }

        /// <summary>
        /// Obtiene las categorías distintas con conteo de productos publicados.
        /// Solo incluye categorías que tienen al menos un producto publicado.
        /// </summary>
        public async Task<IReadOnlyList<Zentric.Domain.Products.Ports.CategoryDto>> GetCategoriesWithCountAsync(CancellationToken cancellationToken = default)
        {
            // La agrupacion y el conteo se resuelven en PostgreSQL: la clave del
            // grupo es la categoria normalizada (Trim + ToLower), que PostgreSQL
            // traduce a `btrim(lower(...))`.
            //
            // La capitalizacion de la primera letra NO puede vivir en la
            // proyeccion: `char.ToUpper(...) + Substring(1)` es manipulacion de
            // cadenas de .NET que EF Core no sabe traducir a SQL y la consulta
            // entera reventaba con InvalidOperationException ("could not be
            // translated") en cada peticion a /api/catalog/categories. Por eso
            // el agrupado baja a la base y la presentacion se resuelve en
            // memoria, que es donde vive esa regla de formato.
            var groups = await _dbContext.Products
                .Where(p => p.Status == ProductStatus.Published && p.Category != null && p.Category != "")
                .GroupBy(p => p.Category!.Trim().ToLower())
                .Select(g => new CategoryGroup(g.Key, g.Count()))
                .ToListAsync(cancellationToken);

            return groups
                .Select(g => new Zentric.Domain.Products.Ports.CategoryDto(
                    g.Id,
                    Capitalize(g.Id),
                    g.ProductCount))
                .OrderByDescending(c => c.ProductCount)
                .ThenBy(c => c.Name)
                .ToList();
        }

        /// <summary>
        /// Grupo categoria/conteo en memoria. Es un tipo concreto y no una
        /// proyeccion anonima para que el nombre de la propiedad llegue
        /// intacto al cliente de PostgreSQL.
        /// </summary>
        private sealed record CategoryGroup(string Id, int ProductCount);

        /// <summary>
        /// Primera letra en mayuscula, resto intacto. Regla de presentacion
        /// (del endpoint de categorias).
        /// </summary>
        private static string Capitalize(string value)
        {
            if (string.IsNullOrEmpty(value)) return value;
            return char.ToUpperInvariant(value[0]) + value.Substring(1);
        }

        /// <summary>
        /// Obtiene una muestra aleatoria de productos publicados para el hero/mosaico.
        /// Usa ORDER BY RANDOM() para aleatoriedad en PostgreSQL.
        /// </summary>
        public async Task<IReadOnlyList<Product>> GetHeroProductsAsync(int count, CancellationToken cancellationToken = default)
        {
            if (count <= 0) return Array.Empty<Product>();

            // PostgreSQL usa RANDOM() para ordenamiento aleatorio
            var products = await _dbContext.Products
                .Where(p => p.Status == ProductStatus.Published)
                .Include(p => p.Variants)
                .ThenInclude(v => v.Attributes)
                .OrderBy(p => EF.Functions.Random())
                .Take(count)
                .AsNoTracking()
                .ToListAsync(cancellationToken);

            return await MapWithLiveRatingsAsync(products, cancellationToken);
        }

        private IQueryable<ProductDbModel> BuildFilteredProductQuery(
            Guid? vendorId,
            ProductStatus? status,
            string? category)
        {
            var query = _dbContext.Products
                .Include(p => p.Variants)
                .ThenInclude(v => v.Attributes)
                .AsNoTracking();

            if (vendorId.HasValue)
            {
                query = query.Where(p => p.VendorId == vendorId.Value);
            }

            // El estado se filtra aquí, en SQL, para evitar traer la tabla entera
            // y reflejar solo lo visible en conteo y paginación.
            if (status.HasValue)
            {
                query = query.Where(p => p.Status == status.Value);
            }

            if (!string.IsNullOrWhiteSpace(category) && !string.Equals(category, "all", StringComparison.OrdinalIgnoreCase))
            {
                var catLower = category.Trim().ToLower();
                // EF Core IQueryable: StringComparison no se traduce a SQL; ToLower() garantiza lower() en Postgres/SQLite.
#pragma warning disable CA1862
                query = query.Where(p => p.Category != null && p.Category.ToLower() == catLower);
#pragma warning restore CA1862
            }

            return query;
        }

        private async Task<Product?> MapSingleWithLiveRatingAsync(ProductDbModel? dbModel, CancellationToken cancellationToken)
        {
            if (dbModel == null) return null;
            var mapped = await MapWithLiveRatingsAsync(new[] { dbModel }, cancellationToken);
            return mapped[0];
        }

        /// <summary>
        /// Proyecta los productos sincronizando AverageRating y ReviewsCount desde la tabla real de reseñas,
        /// evitando exponer conteos fantasma si la caché denormalizada en Products quedó desfasada.
        /// </summary>
        private async Task<IReadOnlyList<Product>> MapWithLiveRatingsAsync(
            IReadOnlyList<ProductDbModel> dbModels,
            CancellationToken cancellationToken)
        {
            if (dbModels.Count == 0) return Array.Empty<Product>();

            var productIds = dbModels.Select(p => p.Id).Distinct().ToList();
            var ratingSummaries = await _dbContext.Reviews
                .AsNoTracking()
                .Where(r => productIds.Contains(r.ProductId))
                .GroupBy(r => r.ProductId)
                .Select(g => new
                {
                    ProductId = g.Key,
                    Count = g.Count(),
                    Average = g.Average(r => (double)r.Rating)
                })
                .ToDictionaryAsync(x => x.ProductId, cancellationToken);

            var result = new List<Product>(dbModels.Count);
            foreach (var dbModel in dbModels)
            {
                var product = ProductMapper.ToDomain(dbModel);
                if (ratingSummaries.TryGetValue(dbModel.Id, out var summary) && summary.Count > 0)
                {
                    var roundedAvg = Math.Round((decimal)summary.Average, 2, MidpointRounding.AwayFromZero);
                    product.SetRatingMetrics(roundedAvg, summary.Count);
                }
                else
                {
                    product.SetRatingMetrics(0m, 0);
                }
                result.Add(product);
            }

            return result;
        }

        public Task AddAsync(Product product, CancellationToken cancellationToken = default)
        {
            var dbModel = ProductMapper.ToDbModel(product);
            _dbContext.Products.Add(dbModel);
            return Task.CompletedTask;
        }

        public Task UpdateAsync(Product product, CancellationToken cancellationToken = default)
        {
            var dbModel = ProductMapper.ToDbModel(product);
            TrackedState.ReplaceAsModified(_dbContext, _dbContext.Products, dbModel, p => p.Id);
            return Task.CompletedTask;
        }
    }
}