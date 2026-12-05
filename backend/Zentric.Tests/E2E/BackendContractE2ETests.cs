using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace Zentric.Tests.E2E
{
    /// <summary>
    /// Pruebas E2E del contrato HTTP/OpenAPI/ProblemDetails del backend real:
    /// verifica documentos OpenAPI/Swagger en Development, respuestas RFC 7807 (application/problem+json)
    /// para validación y negocio, y rechazo estricto de enumeraciones numéricas o inválidas.
    /// </summary>
    [Collection(ApiCollection.Name)]
    public sealed class BackendContractE2ETests
    {
        private readonly ZentricApiFactory _factory;

        public BackendContractE2ETests(ZentricApiFactory factory) => _factory = factory;

        /// <summary>
        /// Objetivo: Verificar que /swagger/v1/swagger.json y /openapi/v1.json responden HTTP 200 con JSON OpenAPI válido
        /// en el entorno Development y exponen rutas canónicas y esquemas del dominio.
        /// Entradas: Peticiones GET a /swagger/v1/swagger.json (anónimo) y /openapi/v1.json (Admin autenticado).
        /// Aserciones: Ambos devuelven 200 application/json, propiedad openapi 3.x, rutas esperadas y components.schemas no vacío.
        /// </summary>
        [Fact(DisplayName = "1. /swagger/v1/swagger.json y /openapi/v1.json devuelven OpenAPI 3.x válido con rutas y esquemas")]
        public async Task OpenApiAndSwaggerEndpoints_ReturnValidJsonWithExpectedRoutesAndSchemas()
        {
            await _factory.Actors.EnsureSeededAsync();

            using var anonClient = _factory.CreateClient();
            using var swaggerResponse = await anonClient.GetAsync("/swagger/v1/swagger.json");
            Assert.Equal(HttpStatusCode.OK, swaggerResponse.StatusCode);
            Assert.Equal("application/json", swaggerResponse.Content.Headers.ContentType?.MediaType);

            using (var swaggerDoc = JsonDocument.Parse(await swaggerResponse.Content.ReadAsStringAsync()))
            {
                var root = swaggerDoc.RootElement;
                var openApiVersion = root.GetProperty("openapi").GetString();
                Assert.False(string.IsNullOrWhiteSpace(openApiVersion));
                Assert.StartsWith("3.", openApiVersion, StringComparison.Ordinal);

                Assert.Equal("Zentric Marketplace Backend API", root.GetProperty("info").GetProperty("title").GetString());

                var paths = root.GetProperty("paths").EnumerateObject()
                    .Select(p => p.Name)
                    .ToHashSet(StringComparer.OrdinalIgnoreCase);

                Assert.Contains("/api/Orders", paths);
                Assert.Contains("/api/Catalog/products", paths);
                Assert.Contains("/api/Returns", paths);
                Assert.Contains("/api/seller/payouts/summary", paths);
                Assert.Contains("/api/buyer/favorites", paths);

                var schemas = root.GetProperty("components").GetProperty("schemas").EnumerateObject().ToList();
                Assert.NotEmpty(schemas);
            }

            using var adminClient = _factory.Actors.ClientFor("Admin");
            using var openApiResponse = await adminClient.GetAsync("/openapi/v1.json");
            Assert.Equal(HttpStatusCode.OK, openApiResponse.StatusCode);
            Assert.Equal("application/json", openApiResponse.Content.Headers.ContentType?.MediaType);

            using var openApiDoc = JsonDocument.Parse(await openApiResponse.Content.ReadAsStringAsync());
            var oaRoot = openApiDoc.RootElement;
            var oaVersion = oaRoot.GetProperty("openapi").GetString();
            Assert.False(string.IsNullOrWhiteSpace(oaVersion));
            Assert.StartsWith("3.", oaVersion, StringComparison.Ordinal);

            var oaPaths = oaRoot.GetProperty("paths").EnumerateObject()
                .Select(p => p.Name)
                .ToHashSet(StringComparer.OrdinalIgnoreCase);
            Assert.Contains("/api/Orders", oaPaths);
            Assert.Contains("/api/Catalog/products", oaPaths);

            var oaSchemas = oaRoot.GetProperty("components").GetProperty("schemas").EnumerateObject().ToList();
            Assert.NotEmpty(oaSchemas);
        }

        /// <summary>
        /// Objetivo: Verificar que errores de enlace/validación de modelo y errores de negocio/404 devuelven
        /// Content-Type application/problem+json con la estructura exacta de RFC 7807 (status + errors camelCase o detail).
        /// Entradas: Payload incompleto a POST /api/users, monto 0 a POST /api/seller/payouts/request y GUID inexistente en GET /api/Orders/{id}.
        /// Aserciones: Todos devuelven application/problem+json, status coincidente y errors camelCase o detail no vacío.
        /// </summary>
        [Fact(DisplayName = "2. Errores de validación (errors camelCase) y negocio/404 (detail) responden application/problem+json RFC 7807")]
        public async Task ErrorContracts_ValidationAndBusinessErrors_ReturnApplicationProblemJsonWithExpectedShape()
        {
            await _factory.Actors.EnsureSeededAsync();

            // 1. Model-binding / ValidationProblemDetails -> status 400 + errors camelCase
            using var adminClient = _factory.Actors.ClientFor("Admin");
            using var validationResp = await adminClient.PostAsJsonAsync("/api/users", new { });
            Assert.Equal(HttpStatusCode.BadRequest, validationResp.StatusCode);
            Assert.Equal("application/problem+json", validationResp.Content.Headers.ContentType?.MediaType);

            using (var valDoc = JsonDocument.Parse(await validationResp.Content.ReadAsStringAsync()))
            {
                var root = valDoc.RootElement;
                Assert.Equal(400, root.GetProperty("status").GetInt32());
                var errors = root.GetProperty("errors");
                Assert.Equal(JsonValueKind.Object, errors.ValueKind);
                var errorEntries = errors.EnumerateObject().ToList();
                Assert.NotEmpty(errorEntries);
                Assert.All(errorEntries, entry =>
                {
                    Assert.Equal(JsonValueKind.Array, entry.Value.ValueKind);
                    Assert.True(entry.Value.GetArrayLength() > 0, $"El campo '{entry.Name}' debe contener al menos un mensaje.");
                });
            }

            // 2. Error de negocio 400 -> status 400 + detail
            using var sellerClient = _factory.Actors.ClientFor("Seller");
            using var businessResp = await sellerClient.PostAsJsonAsync("/api/seller/payouts/request", new
            {
                amount = 0m,
                currency = "COP"
            });
            Assert.Equal(HttpStatusCode.BadRequest, businessResp.StatusCode);
            Assert.Equal("application/problem+json", businessResp.Content.Headers.ContentType?.MediaType);

            using (var bizDoc = JsonDocument.Parse(await businessResp.Content.ReadAsStringAsync()))
            {
                var root = bizDoc.RootElement;
                Assert.Equal(400, root.GetProperty("status").GetInt32());
                Assert.False(string.IsNullOrWhiteSpace(root.GetProperty("detail").GetString()));
            }

            // 3. Error NotFound 404 -> status 404 + detail
            using var buyerClient = _factory.Actors.ClientFor("Buyer");
            using var notFoundResp = await buyerClient.GetAsync($"/api/Orders/{Guid.NewGuid()}");
            Assert.Equal(HttpStatusCode.NotFound, notFoundResp.StatusCode);
            Assert.Equal("application/problem+json", notFoundResp.Content.Headers.ContentType?.MediaType);

            using var nfDoc = JsonDocument.Parse(await notFoundResp.Content.ReadAsStringAsync());
            Assert.Equal(404, nfDoc.RootElement.GetProperty("status").GetInt32());
            Assert.False(string.IsNullOrWhiteSpace(nfDoc.RootElement.GetProperty("detail").GetString()));
        }

        /// <summary>
        /// Objetivo: Verificar el rechazo estricto de enumeraciones numéricas en cuerpos JSON (allowIntegerValues: false)
        /// tanto en usuarios (role: 2) como en catálogo (type: 0).
        /// Entradas: Cuerpos JSON con enteros en campos enum hacia POST /api/users y POST /api/Catalog/products.
        /// Aserciones: Responden HTTP 400 application/problem+json con status 400 y diccionario errors.
        /// </summary>
        [Fact(DisplayName = "3. Enums numéricos en cuerpos JSON (role=2, type=0) son rechazados con 400 application/problem+json")]
        public async Task StrictEnumBodyRejection_IntegerEnumValues_Return400ProblemDetails()
        {
            await _factory.Actors.EnsureSeededAsync();

            using var adminClient = _factory.Actors.ClientFor("Admin");
            using var userResp = await adminClient.PostAsJsonAsync("/api/users", new
            {
                email = "enum-body-reject@zentric-e2e.test",
                fullName = "Enum Rechazado",
                identityDocument = "DOC-ENUM-1",
                password = ZentricApiFactory.ActorPassword,
                role = 2
            });

            Assert.Equal(HttpStatusCode.BadRequest, userResp.StatusCode);
            Assert.Equal("application/problem+json", userResp.Content.Headers.ContentType?.MediaType);

            using (var userDoc = JsonDocument.Parse(await userResp.Content.ReadAsStringAsync()))
            {
                Assert.Equal(400, userDoc.RootElement.GetProperty("status").GetInt32());
                Assert.True(userDoc.RootElement.TryGetProperty("errors", out var errors));
                Assert.NotEmpty(errors.EnumerateObject().ToList());
            }

            using var sellerClient = _factory.Actors.ClientFor("Seller");
            using var prodResp = await sellerClient.PostAsJsonAsync("/api/Catalog/products", new
            {
                name = "Producto Enum Entero",
                description = "Debe rechazar type=0",
                priceAmount = 10_000m,
                priceCurrency = "COP",
                type = 0
            });

            Assert.Equal(HttpStatusCode.BadRequest, prodResp.StatusCode);
            Assert.Equal("application/problem+json", prodResp.Content.Headers.ContentType?.MediaType);

            using var prodDoc = JsonDocument.Parse(await prodResp.Content.ReadAsStringAsync());
            Assert.Equal(400, prodDoc.RootElement.GetProperty("status").GetInt32());
            Assert.True(prodDoc.RootElement.TryGetProperty("errors", out var prodErrors));
            Assert.NotEmpty(prodErrors.EnumerateObject().ToList());
        }

        /// <summary>
        /// Objetivo: Verificar que parámetros de consulta de enumeración inválidos (?status=Invalid, ?sort=Invalid, ?type=Invalid)
        /// son rechazados explícitamente con HTTP 400 application/problem+json y mensaje descriptivo.
        /// Entradas: Actor autorizado y ruta con query string inválido en Orders, Returns, Logistics y Catalog.
        /// Aserciones: HTTP 400, Content-Type application/problem+json, status 400 y detail citando el valor inválido o valores válidos.
        /// </summary>
        [Theory(DisplayName = "4. Query params enum inválidos (?status=Invalid, ?sort=Invalid, ?type=Invalid) responden 400 application/problem+json")]
        [InlineData("Buyer", "/api/Orders?status=Invalid", "PendingPayment")]
        [InlineData("Buyer", "/api/Orders/buyer?status=Invalid", "Paid")]
        [InlineData("Seller", "/api/returns?status=Invalid", "Requested")]
        [InlineData("Operator", "/api/Logistics/fulfillments?status=Invalid", "PendingPack")]
        [InlineData("Anonymous", "/api/Catalog/products/paged?sort=Invalid", "price-asc")]
        [InlineData("Anonymous", "/api/Catalog/products/paged?type=Invalid", "Physical")]
        public async Task StrictEnumQueryRejection_InvalidQueryValue_Returns400ProblemDetails(
            string actor,
            string path,
            string expectedHint)
        {
            await _factory.Actors.EnsureSeededAsync();
            using var client = _factory.Actors.ClientFor(actor);

            using var response = await client.GetAsync(path);

            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);

            using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
            var root = doc.RootElement;
            Assert.Equal(400, root.GetProperty("status").GetInt32());

            var detail = root.GetProperty("detail").GetString();
            Assert.False(string.IsNullOrWhiteSpace(detail));
            Assert.Contains(expectedHint, detail, StringComparison.OrdinalIgnoreCase);
        }
    }
}
