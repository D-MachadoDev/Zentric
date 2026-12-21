using System.Text;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Zentric.Infrastructure.Persistence;
using Zentric.Infrastructure.Persistence.Models;

namespace Zentric.Api.Security
{
    // Returns the cached response for duplicate POST/PATCH requests
    // that carry the same Idempotency-Key header.
    public class IdempotencyMiddleware
    {
        private readonly RequestDelegate _next;
        private readonly ILogger<IdempotencyMiddleware> _logger;

        public IdempotencyMiddleware(RequestDelegate next, ILogger<IdempotencyMiddleware> logger)
        {
            _next = next;
            _logger = logger;
        }

        public async Task InvokeAsync(HttpContext context, ZentricDbContext db)
        {
            // Los endpoints que aplican su propia idempotencia (p. ej. pagos con hash por
            // comprador) no pueden leer ni escribir la caché genérica: una respuesta guardada
            // por clave sola se reproduciría antes de validar comprador, pedido y operación.
            if (context.GetEndpoint()?.Metadata.GetMetadata<SkipIdempotencyCacheAttribute>() is not null)
            {
                await _next(context);
                return;
            }

            // Only applies to POST/PATCH with an idempotency key header.
            var key = context.Request.Headers["Idempotency-Key"].FirstOrDefault();
            if (string.IsNullOrWhiteSpace(key) ||
                (!HttpMethods.IsPost(context.Request.Method) &&
                 !HttpMethods.IsPatch(context.Request.Method)))
            {
                await _next(context);
                return;
            }

            if (key.StartsWith("payment:v1:", StringComparison.OrdinalIgnoreCase))
            {
                await WriteProblemDetailsAsync(
                    context,
                    StatusCodes.Status400BadRequest,
                    "Bad Request",
                    "The 'payment:v1:' prefix is reserved for payment idempotency keys.");
                return;
            }

            var now = DateTime.UtcNow;

            // Check if we already processed this key and it has not expired.
            var existing = await db.IdempotencyKeys
                .FirstOrDefaultAsync(k => k.Key == key, context.RequestAborted);

            if (existing != null)
            {
                if (existing.RequestMethod == "PAYMENT-V1")
                {
                    await WriteProblemDetailsAsync(
                        context,
                        StatusCodes.Status409Conflict,
                        "Conflict",
                        "This idempotency key is already bound to a payment operation.");
                    return;
                }
                if (existing.ExpiresAt > now)
                {
                    await WriteCachedResponseAsync(context, existing);
                    return;
                }

                // Expired entry: purge before re-executing so a fresh 2xx insert won't collide on Key.
                db.IdempotencyKeys.Remove(existing);
                try
                {
                    await db.SaveChangesAsync(context.RequestAborted);
                }
                catch (DbUpdateConcurrencyException)
                {
                    db.ChangeTracker.Clear();
                }
            }

            // Capture the response body so we can persist and handle concurrent races before writing to the wire.
            var originalBody = context.Response.Body;
            using var buffer = new MemoryStream();
            context.Response.Body = buffer;

            try
            {
                await _next(context);
            }
            finally
            {
                context.Response.Body = originalBody;
            }

            var responseBytes = buffer.ToArray();
            var responseBody = Encoding.UTF8.GetString(responseBytes);

            if (context.Response.StatusCode >= 200 && context.Response.StatusCode < 300)
            {
                var utcNow = DateTime.UtcNow;
                db.IdempotencyKeys.Add(new IdempotencyKeyDbModel
                {
                    Id = Guid.NewGuid(),
                    Key = key,
                    RequestPath = context.Request.Path,
                    RequestMethod = context.Request.Method,
                    ResponseStatusCode = context.Response.StatusCode,
                    ResponseBody = responseBody,
                    CreatedAt = utcNow,
                    ExpiresAt = utcNow.AddHours(24)
                });

                try
                {
                    await db.SaveChangesAsync(context.RequestAborted);
                }
                catch (DbUpdateException ex) when (IsUniqueConstraintViolation(ex))
                {
                    db.ChangeTracker.Clear();

                    var winner = await db.IdempotencyKeys
                        .AsNoTracking()
                        .FirstOrDefaultAsync(k => k.Key == key && k.ExpiresAt > DateTime.UtcNow, context.RequestAborted);

                    if (winner != null)
                    {
                        if (_logger.IsEnabled(LogLevel.Information))
                        {
                            _logger.LogInformation(
                                "Concurrent duplicate Idempotency-Key {Key} detected; replaying winning response.",
                                key);
                        }

                        await WriteCachedResponseAsync(context, winner);
                        return;
                    }
                }
            }

            await originalBody.WriteAsync(responseBytes, context.RequestAborted);
        }

        private static async Task WriteProblemDetailsAsync(
            HttpContext context,
            int statusCode,
            string title,
            string detail)
        {
            context.Response.StatusCode = statusCode;
            context.Response.ContentType = "application/problem+json";
            await context.Response.WriteAsJsonAsync(
                new ProblemDetails
                {
                    Status = statusCode,
                    Title = title,
                    Detail = detail,
                },
                options: null,
                contentType: "application/problem+json",
                cancellationToken: context.RequestAborted);
        }

        private static async Task WriteCachedResponseAsync(HttpContext context, IdempotencyKeyDbModel cached)
        {
            context.Response.ContentLength = null;
            context.Response.StatusCode = cached.ResponseStatusCode;
            context.Response.ContentType = "application/json";
            if (cached.ResponseBody != null)
            {
                await context.Response.WriteAsync(cached.ResponseBody, context.RequestAborted);
            }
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