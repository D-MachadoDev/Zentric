using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.EntityFrameworkCore;
using Xunit;
using Zentric.Domain.Products.Enums;
using Zentric.Domain.Products.Ports;
using Zentric.Infrastructure.Persistence;
using Zentric.Infrastructure.Persistence.Models;

namespace Zentric.Tests.E2E
{
    /// <summary>
    /// Busqueda del catalogo insensible a acentos contra PostgreSQL real (ZEN-INC-1).
    ///
    /// El defecto que estas pruebas persiguen es de TRADUCCION A SQL: el filtro comparaba
    /// <c>ToLower().Contains(term)</c> y PostgreSQL no pliega acentos, asi que <c>camara</c>
    /// no encontraba <c>cámara</c>. Un doble en memoria habria pasado la prueba sin ejecutar
    /// una sola sentencia, que es justo el falso verde que se quiere evitar. Por eso se siembra
    /// en el contenedor de <see cref="ZentricApiFactory"/> y se consulta el repositorio real.
    /// </summary>
    [Collection(ApiCollection.Name)]
    public sealed class CatalogSearchE2ETests
    {
        private readonly ZentricApiFactory _factory;

        public CatalogSearchE2ETests(ZentricApiFactory factory) => _factory = factory;

        /// <summary>
        /// Objetivo: Verificar que el filtro <c>search</c> del repositorio pliega acentos, aplica
        /// AND estricto por token sobre Name o Description, y cuenta TotalItems antes del Take.
        /// Entradas: Cuatro productos publicados de un mismo vendedor: nombre con acento, nombre
        /// sin acento, descripcion con la palabra sin acento y nombre todo en mayusculas con acento.
        /// Aserciones: "camara" devuelve 4; "camara reflex" devuelve 1; "equipo vigilancia ptz"
        /// devuelve 1 (tres tokens); "cámara" devuelve 4; null y "" no filtran; con take=1 la
        /// pagina trae 1 item y TotalItems sigue en 4.
        /// </summary>
        [Fact(DisplayName = "ProductRepository.GetPagedAsync pliega acentos y aplica AND por token sobre Name/Description en PostgreSQL")]
        public async Task ProductRepository_GetPagedAsync_FoldsAccentsAndRequiresAllTokens()
        {
            var vendorId = Guid.NewGuid();
            var baseTime = new DateTime(2026, 12, 1, 9, 0, 0, DateTimeKind.Utc);
            var accentNameId = Guid.NewGuid();
            var pluralNameId = Guid.NewGuid();
            var descriptionId = Guid.NewGuid();
            var uppercaseNameId = Guid.NewGuid();
            var discontinuedId = Guid.NewGuid();
            var suspendedId = Guid.NewGuid();

            using (var setupScope = _factory.Services.CreateScope())
            {
                var db = setupScope.ServiceProvider.GetRequiredService<ZentricDbContext>();

                db.Products.AddRange(
                    new ProductDbModel
                    {
                        Id = accentNameId,
                        VendorId = vendorId,
                        Name = "Ca\u0301mara Re\u0301flex",
                        Description = "Lente profesional para retrato niño pingüino alfa beta gamma delta",
                        Price = new MoneyDbModel { Amount = 1_500_000m, Currency = "COP" },
                        Type = ProductType.Physical,
                        Status = ProductStatus.Published,
                        CreatedAt = baseTime,
                        UpdatedAt = baseTime,
                        Variants = new List<ProductVariantDbModel>
                        {
                            new()
                            {
                                Id = Guid.NewGuid(),
                                ProductId = accentNameId,
                                Sku = $"CAM-{accentNameId:N}"[..16],
                                IsActive = true,
                                CreatedAt = baseTime,
                                UpdatedAt = baseTime
                            }
                        }
                    },
                    new ProductDbModel
                    {
                        Id = pluralNameId,
                        VendorId = vendorId,
                        Name = "Camaras de Seguridad",
                        Description = "Kit para vigilancia de interiores",
                        Price = new MoneyDbModel { Amount = 900_000m, Currency = "COP" },
                        Type = ProductType.Physical,
                        Status = ProductStatus.Published,
                        CreatedAt = baseTime.AddSeconds(1),
                        UpdatedAt = baseTime.AddSeconds(1),
                        Variants = new List<ProductVariantDbModel>
                        {
                            new()
                            {
                                Id = Guid.NewGuid(),
                                ProductId = pluralNameId,
                                Sku = $"CAM-{pluralNameId:N}"[..16],
                                IsActive = true,
                                CreatedAt = baseTime.AddSeconds(1),
                                UpdatedAt = baseTime.AddSeconds(1)
                            }
                        }
                    },
                    new ProductDbModel
                    {
                        Id = descriptionId,
                        VendorId = vendorId,
                        Name = "Equipo de vigilancia",
                        Description = "Incluye camara PTZ",
                        Price = new MoneyDbModel { Amount = 2_200_000m, Currency = "COP" },
                        Type = ProductType.Physical,
                        Status = ProductStatus.Published,
                        CreatedAt = baseTime.AddSeconds(2),
                        UpdatedAt = baseTime.AddSeconds(2),
                        Variants = new List<ProductVariantDbModel>
                        {
                            new()
                            {
                                Id = Guid.NewGuid(),
                                ProductId = descriptionId,
                                Sku = $"CAM-{descriptionId:N}"[..16],
                                IsActive = true,
                                CreatedAt = baseTime.AddSeconds(2),
                                UpdatedAt = baseTime.AddSeconds(2)
                            }
                        }
                    },
                    new ProductDbModel
                    {
                        Id = uppercaseNameId,
                        VendorId = vendorId,
                        Name = "CÁMARA PRO",
                        Description = "Modelo profesional de estudio",
                        Price = new MoneyDbModel { Amount = 3_100_000m, Currency = "COP" },
                        Type = ProductType.Physical,
                        Status = ProductStatus.Published,
                        CreatedAt = baseTime.AddSeconds(3),
                        UpdatedAt = baseTime.AddSeconds(3),
                        Variants = new List<ProductVariantDbModel>
                        {
                            new()
                            {
                                Id = Guid.NewGuid(),
                                ProductId = uppercaseNameId,
                                Sku = $"CAM-{uppercaseNameId:N}"[..16],
                                IsActive = true,
                                CreatedAt = baseTime.AddSeconds(3),
                                UpdatedAt = baseTime.AddSeconds(3)
                            }
                        }
                    });

                foreach (var (id, status) in new[] { (discontinuedId, ProductStatus.Discontinued), (suspendedId, ProductStatus.Suspended) })
                {
                    db.Products.Add(new ProductDbModel
                    {
                        Id = id, VendorId = vendorId, Name = "Cámara Réflex",
                        Description = "Lente profesional para retrato niño pingüino alfa beta gamma delta",
                        Price = new MoneyDbModel { Amount = 100m, Currency = "COP" },
                        Type = ProductType.Physical, Status = status, CreatedAt = baseTime, UpdatedAt = baseTime
                    });
                }
                await db.SaveChangesAsync();
            }

            try
            {
                using var readScope = _factory.Services.CreateScope();
                var repo = readScope.ServiceProvider.GetRequiredService<IProductRepository>();

                var (accentInsensitive, accentInsensitiveTotal) = await repo.GetPagedAsync(
                    vendorId, ProductStatus.Published, 0, 20, null, "camara", ProductSort.Relevance, null);
                Assert.Equal(4, accentInsensitiveTotal);
                Assert.Equal(4, accentInsensitive.Count);

                var (twoTokens, twoTokensTotal) = await repo.GetPagedAsync(
                    vendorId, ProductStatus.Published, 0, 20, null, "camara reflex", ProductSort.Relevance, null);
                Assert.Equal(1, twoTokensTotal);
                Assert.Equal(accentNameId, Assert.Single(twoTokens).Id);

                var (threeTokens, threeTokensTotal) = await repo.GetPagedAsync(
                    vendorId, ProductStatus.Published, 0, 20, null, "equipo vigilancia ptz", ProductSort.Relevance, null);
                Assert.Equal(1, threeTokensTotal);
                Assert.Equal(descriptionId, Assert.Single(threeTokens).Id);

                var (accentedQuery, accentedQueryTotal) = await repo.GetPagedAsync(
                    vendorId, ProductStatus.Published, 0, 20, null, "cámara", ProductSort.Relevance, null);
                Assert.Equal(4, accentedQueryTotal);
                Assert.Equal(4, accentedQuery.Count);

                var (withoutSearch, withoutSearchTotal) = await repo.GetPagedAsync(
                    vendorId, ProductStatus.Published, 0, 20, null, null, ProductSort.Relevance, null);
                Assert.Equal(4, withoutSearchTotal);
                Assert.Equal(4, withoutSearch.Count);

                var (emptySearch, emptySearchTotal) = await repo.GetPagedAsync(
                    vendorId, ProductStatus.Published, 0, 20, null, "", ProductSort.Relevance, null);
                Assert.Equal(4, emptySearchTotal);
                Assert.Equal(4, emptySearch.Count);

                using var client = _factory.CreateClient();
                async Task<JsonDocument> SearchAsync(string query)
                {
                    using var response = await client.GetAsync($"/api/catalog/products/paged?vendorId={vendorId}&search={Uri.EscapeDataString(query)}");
                    response.EnsureSuccessStatusCode();
                    return JsonDocument.Parse(await response.Content.ReadAsStringAsync());
                }

                using (var decomposedQuery = await SearchAsync("ca\u0301mara re\u0301flex"))
                {
                    Assert.Equal(1, decomposedQuery.RootElement.GetProperty("totalItems").GetInt32());
                    Assert.Equal(accentNameId, decomposedQuery.RootElement.GetProperty("items")[0].GetProperty("id").GetGuid());
                }
                using (var composedQuery = await SearchAsync("cámara réflex"))
                {
                    Assert.Equal(1, composedQuery.RootElement.GetProperty("totalItems").GetInt32());
                    Assert.Equal(accentNameId, composedQuery.RootElement.GetProperty("items")[0].GetProperty("id").GetGuid());
                }
                using (var http = await SearchAsync("camara reflex nino pinguino"))
                {
                    Assert.Equal(1, http.RootElement.GetProperty("totalItems").GetInt32());
                    Assert.Equal(accentNameId, http.RootElement.GetProperty("items")[0].GetProperty("id").GetGuid());
                }
                using (var capped = await SearchAsync("camara reflex nino pinguino alfa beta gamma delta missing"))
                    Assert.Equal(1, capped.RootElement.GetProperty("totalItems").GetInt32());
                using (var noMatch = await SearchAsync("camara nonexistent"))
                    Assert.Equal(0, noMatch.RootElement.GetProperty("totalItems").GetInt32());

                // El total se cuenta antes del Take: una pagina de 1 no recorta TotalItems.
                var (firstPage, firstPageTotal) = await repo.GetPagedAsync(
                    vendorId, ProductStatus.Published, 0, 1, null, "camara", ProductSort.Relevance, null);
                Assert.Single(firstPage);
                Assert.Equal(4, firstPageTotal);
            }
            finally
            {
                using var cleanupScope = _factory.Services.CreateScope();
                var db = cleanupScope.ServiceProvider.GetRequiredService<ZentricDbContext>();
                var ids = new[] { accentNameId, pluralNameId, descriptionId, uppercaseNameId, discontinuedId, suspendedId };
                await db.Products.Where(p => ids.Contains(p.Id)).ExecuteDeleteAsync();
            }
        }
    }
}
