using Zentric.Domain.Products.ValueObjects;

namespace Zentric.Domain.Orders.Entities
{
    public sealed class OrderItem
    {
        public Guid Id { get; init; }
        public Guid CustomerOrderId { get; private set; }
        public Guid VariantId { get; private set; } // SKU from Product

        /// <summary>
        /// Vendedor al momento de la compra (instantanea historica).
        ///
        /// DECISIÓN DE ARQUITECTURA (2026-09-27): se guarda en la linea del
        /// pedido, no se cruza contra el producto al facturar. Si un producto
        /// cambia de vendedor despues de la venta, la factura debe seguir
        /// reflejando quien lo vendio en ese momento: es lo contablemente
        /// correcto para un registro financiero.
        /// </summary>
        public Guid VendorId { get; private set; }

        public int Quantity { get; private set; }
        public Money UnitPrice { get; private set; }

        /// <summary>
        /// Fecha de entrega del producto digital. Solo se establece para
        /// <see cref="ProductType.Digital"/> tras la aprobacion del pago
        /// (CAentrega inmediata tras el pago). Para fisicos, la entrega
        /// se rastrea via <see cref="FulfillmentOrder"/>.
        /// </summary>
        public DateTime? DeliveredAt { get; private set; }

        public Money TotalPrice => UnitPrice.Multiply(Quantity);

        private OrderItem()
        {
            UnitPrice = null!;
        }

        internal OrderItem(Guid customerOrderId, Guid variantId, Guid vendorId, int quantity, Money unitPrice)
        {
            if (customerOrderId == Guid.Empty)
                throw new ArgumentException("El identificador de pedido es obligatorio.", nameof(customerOrderId));

            if (variantId == Guid.Empty)
                throw new ArgumentException("El identificador de variante es obligatorio.", nameof(variantId));

            if (vendorId == Guid.Empty)
                throw new ArgumentException("El identificador de vendedor es obligatorio.", nameof(vendorId));

            if (quantity <= 0)
                throw new ArgumentOutOfRangeException(nameof(quantity), "La cantidad debe ser mayor a cero.");

            ArgumentNullException.ThrowIfNull(unitPrice);

            Id = Guid.NewGuid();
            CustomerOrderId = customerOrderId;
            VariantId = variantId;
            VendorId = vendorId;
            Quantity = quantity;
            UnitPrice = unitPrice;
        }

        internal void AddQuantity(int additionalQuantity)
        {
            if (additionalQuantity <= 0)
                throw new ArgumentOutOfRangeException(nameof(additionalQuantity), "La cantidad adicional debe ser mayor a cero.");

            Quantity += additionalQuantity;
        }

        internal void UpdateQuantity(int newQuantity)
        {
            if (newQuantity <= 0)
                throw new ArgumentOutOfRangeException(nameof(newQuantity), "La cantidad debe ser mayor a cero.");

            Quantity = newQuantity;
        }

        /// <summary>
        /// Marca la linea como entregada (CAproducto digital).
        /// </summary>
        public void MarkDelivered()
        {
            if (DeliveredAt.HasValue)
            {
                throw new InvalidOperationException("La línea del pedido ya está marcada como entregada.");
            }

            DeliveredAt = DateTime.UtcNow;
        }
    }
}

