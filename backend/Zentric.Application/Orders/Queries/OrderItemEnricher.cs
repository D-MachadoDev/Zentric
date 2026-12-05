using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Zentric.Domain.Orders.Entities;
using Zentric.Domain.Products.Ports;
using Zentric.Domain.Users.Ports;

namespace Zentric.Application.Orders.Queries
{
    /// <summary>
    /// Enriquece líneas de pedido (<see cref="OrderItem"/>) con metadatos de producto y vendedor.
    /// Soporta cachés opcionales por variante y vendedor para consultas de listado.
    /// </summary>
    internal static class OrderItemEnricher
    {
        public static async Task<List<OrderItemDto>> EnrichAsync(
            IEnumerable<OrderItem> items,
            IProductRepository? productRepository,
            IUserRepository? userRepository,
            CancellationToken cancellationToken,
            IDictionary<Guid, (Guid? ProductId, string? Name, string? Sku, string? ImageUrl)>? productCache = null,
            IDictionary<Guid, string?>? vendorCache = null,
            string? missingProductName = null)
        {
            var result = new List<OrderItemDto>();
            foreach (var item in items)
            {
                string? productName = null;
                string? sku = null;
                string? imageUrl = null;
                string? vendorName = null;
                Guid? productId = null;

                if (productRepository != null)
                {
                    if (productCache != null && productCache.TryGetValue(item.VariantId, out var cachedProd))
                    {
                        productId = cachedProd.ProductId;
                        productName = cachedProd.Name;
                        sku = cachedProd.Sku;
                        imageUrl = cachedProd.ImageUrl;
                    }
                    else
                    {
                        var product = await productRepository.GetByVariantIdAsync(item.VariantId, cancellationToken);
                        if (product != null)
                        {
                            var variant = product.Variants.FirstOrDefault(v => v.Id == item.VariantId);
                            productId = product.Id;
                            productName = product.Name;
                            sku = variant?.Sku;
                            imageUrl = product.ImageUrl;
                        }
                        else
                        {
                            productName = missingProductName;
                        }

                        if (productCache != null)
                        {
                            productCache[item.VariantId] = (productId, productName, sku, imageUrl);
                        }
                    }
                }

                if (userRepository != null && item.VendorId != Guid.Empty)
                {
                    if (vendorCache != null && vendorCache.TryGetValue(item.VendorId, out var cachedVendor))
                    {
                        vendorName = cachedVendor;
                    }
                    else
                    {
                        var vendor = await userRepository.GetByIdAsync(item.VendorId);
                        vendorName = vendor?.FullName?.Value;
                        if (vendorCache != null)
                        {
                            vendorCache[item.VendorId] = vendorName;
                        }
                    }
                }

                result.Add(new OrderItemDto(
                    item.Id,
                    item.VariantId,
                    item.Quantity,
                    item.UnitPrice.Amount,
                    item.TotalPrice.Amount,
                    productName,
                    sku,
                    imageUrl,
                    vendorName,
                    productId));
            }

            return result;
        }
    }
}
