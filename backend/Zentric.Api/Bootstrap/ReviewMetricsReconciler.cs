using Microsoft.EntityFrameworkCore;
using Zentric.Infrastructure.Persistence;

namespace Zentric.Api.Bootstrap
{
    /// <summary>
    /// Reconcilia de forma idempotente las columnas denormalizadas AverageRating y ReviewsCount
    /// de la tabla Products contra los registros reales de la tabla reviews al arrancar el servicio.
    /// </summary>
    public static class ReviewMetricsReconciler
    {
        public static async Task<int> ReconcileAsync(IServiceProvider services, CancellationToken cancellationToken = default)
        {
            using var scope = services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<ZentricDbContext>();
            var logger = scope.ServiceProvider.GetRequiredService<ILoggerFactory>().CreateLogger("Zentric.ReviewMetricsReconciler");

            var summaries = await db.Reviews
                .AsNoTracking()
                .GroupBy(r => r.ProductId)
                .Select(g => new
                {
                    ProductId = g.Key,
                    Count = g.Count(),
                    Average = g.Average(r => (double)r.Rating)
                })
                .ToDictionaryAsync(x => x.ProductId, cancellationToken);

            var products = await db.Products.ToListAsync(cancellationToken);
            var updatedCount = 0;

            foreach (var product in products)
            {
                var expectedCount = summaries.TryGetValue(product.Id, out var summary) ? summary.Count : 0;
                var expectedAvg = expectedCount > 0
                    ? Math.Round((decimal)summary!.Average, 2, MidpointRounding.AwayFromZero)
                    : 0m;

                if (product.ReviewsCount != expectedCount || product.AverageRating != expectedAvg)
                {
                    product.ReviewsCount = expectedCount;
                    product.AverageRating = expectedAvg;
                    updatedCount++;
                }
            }

            if (updatedCount > 0)
            {
                await db.SaveChangesAsync(cancellationToken);
                if (logger.IsEnabled(LogLevel.Information))
                {
                    logger.LogInformation("ReviewMetricsReconciler sincronizó {UpdatedCount} producto(s) con la tabla real de reseñas.", updatedCount);
                }
            }

            return updatedCount;
        }
    }
}
