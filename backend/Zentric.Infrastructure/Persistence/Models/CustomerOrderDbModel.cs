using System;
using System.Collections.Generic;
using Zentric.Domain.Orders.Enums;

namespace Zentric.Infrastructure.Persistence.Models
{
    public class CustomerOrderDbModel
    {
        public Guid Id { get; set; }
        public Guid BuyerId { get; set; }
        public OrderStatus Status { get; set; }
        public DateTime CreatedAt { get; set; }
        public DateTime UpdatedAt { get; set; }
        public DateTime? CheckoutStartedAt { get; set; }
        public int? CancellationCause { get; set; }
        public string? CancellationReason { get; set; }
        public ICollection<OrderItemDbModel> Items { get; set; } = new List<OrderItemDbModel>();
        public ICollection<DigitalDeliveryRecordDbModel> DigitalDeliveries { get; set; } = new List<DigitalDeliveryRecordDbModel>();
    }

    public class OrderItemDbModel
    {
        public Guid Id { get; set; }
        public Guid CustomerOrderId { get; set; }
        public Guid VariantId { get; set; }

        /// <summary>
        /// Instantanea historica del vendedor. No se recalcula contra
        /// el producto: la factura refleja quien vendio en la compra.
        /// </summary>
        public Guid VendorId { get; set; }

        public int Quantity { get; set; }
        public MoneyDbModel UnitPrice { get; set; } = null!;
        
        /// <summary>
        /// Fecha de entrega para productos digitales (CA).
        /// </summary>
        public DateTime? DeliveredAt { get; set; }

        public CustomerOrderDbModel CustomerOrder { get; set; } = null!;
    }

    public class DigitalDeliveryRecordDbModel
    {
        public Guid Id { get; set; }
        public Guid OrderId { get; set; }
        public Guid OrderItemId { get; set; }
        public Guid ProductId { get; set; }
        public Guid VariantId { get; set; }
        public string ProductName { get; set; } = null!;
        public string VariantSku { get; set; } = null!;
        public DateTime DeliveredAt { get; set; }
        public string DeliveredBy { get; set; } = null!;

        public CustomerOrderDbModel Order { get; set; } = null!;
    }
}
