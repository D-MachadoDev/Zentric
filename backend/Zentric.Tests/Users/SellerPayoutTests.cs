using System;
using Xunit;
using Zentric.Domain.Users;

namespace Zentric.Tests.Users
{
    public class SellerPayoutTests
    {
        /// <summary>
        /// Objetivo: Validar que el constructor de SellerPayout inicializa valores por defecto
        /// (ReferenceNumber RET-..., Currency="COP", Status="Pending") y recorta BankSummary.
        /// Entradas: sellerId válido, amount=150000, bankSummary con espacios y sin referenceNumber.
        /// Aserciones: Id generado, Status=="Pending", Currency=="COP", BankSummary recortado, ReferenceNumber inicia con "RET-", ProcessedAt==null.
        /// </summary>
        [Fact(DisplayName = "1. Creación de SellerPayout genera referencia RET-, normaliza resumen y nace Pending")]
        public void Constructor_DefaultReferenceAndCurrency_InitializesPendingPayout()
        {
            var sellerId = Guid.NewGuid();
            var payout = new SellerPayout(sellerId, 150_000m, "  Bancolombia Ahorros *1234  ");

            Assert.NotEqual(Guid.Empty, payout.Id);
            Assert.Equal(sellerId, payout.SellerId);
            Assert.Equal(150_000m, payout.Amount);
            Assert.Equal("COP", payout.Currency);
            Assert.Equal("Pending", payout.Status);
            Assert.Equal("Bancolombia Ahorros *1234", payout.BankSummary);
            Assert.StartsWith("RET-", payout.ReferenceNumber);
            Assert.True(payout.RequestedAt <= DateTime.UtcNow);
            Assert.Null(payout.ProcessedAt);
        }

        /// <summary>
        /// Objetivo: Validar que el constructor respeta Id y ReferenceNumber explícitos, convierte currency a mayúsculas
        /// y aplica fallback "COP" cuando currency está en blanco.
        /// Entradas: Parámetros explícitos con currency=" usd " y currency="   ".
        /// Aserciones: Currency=="USD" en el primer caso y "COP" en el segundo; Id y ReferenceNumber preservados.
        /// </summary>
        [Fact(DisplayName = "2. SellerPayout respeta referencia e Id explícitos y normaliza moneda o cae a COP")]
        public void Constructor_CustomValuesAndCurrencyNormalization_WorkAsExpected()
        {
            var sellerId = Guid.NewGuid();
            var customId = Guid.NewGuid();

            var usdPayout = new SellerPayout(sellerId, 200m, "Cuenta USD", "REF-CUSTOM-01", " usd ", customId);
            Assert.Equal(customId, usdPayout.Id);
            Assert.Equal("REF-CUSTOM-01", usdPayout.ReferenceNumber);
            Assert.Equal("USD", usdPayout.Currency);

            var blankCurrencyPayout = new SellerPayout(sellerId, 50_000m, "Cuenta COP", currency: "   ");
            Assert.Equal("COP", blankCurrencyPayout.Currency);
        }

        /// <summary>
        /// Objetivo: Validar que el constructor rechaza sellerId vacío, monto <= 0 y bankSummary en blanco.
        /// Entradas: Guid.Empty; amount 0 y -10; bankSummary "" y "   ".
        /// Aserciones: ArgumentException con el ParamName correspondiente en cada caso.
        /// </summary>
        [Fact(DisplayName = "3. SellerPayout rechaza sellerId vacío, monto no positivo y resumen bancario vacío")]
        public void Constructor_InvalidParameters_ThrowsArgumentException()
        {
            var sellerEx = Assert.Throws<ArgumentException>(() =>
                new SellerPayout(Guid.Empty, 1000m, "Bancolombia"));
            Assert.Equal("sellerId", sellerEx.ParamName);

            var zeroAmountEx = Assert.Throws<ArgumentException>(() =>
                new SellerPayout(Guid.NewGuid(), 0m, "Bancolombia"));
            Assert.Equal("amount", zeroAmountEx.ParamName);

            var negAmountEx = Assert.Throws<ArgumentException>(() =>
                new SellerPayout(Guid.NewGuid(), -50m, "Bancolombia"));
            Assert.Equal("amount", negAmountEx.ParamName);

            var blankSummaryEx = Assert.Throws<ArgumentException>(() =>
                new SellerPayout(Guid.NewGuid(), 1000m, "   "));
            Assert.Equal("bankSummary", blankSummaryEx.ParamName);
        }

        /// <summary>
        /// Objetivo: Validar que MarkAsCompleted y MarkAsRejected actualizan Status y establecen ProcessedAt.
        /// Entradas: Dos instancias válidas de SellerPayout en estado Pending.
        /// Aserciones: Status=="Completed"/"Rejected" y ProcessedAt != null >= RequestedAt.
        /// </summary>
        [Fact(DisplayName = "4. MarkAsCompleted y MarkAsRejected actualizan estado y fecha de procesamiento")]
        public void MarkAsCompletedAndRejected_UpdateStatusAndProcessedAt()
        {
            var completed = new SellerPayout(Guid.NewGuid(), 100_000m, "Bancolombia");
            completed.MarkAsCompleted();
            Assert.Equal("Completed", completed.Status);
            Assert.NotNull(completed.ProcessedAt);
            Assert.True(completed.ProcessedAt >= completed.RequestedAt);

            var rejected = new SellerPayout(Guid.NewGuid(), 100_000m, "Davivienda");
            rejected.MarkAsRejected();
            Assert.Equal("Rejected", rejected.Status);
            Assert.NotNull(rejected.ProcessedAt);
            Assert.True(rejected.ProcessedAt >= rejected.RequestedAt);
        }
    }
}
