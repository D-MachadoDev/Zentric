using System;
using Xunit;
using Zentric.Domain.Users;

namespace Zentric.Tests.Domain.Users
{
    public class SellerBankAccountTests
    {
        /// <summary>
        /// Objetivo: Validar que SellerBankAccount se inicialice con datos válidos y asigne valores correctamente.
        /// </summary>
        [Fact(DisplayName = "1. Creación exitosa de SellerBankAccount con datos bancarios válidos")]
        public void Create_ValidParameters_InitializesCorrectly()
        {
            var sellerId = Guid.NewGuid();
            var account = new SellerBankAccount(
                sellerId,
                "Bancolombia",
                "Ahorros",
                "123-456789-01",
                "Valeria Mendoza",
                "CC 1020304050");

            Assert.NotEqual(Guid.Empty, account.Id);
            Assert.Equal(sellerId, account.SellerId);
            Assert.Equal("Bancolombia", account.BankName);
            Assert.Equal("Ahorros", account.AccountType);
            Assert.Equal("123-456789-01", account.AccountNumber);
            Assert.Equal("Valeria Mendoza", account.AccountHolderName);
            Assert.Equal("CC 1020304050", account.DocumentNumber);
            Assert.True(account.CreatedAt <= DateTime.UtcNow);
        }

        /// <summary>
        /// Objetivo: Validar que SellerBankAccount rechace parámetros vacíos o nulos con ArgumentException.
        /// </summary>
        [Theory(DisplayName = "2. Constructor de SellerBankAccount rechaza campos obligatorios vacíos")]
        [InlineData("", "Ahorros", "123", "Valeria", "1020")]
        [InlineData("Bancolombia", "", "123", "Valeria", "1020")]
        [InlineData("Bancolombia", "Ahorros", "", "Valeria", "1020")]
        [InlineData("Bancolombia", "Ahorros", "123", "", "1020")]
        [InlineData("Bancolombia", "Ahorros", "123", "Valeria", "")]
        public void Create_InvalidFields_ThrowsArgumentException(
            string bank, string type, string number, string holder, string doc)
        {
            var sellerId = Guid.NewGuid();
            Assert.Throws<ArgumentException>(() =>
                new SellerBankAccount(sellerId, bank, type, number, holder, doc));
        }

        /// <summary>
        /// Objetivo: Validar que el método Update modifique los datos bancarios y actualice la fecha de modificación.
        /// </summary>
        [Fact(DisplayName = "3. Actualización de SellerBankAccount refleja nuevos datos")]
        public void Update_ValidData_UpdatesPropertiesAndTimestamp()
        {
            var sellerId = Guid.NewGuid();
            var account = new SellerBankAccount(
                sellerId,
                "Bancolombia",
                "Ahorros",
                "123",
                "Valeria",
                "1020");

            account.Update("Davivienda", "Corriente", "987", "Valeria M.", "1020-A");

            Assert.Equal("Davivienda", account.BankName);
            Assert.Equal("Corriente", account.AccountType);
            Assert.Equal("987", account.AccountNumber);
            Assert.Equal("Valeria M.", account.AccountHolderName);
            Assert.Equal("1020-A", account.DocumentNumber);
            Assert.True(account.UpdatedAt >= account.CreatedAt);
        }

        /// <summary>
        /// Objetivo: Validar que el constructor rechaza sellerId Guid.Empty, respeta un Id explícito y recorta todos los campos.
        /// Entradas: Guid.Empty; luego constructor con Id explícito y espacios alrededor de los 5 campos.
        /// Aserciones: ArgumentException con ParamName="sellerId"; Id explícito y campos recortados.
        /// </summary>
        [Fact(DisplayName = "4. Constructor rechaza sellerId vacío, respeta Id explícito y recorta espacios")]
        public void Create_EmptySellerIdThrows_AndExplicitIdAndTrimmingWork()
        {
            var ex = Assert.Throws<ArgumentException>(() =>
                new SellerBankAccount(Guid.Empty, "Bancolombia", "Ahorros", "123", "Valeria", "1020"));
            Assert.Equal("sellerId", ex.ParamName);

            var explicitId = Guid.NewGuid();
            var sellerId = Guid.NewGuid();
            var account = new SellerBankAccount(
                sellerId,
                "  Bancolombia  ",
                "  Ahorros  ",
                "  123-45  ",
                "  Valeria Mendoza  ",
                "  CC 1020  ",
                explicitId);

            Assert.Equal(explicitId, account.Id);
            Assert.Equal("Bancolombia", account.BankName);
            Assert.Equal("Ahorros", account.AccountType);
            Assert.Equal("123-45", account.AccountNumber);
            Assert.Equal("Valeria Mendoza", account.AccountHolderName);
            Assert.Equal("CC 1020", account.DocumentNumber);
        }

        /// <summary>
        /// Objetivo: Validar que Update rechaza campos obligatorios en blanco con ArgumentException sin mutar el estado previo
        /// y recorta espacios cuando los datos son válidos.
        /// Entradas: Cada uno de los 5 campos en blanco en Update; luego valores válidos con espacios.
        /// Aserciones: ArgumentException sin alterar valores anteriores y posterior recorte en Update válido.
        /// </summary>
        [Theory(DisplayName = "5. Update de SellerBankAccount rechaza campos vacíos y preserva valores previos")]
        [InlineData(" ", "Ahorros", "123", "Valeria", "1020")]
        [InlineData("Bancolombia", " ", "123", "Valeria", "1020")]
        [InlineData("Bancolombia", "Ahorros", " ", "Valeria", "1020")]
        [InlineData("Bancolombia", "Ahorros", "123", " ", "1020")]
        [InlineData("Bancolombia", "Ahorros", "123", "Valeria", " ")]
        public void Update_InvalidFields_ThrowsWithoutMutating(
            string bank, string type, string number, string holder, string doc)
        {
            var account = new SellerBankAccount(
                Guid.NewGuid(), "Bancolombia", "Ahorros", "123", "Valeria", "1020");

            Assert.Throws<ArgumentException>(() => account.Update(bank, type, number, holder, doc));

            Assert.Equal("Bancolombia", account.BankName);
            Assert.Equal("Ahorros", account.AccountType);
            Assert.Equal("123", account.AccountNumber);
            Assert.Equal("Valeria", account.AccountHolderName);
            Assert.Equal("1020", account.DocumentNumber);
        }

        /// <summary>
        /// Objetivo: Validar que Update recorta los espacios de los cinco campos bancarios al actualizar.
        /// Entradas: Cinco cadenas con espacios líderes y finales.
        /// Aserciones: Todas las propiedades quedan recortadas sin espacios externos.
        /// </summary>
        [Fact(DisplayName = "6. Update de SellerBankAccount recorta espacios en todos los campos")]
        public void Update_ValidWithWhitespace_TrimsAllFields()
        {
            var account = new SellerBankAccount(
                Guid.NewGuid(), "Bancolombia", "Ahorros", "123", "Valeria", "1020");

            account.Update("  Nequi  ", "  Depósito  ", "  3001234567  ", "  Valeria M.  ", "  CC 999  ");

            Assert.Equal("Nequi", account.BankName);
            Assert.Equal("Depósito", account.AccountType);
            Assert.Equal("3001234567", account.AccountNumber);
            Assert.Equal("Valeria M.", account.AccountHolderName);
            Assert.Equal("CC 999", account.DocumentNumber);
        }
    }
}
