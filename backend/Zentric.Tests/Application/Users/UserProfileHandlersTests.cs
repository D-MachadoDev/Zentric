using System;
using System.Threading;
using System.Threading.Tasks;
using Moq;
using Xunit;
using Zentric.Application.Common.Models;
using Zentric.Application.Common.Ports;
using Zentric.Application.Users.Commands;
using Zentric.Application.Users.Queries;
using Zentric.Domain.Buyers;
using Zentric.Domain.Buyers.Ports;
using Zentric.Domain.Buyers.ValueObjects;
using Zentric.Domain.Users;
using Zentric.Domain.Users.Enums;
using Zentric.Domain.Users.Ports;
using Zentric.Domain.Users.ValueObjects;

namespace Zentric.Tests.Application.Users
{
    public class UserProfileHandlersTests
    {
        private readonly Mock<IUserRepository> _userRepoMock = new();
        private readonly Mock<IBuyerRepository> _buyerRepoMock = new();
        private readonly Mock<IUnitOfWork> _uowMock = new();

        private UpdateUserProfileCommandHandler CreateUpdateHandler()
            => new(_userRepoMock.Object, _buyerRepoMock.Object, _uowMock.Object);

        private GetUserProfileQueryHandler CreateGetHandler()
            => new(_userRepoMock.Object, _buyerRepoMock.Object);

        private static User CreateUser(UserRole role = UserRole.Buyer)
            => new("CC-1001", new FullName("Camila", "Diaz"), new Email("camila@zentric.co"), "hash", role);

        // -------------------- UpdateUserProfileRequest.ResolveAddress --------------------

        /// <summary>
        /// Objetivo: Verificar que ResolveAddress prioriza Address explícito sobre campos planos,
        /// aplica defaults de City/State/ZipCode="" y Country="Colombia" para Street plano, y retorna null si ambos faltan.
        /// Entradas: Request con Address explícito; request solo con Street; request con Country explícito; request vacío.
        /// Aserciones: AddressDto resuelto esperado o null en cada variante.
        /// </summary>
        [Fact(DisplayName = "1. ResolveAddress resuelve Address explícito, campos planos con default Colombia o null")]
        public void ResolveAddress_CoversExplicitFlatDefaultsAndNull()
        {
            var explicitAddr = new AddressDto("Cra 1", "Bogotá", "DC", "110111", "Colombia");
            var withExplicit = new UpdateUserProfileRequest("Camila Diaz", Address: explicitAddr, Street: "Ignorada");
            Assert.Equal(explicitAddr, withExplicit.ResolveAddress());

            var flatDefaultCountry = new UpdateUserProfileRequest("Camila Diaz", Street: "Calle 10", Country: "  ");
            var resolvedFlat = flatDefaultCountry.ResolveAddress();
            Assert.NotNull(resolvedFlat);
            Assert.Equal("Calle 10", resolvedFlat.Street);
            Assert.Equal(string.Empty, resolvedFlat.City);
            Assert.Equal(string.Empty, resolvedFlat.State);
            Assert.Equal(string.Empty, resolvedFlat.ZipCode);
            Assert.Equal("Colombia", resolvedFlat.Country);

            var flatCustom = new UpdateUserProfileRequest("Camila Diaz", Street: "Av 5", City: "Lima", State: "Lima", ZipCode: "15001", Country: "Perú");
            var resolvedCustom = flatCustom.ResolveAddress();
            Assert.NotNull(resolvedCustom);
            Assert.Equal("Perú", resolvedCustom.Country);
            Assert.Equal("Lima", resolvedCustom.City);

            var empty = new UpdateUserProfileRequest("Camila Diaz", Street: "   ");
            Assert.Null(empty.ResolveAddress());
        }

        // -------------------- UpdateUserProfileCommandHandler --------------------

        /// <summary>
        /// Objetivo: Verificar que UpdateUserProfileCommandHandler retorna NotFound si el usuario no existe.
        /// Entradas: UserRepository devuelve null.
        /// Aserciones: Result.IsFailure con ErrorKind.NotFound y sin llamar SaveChangesAsync.
        /// </summary>
        [Fact(DisplayName = "2. Actualizar perfil de usuario inexistente retorna NotFound")]
        public async Task UpdateProfile_UserNotFound_ReturnsNotFound()
        {
            var userId = Guid.NewGuid();
            _userRepoMock.Setup(r => r.GetByIdAsync(userId)).ReturnsAsync((User?)null);

            var result = await CreateUpdateHandler().Handle(
                new UpdateUserProfileCommand(userId, "Nuevo Nombre", null, null),
                CancellationToken.None);

            Assert.True(result.IsFailure);
            Assert.Equal(ErrorKind.NotFound, result.ErrorKind);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }

        /// <summary>
        /// Objetivo: Verificar que si request.Address != null y ya existe un registro Buyer,
        /// se actualizan MainAddress y Phone sobre el Buyer existente y se proyectan en UserProfileDto.
        /// Entradas: Usuario existente con Buyer existente y nuevo AddressDto + teléfono.
        /// Aserciones: Result.IsSuccess, Buyer.UpdateAsync llamado (no AddAsync), propiedades planas y AddressDto pobladas.
        /// </summary>
        [Fact(DisplayName = "3. Actualizar perfil con Address y Buyer existente actualiza dirección y teléfono")]
        public async Task UpdateProfile_WithAddressAndExistingBuyer_UpdatesBuyer()
        {
            var user = CreateUser();
            var buyer = Buyer.Create(user.Id, "Cra 1", "Bogotá", "DC", "110111", "Colombia", "3001112233");

            _userRepoMock.Setup(r => r.GetByIdAsync(user.Id)).ReturnsAsync(user);
            _buyerRepoMock.Setup(r => r.GetByIdAsync(user.Id, It.IsAny<CancellationToken>())).ReturnsAsync(buyer);

            var newAddr = new AddressDto("Calle 80", "Medellín", "Antioquia", "050001", "Colombia");
            var result = await CreateUpdateHandler().Handle(
                new UpdateUserProfileCommand(user.Id, "Camila Morales", "3119998877", newAddr),
                CancellationToken.None);

            Assert.True(result.IsSuccess);
            Assert.Equal("Camila Morales", result.Value.FullName);
            Assert.Equal("3119998877", result.Value.Phone);
            Assert.Equal(newAddr, result.Value.Address);
            Assert.Equal("Calle 80", result.Value.Street);
            Assert.Equal("Medellín", result.Value.City);
            Assert.Equal("Antioquia", result.Value.State);
            Assert.Equal("050001", result.Value.ZipCode);
            Assert.Equal("Colombia", result.Value.Country);

            _buyerRepoMock.Verify(r => r.UpdateAsync(buyer, It.IsAny<CancellationToken>()), Times.Once);
            _buyerRepoMock.Verify(r => r.AddAsync(It.IsAny<Buyer>(), It.IsAny<CancellationToken>()), Times.Never);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        }

        /// <summary>
        /// Objetivo: Verificar que si request.Address != null y NO existe registro Buyer,
        /// se crea un nuevo Buyer mediante AddAsync y se guarda.
        /// Entradas: Usuario existente sin Buyer previo y AddressDto válido.
        /// Aserciones: Result.IsSuccess, BuyerRepository.AddAsync invocado con el UserId correcto y AddressDto devuelto.
        /// </summary>
        [Fact(DisplayName = "4. Actualizar perfil con Address sin Buyer previo crea nuevo registro Buyer")]
        public async Task UpdateProfile_WithAddressAndNoBuyer_CreatesBuyer()
        {
            var user = CreateUser();
            Buyer? addedBuyer = null;

            _userRepoMock.Setup(r => r.GetByIdAsync(user.Id)).ReturnsAsync(user);
            _buyerRepoMock.Setup(r => r.GetByIdAsync(user.Id, It.IsAny<CancellationToken>())).ReturnsAsync((Buyer?)null);
            _buyerRepoMock.Setup(r => r.AddAsync(It.IsAny<Buyer>(), It.IsAny<CancellationToken>()))
                .Callback<Buyer, CancellationToken>((b, _) => addedBuyer = b)
                .Returns(Task.CompletedTask);

            var addr = new AddressDto("Av 9", "Cali", "Valle", "760001", "Colombia");
            var result = await CreateUpdateHandler().Handle(
                new UpdateUserProfileCommand(user.Id, "Camila Diaz", "3205556677", addr),
                CancellationToken.None);

            Assert.True(result.IsSuccess);
            Assert.NotNull(addedBuyer);
            Assert.Equal(user.Id, addedBuyer.UserId);
            Assert.Equal("3205556677", addedBuyer.Phone);
            Assert.Equal(addr, result.Value.Address);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        }

        /// <summary>
        /// Objetivo: Verificar las dos ramas cuando request.Address == null:
        /// (a) si existe Buyer, actualiza solo el teléfono conservando MainAddress;
        /// (b) si no existe Buyer, solo actualiza el nombre del User y devuelve Address y Phone en null.
        /// Entradas: Usuario con Buyer existente vs usuario sin Buyer, ambos con Address=null.
        /// Aserciones: Phone actualizado en (a) preservando dirección; sin llamadas a Add/Update Buyer en (b).
        /// </summary>
        [Fact(DisplayName = "5. Actualizar perfil sin Address actualiza solo teléfono si hay Buyer o solo nombre si no hay Buyer")]
        public async Task UpdateProfile_WithoutAddress_HandlesExistingAndMissingBuyer()
        {
            var userWithBuyer = CreateUser();
            var existingBuyer = Buyer.Create(userWithBuyer.Id, "Cra 7", "Bogotá", "DC", "110111", "Colombia", "3000000000");
            _userRepoMock.Setup(r => r.GetByIdAsync(userWithBuyer.Id)).ReturnsAsync(userWithBuyer);
            _buyerRepoMock.Setup(r => r.GetByIdAsync(userWithBuyer.Id, It.IsAny<CancellationToken>())).ReturnsAsync(existingBuyer);

            var resWithBuyer = await CreateUpdateHandler().Handle(
                new UpdateUserProfileCommand(userWithBuyer.Id, "Camila Nueva", "3151234567", null),
                CancellationToken.None);

            Assert.True(resWithBuyer.IsSuccess);
            Assert.Equal("3151234567", resWithBuyer.Value.Phone);
            Assert.Equal("Cra 7", resWithBuyer.Value.Street);
            _buyerRepoMock.Verify(r => r.UpdateAsync(existingBuyer, It.IsAny<CancellationToken>()), Times.Once);

            var userWithoutBuyer = CreateUser(UserRole.Seller);
            _userRepoMock.Setup(r => r.GetByIdAsync(userWithoutBuyer.Id)).ReturnsAsync(userWithoutBuyer);
            _buyerRepoMock.Setup(r => r.GetByIdAsync(userWithoutBuyer.Id, It.IsAny<CancellationToken>())).ReturnsAsync((Buyer?)null);

            var resNoBuyer = await CreateUpdateHandler().Handle(
                new UpdateUserProfileCommand(userWithoutBuyer.Id, "Tienda Sol", "3100000000", null),
                CancellationToken.None);

            Assert.True(resNoBuyer.IsSuccess);
            Assert.Null(resNoBuyer.Value.Phone);
            Assert.Null(resNoBuyer.Value.Address);
            Assert.Null(resNoBuyer.Value.Street);
            Assert.Null(resNoBuyer.Value.City);
            Assert.Null(resNoBuyer.Value.State);
            Assert.Null(resNoBuyer.Value.ZipCode);
            Assert.Null(resNoBuyer.Value.Country);
            _buyerRepoMock.Verify(r => r.AddAsync(It.IsAny<Buyer>(), It.IsAny<CancellationToken>()), Times.Never);
        }

        // -------------------- GetUserProfileQueryHandler --------------------

        /// <summary>
        /// Objetivo: Verificar que GetUserProfileQueryHandler retorna NotFound si el usuario no existe,
        /// retorna campos de Buyer en null cuando no tiene registro Buyer, y los puebla cuando sí existe.
        /// Entradas: Usuario ausente; usuario sin Buyer; usuario con Buyer y MainAddress.
        /// Aserciones: ErrorKind.NotFound en ausente; Phone/Address null sin Buyer; proyección completa con Buyer.
        /// </summary>
        [Fact(DisplayName = "6. GetUserProfileQuery maneja usuario ausente, sin Buyer y con Buyer completo")]
        public async Task GetUserProfile_MissingWithoutBuyerAndWithBuyer_ReturnsExpectedDtos()
        {
            var missingId = Guid.NewGuid();
            _userRepoMock.Setup(r => r.GetByIdAsync(missingId)).ReturnsAsync((User?)null);

            var missingRes = await CreateGetHandler().Handle(new GetUserProfileQuery(missingId), CancellationToken.None);
            Assert.True(missingRes.IsFailure);
            Assert.Equal(ErrorKind.NotFound, missingRes.ErrorKind);

            var plainUser = CreateUser(UserRole.Administrator);
            _userRepoMock.Setup(r => r.GetByIdAsync(plainUser.Id)).ReturnsAsync(plainUser);
            _buyerRepoMock.Setup(r => r.GetByIdAsync(plainUser.Id, It.IsAny<CancellationToken>())).ReturnsAsync((Buyer?)null);

            var plainRes = await CreateGetHandler().Handle(new GetUserProfileQuery(plainUser.Id), CancellationToken.None);
            Assert.True(plainRes.IsSuccess);
            Assert.Null(plainRes.Value.Phone);
            Assert.Null(plainRes.Value.Address);
            Assert.Null(plainRes.Value.Street);

            var buyerUser = CreateUser(UserRole.Buyer);
            var buyer = Buyer.Create(buyerUser.Id, "Calle 45", "Barranquilla", "Atlántico", "080001", "Colombia", "3014445566");
            _userRepoMock.Setup(r => r.GetByIdAsync(buyerUser.Id)).ReturnsAsync(buyerUser);
            _buyerRepoMock.Setup(r => r.GetByIdAsync(buyerUser.Id, It.IsAny<CancellationToken>())).ReturnsAsync(buyer);

            var fullRes = await CreateGetHandler().Handle(new GetUserProfileQuery(buyerUser.Id), CancellationToken.None);
            Assert.True(fullRes.IsSuccess);
            Assert.Equal(buyerUser.Email.Value, fullRes.Value.Email);
            Assert.Equal("3014445566", fullRes.Value.Phone);
            Assert.NotNull(fullRes.Value.Address);
            Assert.Equal("Calle 45", fullRes.Value.Street);
            Assert.Equal("Barranquilla", fullRes.Value.City);
            Assert.Equal("Atlántico", fullRes.Value.State);
            Assert.Equal("080001", fullRes.Value.ZipCode);
            Assert.Equal("Colombia", fullRes.Value.Country);
        }

        private sealed class FakePostgresUniqueException : Exception
        {
            public string SqlState => "23505";
            public FakePostgresUniqueException() : base("duplicate key value violates unique constraint") { }
        }

        [Fact(DisplayName = "7. UpdateUserProfileCommand traduce violacion 23505 en SaveChanges a Conflict (409)")]
        public async Task UpdateProfile_UniqueConstraintOnSave_ReturnsConflict()
        {
            var user = CreateUser(UserRole.Buyer);
            _userRepoMock.Setup(r => r.GetByIdAsync(user.Id)).ReturnsAsync(user);
            _userRepoMock.Setup(r => r.IsIdentityDocumentUniqueAsync("1099887766", It.IsAny<CancellationToken>()))
                .ReturnsAsync(true);
            _buyerRepoMock.Setup(r => r.GetByIdAsync(user.Id, It.IsAny<CancellationToken>()))
                .ReturnsAsync((Buyer?)null);
            _uowMock.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()))
                .ThrowsAsync(new InvalidOperationException("wrapped", new FakePostgresUniqueException()));

            var result = await CreateUpdateHandler().Handle(
                new UpdateUserProfileCommand(user.Id, "Camila Diaz", null, null, "1099887766"),
                CancellationToken.None);

            Assert.True(result.IsFailure);
            Assert.Equal(ErrorKind.Conflict, result.ErrorKind);
        }
    }
}
