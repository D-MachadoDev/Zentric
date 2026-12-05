using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Zentric.Api.Contracts;
using Zentric.Api.Security;
using Zentric.Infrastructure.Persistence;
using Zentric.Infrastructure.Persistence.Models;

namespace Zentric.Api.Controllers
{
    /// <summary>
    /// Gestión de la lista de productos favoritos multidispositivo del comprador.
    /// Garantiza persistencia en PostgreSQL con unicidad matemática por (UserId, ProductId).
    /// </summary>
    [ApiController]
    [Route("api/buyer/favorites")]
    [Tags("Buyer Favorites")]
    [Produces("application/json")]
    public class BuyerFavoritesController : ApiControllerBase
    {
        private readonly ZentricDbContext _dbContext;
        private readonly ICurrentUserAccessor _currentUser;

        public BuyerFavoritesController(ZentricDbContext dbContext, ICurrentUserAccessor currentUser)
        {
            _dbContext = dbContext ?? throw new ArgumentNullException(nameof(dbContext));
            _currentUser = currentUser ?? throw new ArgumentNullException(nameof(currentUser));
        }

        /// <summary>
        /// Obtiene la lista completa de productos favoritos guardados por el comprador autenticado.
        /// </summary>
        /// <response code="200">Lista de favoritos enriquecida con precio, imagen, disponibilidad y estrellas.</response>
        /// <response code="401">No autenticado o token inválido.</response>
        [HttpGet]
        [Authorize(Policy = AuthorizationPolicies.AnyAuthenticatedUser)]
        [ProducesResponseType(typeof(IReadOnlyList<BuyerFavoriteItemDto>), StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
        public async Task<IActionResult> GetFavorites(CancellationToken cancellationToken)
        {
            if (!TryGetUserId(_currentUser, out var userId, out var error)) return error;

            var favorites = await _dbContext.BuyerFavorites
                .AsNoTracking()
                .Where(f => f.UserId == userId)
                .OrderByDescending(f => f.CreatedAt)
                .Include(f => f.Product)
                .ThenInclude(p => p!.Variants)
                .ToListAsync(cancellationToken);

            var allVariantIds = favorites
                .Where(f => f.Product != null)
                .SelectMany(f => f.Product!.Variants.Select(v => v.Id))
                .Distinct()
                .ToList();

            var allProductIds = favorites
                .Where(f => f.Product != null)
                .Select(f => f.ProductId)
                .Distinct()
                .ToList();

            var ratingByProduct = await _dbContext.Reviews
                .AsNoTracking()
                .Where(r => allProductIds.Contains(r.ProductId))
                .GroupBy(r => r.ProductId)
                .Select(g => new
                {
                    ProductId = g.Key,
                    Count = g.Count(),
                    Average = g.Average(r => (double)r.Rating)
                })
                .ToDictionaryAsync(x => x.ProductId, cancellationToken);

            var stockByVariant = await _dbContext.Inventories
                .AsNoTracking()
                .Where(i => allVariantIds.Contains(i.VariantId) && i.DeletedAt == null)
                .GroupBy(i => i.VariantId)
                .Select(g => new { VariantId = g.Key, Available = g.Sum(x => x.AvailableQuantity) })
                .ToDictionaryAsync(x => x.VariantId, x => x.Available, cancellationToken);

            var items = favorites.Select(f =>
            {
                var product = f.Product;
                var hasRatings = ratingByProduct.TryGetValue(f.ProductId, out var summary) && summary.Count > 0;
                var averageRating = hasRatings
                    ? Math.Round((decimal)summary!.Average, 2, MidpointRounding.AwayFromZero)
                    : 0m;
                var reviewsCount = hasRatings ? summary!.Count : 0;

                var totalStock = 0;
                if (product != null)
                {
                    foreach (var v in product.Variants)
                    {
                        if (stockByVariant.TryGetValue(v.Id, out var qty))
                        {
                            totalStock += qty;
                        }
                    }
                }

                return MapFavoriteDto(
                    f.Id,
                    f.ProductId,
                    product,
                    totalStock,
                    averageRating,
                    reviewsCount,
                    f.CreatedAt);
            }).ToList();

            return Ok(items);
        }

        /// <summary>
        /// Agrega un producto a la lista de favoritos del comprador.
        /// Idempotente: si el producto ya estaba en la lista, devuelve 200 OK sin duplicar registros.
        /// </summary>
        /// <param name="request">Payload con el ProductId.</param>
        /// <param name="cancellationToken">Token de cancelación.</param>
        /// <response code="200">Producto agregado o ya existente en favoritos.</response>
        /// <response code="400">Identificador de producto inválido.</response>
        /// <response code="401">No autenticado o token inválido.</response>
        /// <response code="404">El producto no existe en el catálogo.</response>
        [HttpPost]
        [Authorize(Policy = AuthorizationPolicies.AnyAuthenticatedUser)]
        [ProducesResponseType(typeof(BuyerFavoriteItemDto), StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
        public async Task<IActionResult> AddFavorite([FromBody] AddBuyerFavoriteRequest request, CancellationToken cancellationToken)
        {
            if (!TryGetUserId(_currentUser, out var userId, out var error)) return error;

            if (request.ProductId == Guid.Empty)
            {
                return BadRequest(new ProblemDetails { Detail = "El identificador de producto es requerido." });
            }

            var product = await _dbContext.Products
                .AsNoTracking()
                .Include(p => p.Variants)
                .FirstOrDefaultAsync(p => p.Id == request.ProductId, cancellationToken);

            if (product is null)
            {
                return NotFound(new ProblemDetails { Detail = "Producto no encontrado en el catálogo." });
            }

            var reviewSummary = await _dbContext.Reviews
                .AsNoTracking()
                .Where(r => r.ProductId == request.ProductId)
                .GroupBy(_ => 1)
                .Select(g => new { Count = g.Count(), Average = g.Average(r => (double)r.Rating) })
                .FirstOrDefaultAsync(cancellationToken);

            var liveAvg = reviewSummary is { Count: > 0 }
                ? Math.Round((decimal)reviewSummary.Average, 2, MidpointRounding.AwayFromZero)
                : 0m;
            var liveCount = reviewSummary?.Count ?? 0;

            var existing = await _dbContext.BuyerFavorites
                .AsNoTracking()
                .FirstOrDefaultAsync(f => f.UserId == userId && f.ProductId == request.ProductId, cancellationToken);

            if (existing != null)
            {
                return Ok(MapFavoriteDto(existing.Id, existing.ProductId, product, 0, liveAvg, liveCount, existing.CreatedAt));
            }

            var newFavorite = new BuyerFavoriteDbModel
            {
                Id = Guid.NewGuid(),
                UserId = userId,
                ProductId = request.ProductId,
                CreatedAt = DateTime.UtcNow
            };

            try
            {
                _dbContext.BuyerFavorites.Add(newFavorite);
                await _dbContext.SaveChangesAsync(cancellationToken);

                return Ok(MapFavoriteDto(newFavorite.Id, newFavorite.ProductId, product, 0, liveAvg, liveCount, newFavorite.CreatedAt));
            }
            catch (DbUpdateException ex) when (IsUniqueConstraintViolation(ex))
            {
                // Concurrencia: otra solicitud simultánea insertó la fila (UserId, ProductId).
                _dbContext.ChangeTracker.Clear();

                var persisted = await _dbContext.BuyerFavorites
                    .AsNoTracking()
                    .FirstOrDefaultAsync(f => f.UserId == userId && f.ProductId == request.ProductId, cancellationToken);

                if (persisted is null)
                {
                    throw;
                }

                return Ok(MapFavoriteDto(persisted.Id, persisted.ProductId, product, 0, liveAvg, liveCount, persisted.CreatedAt));
            }
        }

        /// <summary>
        /// Elimina un producto de la lista de favoritos del comprador.
        /// </summary>
        /// <param name="productId">Identificador del producto a remover.</param>
        /// <param name="cancellationToken">Token de cancelación.</param>
        /// <response code="204">Removido exitosamente.</response>
        /// <response code="401">No autenticado o token inválido.</response>
        [HttpDelete("{productId}")]
        [Authorize(Policy = AuthorizationPolicies.AnyAuthenticatedUser)]
        [ProducesResponseType(StatusCodes.Status204NoContent)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
        public async Task<IActionResult> RemoveFavorite(Guid productId, CancellationToken cancellationToken)
        {
            if (!TryGetUserId(_currentUser, out var userId, out var error)) return error;

            var favorite = await _dbContext.BuyerFavorites
                .FirstOrDefaultAsync(f => f.UserId == userId && f.ProductId == productId, cancellationToken);

            if (favorite != null)
            {
                _dbContext.BuyerFavorites.Remove(favorite);
                await _dbContext.SaveChangesAsync(cancellationToken);
            }

            return NoContent();
        }

        private static BuyerFavoriteItemDto MapFavoriteDto(
            Guid id,
            Guid productId,
            ProductDbModel? product,
            int totalStock,
            decimal averageRating,
            int reviewsCount,
            DateTime createdAt)
        {
            return new BuyerFavoriteItemDto(
                id,
                productId,
                product?.Name ?? "Producto",
                product?.Price?.Amount ?? 0m,
                product?.Price?.Currency ?? "COP",
                product?.ImageUrl,
                totalStock,
                averageRating,
                reviewsCount,
                createdAt);
        }

        private static bool IsUniqueConstraintViolation(DbUpdateException exception)
        {
            for (Exception? current = exception; current != null; current = current.InnerException)
            {
                if (current is PostgresException pgEx && pgEx.SqlState == PostgresErrorCodes.UniqueViolation)
                {
                    return true;
                }
            }
            return false;
        }
    }
}
