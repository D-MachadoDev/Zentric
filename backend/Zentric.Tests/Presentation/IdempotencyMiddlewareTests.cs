using System;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;
using Zentric.Api.Security;
using Zentric.Infrastructure.Persistence;
using Zentric.Infrastructure.Persistence.Models;

namespace Zentric.Tests.Presentation
{
    /// <summary>
    /// Pruebas unitarias de ramas para IdempotencyMiddleware: métodos HTTP, cabecera ausente, cache hit/expiración y no caché en 4xx/5xx.
    /// </summary>
    public sealed class IdempotencyMiddlewareTests
    {
        private static ZentricDbContext CreateDbContext()
        {
            var options = new DbContextOptionsBuilder<ZentricDbContext>()
                .UseInMemoryDatabase($"IdempotencyMiddleware_{Guid.NewGuid()}")
                .Options;
            return new ZentricDbContext(options);
        }

        private static DefaultHttpContext CreateContext(string method, string path, string? idempotencyKey = null)
        {
            var ctx = new DefaultHttpContext();
            ctx.Request.Method = method;
            ctx.Request.Path = path;
            ctx.Response.Body = new MemoryStream();
            if (idempotencyKey != null)
            {
                ctx.Request.Headers["Idempotency-Key"] = idempotencyKey;
            }
            return ctx;
        }

        private static string ReadResponseBody(HttpContext ctx)
        {
            ctx.Response.Body.Position = 0;
            using var reader = new StreamReader(ctx.Response.Body, Encoding.UTF8, leaveOpen: true);
            return reader.ReadToEnd();
        }

        /// <summary>
        /// Objetivo: Verificar que peticiones GET, PUT y DELETE o sin Idempotency-Key omitan el caché y ejecuten el siguiente delegado.
        /// Entradas: GET con cabecera Idempotency-Key y POST sin cabecera.
        /// Aserciones: El delegado next se ejecuta en ambos casos y no se persisten llaves en base de datos.
        /// </summary>
        [Theory(DisplayName = "1. IdempotencyMiddleware: Métodos distintos a POST/PATCH o sin cabecera omiten caché")]
        [InlineData("GET", "key-get")]
        [InlineData("DELETE", "key-delete")]
        [InlineData("PUT", "key-put")]
        [InlineData("POST", null)]
        [InlineData("PATCH", "   ")]
        public async Task InvokeAsync_NonApplicableRequest_BypassesMiddleware(string method, string? key)
        {
            await using var db = CreateDbContext();
            var nextCalled = 0;
            var middleware = new IdempotencyMiddleware(async ctx =>
            {
                nextCalled++;
                ctx.Response.StatusCode = StatusCodes.Status200OK;
                await ctx.Response.WriteAsync("{\"ok\":true}");
            }, NullLogger<IdempotencyMiddleware>.Instance);

            var ctx = CreateContext(method, "/api/orders", key);
            await middleware.InvokeAsync(ctx, db);

            Assert.Equal(1, nextCalled);
            Assert.Equal(0, await db.IdempotencyKeys.CountAsync());
        }

        /// <summary>
        /// Objetivo: Verificar que un POST con Idempotency-Key nuevo persista respuesta 2xx con expiración de 24h y la reproduzca en la segunda llamada.
        /// Entradas: Dos POST consecutivos con la misma cabecera Idempotency-Key.
        /// Aserciones: Next se ejecuta una sola vez; la segunda llamada reproduce status, Content-Type application/json y cuerpo exacto.
        /// </summary>
        [Fact(DisplayName = "2. IdempotencyMiddleware: POST 201 persiste clave con 24h de vigencia y reproduce caché en reintento")]
        public async Task InvokeAsync_PostSuccess_PersistsAndReplaysCachedResponse()
        {
            await using var db = CreateDbContext();
            var nextCalled = 0;
            var middleware = new IdempotencyMiddleware(async ctx =>
            {
                nextCalled++;
                ctx.Response.StatusCode = StatusCodes.Status201Created;
                await ctx.Response.WriteAsync("{\"orderId\":\"abc-123\"}");
            }, NullLogger<IdempotencyMiddleware>.Instance);

            var key = "idem-post-001";
            var firstCtx = CreateContext("POST", "/api/orders/cart", key);
            await middleware.InvokeAsync(firstCtx, db);

            Assert.Equal(1, nextCalled);
            Assert.Equal(StatusCodes.Status201Created, firstCtx.Response.StatusCode);
            Assert.Equal("{\"orderId\":\"abc-123\"}", ReadResponseBody(firstCtx));

            var saved = await db.IdempotencyKeys.SingleAsync();
            Assert.Equal(key, saved.Key);
            Assert.Equal("/api/orders/cart", saved.RequestPath);
            Assert.Equal("POST", saved.RequestMethod);
            Assert.True(saved.ExpiresAt > saved.CreatedAt.AddHours(23));

            var replayCtx = CreateContext("POST", "/api/orders/cart", key);
            await middleware.InvokeAsync(replayCtx, db);

            Assert.Equal(1, nextCalled);
            Assert.Equal(StatusCodes.Status201Created, replayCtx.Response.StatusCode);
            Assert.Equal("application/json", replayCtx.Response.ContentType);
            Assert.Equal("{\"orderId\":\"abc-123\"}", ReadResponseBody(replayCtx));
        }

        /// <summary>
        /// Objetivo: Verificar que respuestas 4xx/5xx no queden almacenadas en IdempotencyKeys.
        /// Entradas: POST que responde 400 Bad Request y PATCH que responde 500 Internal Server Error.
        /// Aserciones: El cuerpo de error llega al cliente y la tabla IdempotencyKeys permanece vacía.
        /// </summary>
        [Theory(DisplayName = "3. IdempotencyMiddleware: Respuestas 4xx y 5xx no se cachean y permiten reintento real")]
        [InlineData("POST", StatusCodes.Status400BadRequest)]
        [InlineData("PATCH", StatusCodes.Status500InternalServerError)]
        public async Task InvokeAsync_ErrorStatusCode_DoesNotPersistKey(string method, int statusCode)
        {
            await using var db = CreateDbContext();
            var nextCalled = 0;
            var middleware = new IdempotencyMiddleware(async ctx =>
            {
                nextCalled++;
                ctx.Response.StatusCode = statusCode;
                await ctx.Response.WriteAsync("{\"error\":\"fail\"}");
            }, NullLogger<IdempotencyMiddleware>.Instance);

            var ctx = CreateContext(method, "/api/orders/1/pay", "idem-err-1");
            await middleware.InvokeAsync(ctx, db);

            Assert.Equal(1, nextCalled);
            Assert.Equal(statusCode, ctx.Response.StatusCode);
            Assert.Equal("{\"error\":\"fail\"}", ReadResponseBody(ctx));
            Assert.Equal(0, await db.IdempotencyKeys.CountAsync());
        }

        /// <summary>
        /// Objetivo: Verificar que una clave de idempotencia expirada sea purgada y re-ejecutada para guardar la nueva respuesta.
        /// Entradas: Registro previo en IdempotencyKeys con ExpiresAt en el pasado.
        /// Aserciones: Next se ejecuta, devuelve la nueva respuesta y actualiza el registro en base de datos.
        /// </summary>
        [Fact(DisplayName = "4. IdempotencyMiddleware: Clave expirada se purga y ejecuta nuevamente el handler")]
        public async Task InvokeAsync_ExpiredKey_PurgesOldAndExecutesNext()
        {
            await using var db = CreateDbContext();
            var key = "idem-expired-1";
            db.IdempotencyKeys.Add(new IdempotencyKeyDbModel
            {
                Id = Guid.NewGuid(),
                Key = key,
                RequestPath = "/api/orders",
                RequestMethod = "PATCH",
                ResponseStatusCode = StatusCodes.Status200OK,
                ResponseBody = "{\"version\":1}",
                CreatedAt = DateTime.UtcNow.AddHours(-30),
                ExpiresAt = DateTime.UtcNow.AddHours(-6)
            });
            await db.SaveChangesAsync();

            var nextCalled = 0;
            var middleware = new IdempotencyMiddleware(async ctx =>
            {
                nextCalled++;
                ctx.Response.StatusCode = StatusCodes.Status200OK;
                await ctx.Response.WriteAsync("{\"version\":2}");
            }, NullLogger<IdempotencyMiddleware>.Instance);

            var ctx = CreateContext("PATCH", "/api/orders", key);
            await middleware.InvokeAsync(ctx, db);

            Assert.Equal(1, nextCalled);
            Assert.Equal("{\"version\":2}", ReadResponseBody(ctx));
            var stored = await db.IdempotencyKeys.SingleAsync();
            Assert.Equal("{\"version\":2}", stored.ResponseBody);
            Assert.True(stored.ExpiresAt > DateTime.UtcNow);
        }

        /// <summary>
        /// Objetivo: Verificar que un endpoint marcado con SkipIdempotencyCacheAttribute omita la caché genérica
        /// aunque exista una respuesta previa para la misma clave y el método sea POST.
        /// Entradas: Fila previa en IdempotencyKeys y endpoint con el atributo.
        /// Aserciones: El delegado next se ejecuta, devuelve su respuesta y la fila previa no se reproduce.
        /// </summary>
        [Fact(DisplayName = "5. IdempotencyMiddleware: endpoint con SkipIdempotencyCacheAttribute omite caché y replay")]
        public async Task InvokeAsync_EndpointSkipsIdempotencyCache_BypassesStoredResponse()
        {
            await using var db = CreateDbContext();
            var key = "idem-skip-cache-1";
            db.IdempotencyKeys.Add(new IdempotencyKeyDbModel
            {
                Id = Guid.NewGuid(),
                Key = key,
                RequestPath = "/api/orders/cart",
                RequestMethod = "POST",
                ResponseStatusCode = StatusCodes.Status200OK,
                ResponseBody = "\"cached-response\"",
                CreatedAt = DateTime.UtcNow,
                ExpiresAt = DateTime.UtcNow.AddHours(24)
            });
            await db.SaveChangesAsync();

            var nextCalled = 0;
            var middleware = new IdempotencyMiddleware(async ctx =>
            {
                nextCalled++;
                ctx.Response.StatusCode = StatusCodes.Status200OK;
                await ctx.Response.WriteAsync("\"fresh-response\"");
            }, NullLogger<IdempotencyMiddleware>.Instance);

            var ctx = CreateContext("POST", "/api/orders/123/pay", key);
            ctx.SetEndpoint(new Endpoint(
                requestDelegate: null,
                new EndpointMetadataCollection(new SkipIdempotencyCacheAttribute()),
                displayName: "Pay"));
            await middleware.InvokeAsync(ctx, db);

            Assert.Equal(1, nextCalled);
            Assert.Equal(StatusCodes.Status200OK, ctx.Response.StatusCode);
            Assert.Equal("\"fresh-response\"", ReadResponseBody(ctx));
            var stored = await db.IdempotencyKeys.SingleAsync();
            Assert.Equal("\"cached-response\"", stored.ResponseBody);
        }
    }
}
