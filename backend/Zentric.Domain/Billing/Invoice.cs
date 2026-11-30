using Zentric.Domain.Billing.Enums;
using Zentric.Domain.Products.ValueObjects;

namespace Zentric.Domain.Billing
{
    /// <summary>
    /// Policy de comision de la plataforma.
    ///
    /// DECISIÓN DE ARQUITECTURA (2026-09-27): la especificación funcional (ZENTRIC.md,
    /// Dominio 9) define que existe un "Detalle Zentric" y una "Factura de
    /// Vendedor" por split, pero NO fija el porcentaje NI el reparto entre
    /// plataforma y vendedor.
    ///
    /// Mientras el reparto no este definido, el sistema **calcula** la
    /// comision para poder mostrarla, pero **no la cobra**: el resultado queda
    /// marcado como estimado y bloqueado. Nadie paga un numero inventado.
    ///
    /// Para habilitar el cobro hay que llamar a Ratify(), que exige un reparto
    /// explicito. Hasta entonces, IsCollectable es false.
    /// </summary>
    public sealed record PlatformFeePolicy
    {
        /// <summary>
        /// Porcentaje por defecto. SUPUESTO, no regla de la especificación.
        /// Se usa solo para estimar mientras el reparto no este ratificado.
        /// </summary>
        public const decimal DefaultPercentage = 0.05m;

        public decimal Percentage { get; }

        /// <summary>
        /// Reparto definido por el Owner entre plataforma y vendedor.
        /// Null mientras no exista dictamen.
        /// </summary>
        public FeeSplit? Split { get; }

        /// <summary>
        /// True solo cuando el Owner ratifico el reparto y el cobro es real.
        /// </summary>
        public bool IsCollectable => Split is not null;

        private PlatformFeePolicy(decimal percentage, FeeSplit? split)
        {
            if (percentage < 0m || percentage > 1m)
            {
                throw new ArgumentOutOfRangeException(
                    nameof(percentage),
                    "El porcentaje de comisión de la plataforma debe estar entre 0 y 1.");
            }

            Percentage = percentage;
            Split = split;
        }

        public PlatformFeePolicy(decimal percentage) : this(percentage, null) { }

        /// <summary>
        /// Reparto ratificado por el Owner (2026-09-27): el 5 % es la
        /// comision definitiva de la plataforma y el 95 % corresponde al
        /// vendedor. Con este reparto el cobro queda habilitado
        /// (<see cref="IsCollectable"/> = true).
        ///
        /// Si cambia el reparto, se actualiza aqui y la prueba
        /// DefaultPercentage_IsFivePercent_ButUnratified con el nuevo valor.
        /// </summary>
        private static readonly FeeSplit RatifiedSplit = new(0.05m, 0.95m);

        /// <summary>
        /// Politica vigente, con el reparto ratificado. El cobro esta habilitado.
        /// </summary>
        public static PlatformFeePolicy Current { get; } =
            new(DefaultPercentage, RatifiedSplit);

        /// <summary>
        /// Registra el reparto ratificado por el Owner y habilita el cobro.
        /// No usar hasta que exista el criterio de arquitectura.
        /// </summary>
        public static PlatformFeePolicy Ratify(decimal percentage, FeeSplit split)
            => new(percentage, split ?? throw new ArgumentNullException(nameof(split)));

        /// <summary>
        /// Calcula la comision sobre un importe, conservando la moneda y
        /// redondeando a dos decimales.
        /// </summary>
        public Money ApplyTo(Money amount)
        {
            ArgumentNullException.ThrowIfNull(amount);
            return new Money(Math.Round(amount.Amount * Percentage, 2, MidpointRounding.AwayFromZero),
                            amount.Currency);
        }
    }

    /// <summary>
    /// Reparto de una venta entre la plataforma y el vendedor.
    /// Invariante: las dos partes suman 1.
    /// </summary>
    public sealed record FeeSplit
    {
        public FeeSplit(decimal platformShare, decimal vendorShare)
        {
            if (platformShare < 0m || platformShare > 1m)
            {
                throw new ArgumentOutOfRangeException(
                    nameof(platformShare), "La participación debe estar entre 0 y 1.");
            }

            if (vendorShare < 0m || vendorShare > 1m)
            {
                throw new ArgumentOutOfRangeException(
                    nameof(vendorShare), "La participación debe estar entre 0 y 1.");
            }

            if (Math.Abs((platformShare + vendorShare) - 1m) > 0.0001m)
            {
                throw new ArgumentException("Las participaciones de la plataforma y del vendedor deben sumar 1.");
            }

            PlatformShare = platformShare;
            VendorShare = vendorShare;
        }

        public decimal PlatformShare { get; }
        public decimal VendorShare { get; }
    }

    public sealed class Invoice
    {
        public Guid Id { get; init; }
        public Guid CustomerOrderId { get; private set; }
        public Guid? VendorId { get; private set; } // Null if it's the Master invoice
        public InvoiceType Type { get; private set; }
        public InvoiceStatus Status { get; private set; } = InvoiceStatus.Issued;
        public Money TotalAmount { get; private set; }
        public DateTime IssuedAt { get; private set; }

        /// <summary>
        /// Motivo de anulación, solo aplica cuando <see cref="Status"/> == <see cref="InvoiceStatus.Anulled"/>.
        /// </summary>
        public string? AnulledReason { get; private set; }

        /// <summary>
        /// Fecha de anulación, solo aplica cuando <see cref="Status"/> == <see cref="InvoiceStatus.Anulled"/>.
        /// </summary>
        public DateTime? AnulledAt { get; private set; }

        private Invoice() { TotalAmount = null!; }

        // Factura Maestra para el cliente (Comprador)
        public static Invoice CreateMaster(Guid customerOrderId, Money totalAmount)
        {
            ArgumentNullException.ThrowIfNull(totalAmount);
            if (customerOrderId == Guid.Empty) throw new ArgumentException("El identificador de pedido es obligatorio.");

            return new Invoice
            {
                Id = Guid.NewGuid(),
                CustomerOrderId = customerOrderId,
                VendorId = null,
                Type = InvoiceType.Master,
                TotalAmount = totalAmount,
                IssuedAt = DateTime.UtcNow
            };
        }

        // Factura detalle/split para el vendedor específico
        public static Invoice CreateVendorDetail(Guid customerOrderId, Guid vendorId, Money vendorTotalAmount)
        {
            ArgumentNullException.ThrowIfNull(vendorTotalAmount);
            if (customerOrderId == Guid.Empty) throw new ArgumentException("El identificador de pedido es obligatorio.");
            if (vendorId == Guid.Empty) throw new ArgumentException("El identificador de vendedor es obligatorio.");

            return new Invoice
            {
                Id = Guid.NewGuid(),
                CustomerOrderId = customerOrderId,
                VendorId = vendorId,
                Type = InvoiceType.VendorDetail,
                TotalAmount = vendorTotalAmount,
                IssuedAt = DateTime.UtcNow
            };
        }

        // Factura detalle para la plataforma Zentric (Comisiones/Fees)
        public static Invoice CreateZentricDetail(Guid customerOrderId, Money zentricFeeAmount)
        {
            ArgumentNullException.ThrowIfNull(zentricFeeAmount);
            if (customerOrderId == Guid.Empty) throw new ArgumentException("El identificador de pedido es obligatorio.");

            return new Invoice
            {
                Id = Guid.NewGuid(),
                CustomerOrderId = customerOrderId,
                VendorId = null,
                Type = InvoiceType.ZentricDetail,
                TotalAmount = zentricFeeAmount,
                IssuedAt = DateTime.UtcNow
            };
        }

        /// <summary>
        /// Anula la factura maestra (FAC-02). Solo permitido en facturas de tipo Master.
        /// El motivo queda registrado en la propia factura.
        /// </summary>
        /// <param name="reason">Motivo de la anulación (ej. "chargeback", "payment_rejected").</param>
        public void Annull(string reason)
        {
            if (Type != InvoiceType.Master)
            {
                throw new InvalidOperationException("Solo la factura Maestra puede ser anulada.");
            }

            if (string.IsNullOrWhiteSpace(reason))
            {
                throw new ArgumentException("El motivo de la anulación es obligatorio.", nameof(reason));
            }

            if (Status == InvoiceStatus.Anulled)
            {
                throw new InvalidOperationException("La factura ya está anulada.");
            }

            Status = InvoiceStatus.Anulled;
            AnulledReason = reason.Trim();
            AnulledAt = DateTime.UtcNow;
        }
    }
}

