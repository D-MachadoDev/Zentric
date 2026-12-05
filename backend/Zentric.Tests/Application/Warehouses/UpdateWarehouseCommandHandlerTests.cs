using System;
using System.Threading;
using System.Threading.Tasks;
using Moq;
using Xunit;
using Zentric.Application.Common.Models;
using Zentric.Application.Common.Ports;
using Zentric.Application.Warehouses.Commands;
using Zentric.Domain.Users.Enums;
using Zentric.Domain.Warehouses;
using Zentric.Domain.Warehouses.Enum;
using Zentric.Domain.Warehouses.Ports;

namespace Zentric.Tests.Application.Warehouses
{
    public class UpdateWarehouseCommandHandlerTests
    {
        private readonly Mock<IWarehouseRepository> _warehouseRepoMock = new();
        private readonly Mock<IUnitOfWork> _uowMock = new();

        private UpdateWarehouseCommandHandler CreateHandler()
            => new(_warehouseRepoMock.Object, _uowMock.Object);

        /// <summary>
        /// Objetivo: Verificar que actualizar una bodega inexistente retorna ErrorKind.NotFound.
        /// Entradas: GetByIdAsync retorna null.
        /// Aserciones: Result.IsFailure, ErrorKind.NotFound y sin llamar SaveChangesAsync.
        /// </summary>
        [Fact(DisplayName = "1. Actualizar bodega inexistente retorna NotFound")]
        public async Task Handle_WarehouseNotFound_ReturnsNotFound()
        {
            var id = Guid.NewGuid();
            _warehouseRepoMock.Setup(r => r.GetByIdAsync(id, It.IsAny<CancellationToken>()))
                .ReturnsAsync((Warehouse?)null);

            var result = await CreateHandler().Handle(
                new UpdateWarehouseCommand(id, "Bodega", "Bogotá", 100, true, Guid.NewGuid(), UserRole.Administrator),
                CancellationToken.None);

            Assert.True(result.IsFailure);
            Assert.Equal(ErrorKind.NotFound, result.ErrorKind);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }

        /// <summary>
        /// Objetivo: Verificar que un vendedor no puede modificar una bodega que pertenece a otro vendedor
        /// ni una bodega del Marketplace.
        /// Entradas: CallerRole=Seller con CallerId distinto al VendorId de la bodega.
        /// Aserciones: Result.IsFailure, ErrorKind.Validation y sin modificar ni persistir la bodega.
        /// </summary>
        [Theory(DisplayName = "2. Vendedor ajeno no puede modificar bodega de otro vendedor ni del Marketplace")]
        [InlineData(WarehouseType.Vendor)]
        [InlineData(WarehouseType.Marketplace)]
        public async Task Handle_SellerEditingNonOwnedWarehouse_ReturnsFailure(WarehouseType type)
        {
            Guid? ownerId = type == WarehouseType.Vendor ? Guid.NewGuid() : null;
            var warehouse = new Warehouse("Original", "Cali", 50, type, ownerId);
            _warehouseRepoMock.Setup(r => r.GetByIdAsync(warehouse.Id, It.IsAny<CancellationToken>()))
                .ReturnsAsync(warehouse);

            var result = await CreateHandler().Handle(
                new UpdateWarehouseCommand(warehouse.Id, "Nueva", "Medellín", 80, true, Guid.NewGuid(), UserRole.Seller),
                CancellationToken.None);

            Assert.True(result.IsFailure);
            Assert.Equal(ErrorKind.Validation, result.ErrorKind);
            Assert.Equal("Original", warehouse.Name);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }

        /// <summary>
        /// Objetivo: Verificar que un vendedor dueño y un administrador pueden activar una bodega inactiva,
        /// renombrarla, reubicarla y cambiar su capacidad en una sola operación.
        /// Entradas: Bodega inactiva (IsActive=false) actualizada con IsActive=true y nuevos Name/Location/Capacity.
        /// Aserciones: Result.IsSuccess, IsActive=true y todas las propiedades actualizadas antes de persistir.
        /// </summary>
        [Theory(DisplayName = "3. Activar bodega inactiva y modificar nombre, ubicación y capacidad funciona para dueño y Admin")]
        [InlineData(UserRole.Seller)]
        [InlineData(UserRole.Administrator)]
        public async Task Handle_ActivateInactiveWarehouseAndUpdateFields_Succeeds(UserRole role)
        {
            var vendorId = Guid.NewGuid();
            var warehouse = new Warehouse("Bodega Vieja", "Bogotá", 100, WarehouseType.Vendor, vendorId);
            warehouse.Deactivate();

            _warehouseRepoMock.Setup(r => r.GetByIdAsync(warehouse.Id, It.IsAny<CancellationToken>()))
                .ReturnsAsync(warehouse);

            var callerId = role == UserRole.Seller ? vendorId : Guid.NewGuid();
            var result = await CreateHandler().Handle(
                new UpdateWarehouseCommand(warehouse.Id, "Bodega Nueva", "Barranquilla", 250, true, callerId, role),
                CancellationToken.None);

            Assert.True(result.IsSuccess);
            Assert.True(warehouse.IsActive);
            Assert.Equal("Bodega Nueva", warehouse.Name);
            Assert.Equal("Barranquilla", warehouse.Location);
            Assert.Equal(250, warehouse.Capacity);
            _warehouseRepoMock.Verify(r => r.UpdateAsync(warehouse, It.IsAny<CancellationToken>()), Times.Once);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        }

        /// <summary>
        /// Objetivo: Verificar que se pueden mantener campos sin cambios y desactivar una bodega activa (true -> false).
        /// Entradas: Bodega activa de Marketplace actualizada por Admin manteniendo Name/Location/Capacity con IsActive=false.
        /// Aserciones: Result.IsSuccess e IsActive=false.
        /// </summary>
        [Fact(DisplayName = "4. Admin puede desactivar bodega activa sin cambiar sus demás campos")]
        public async Task Handle_AdminDeactivatesWarehouseWithoutFieldChanges_Succeeds()
        {
            var warehouse = new Warehouse("Hub Principal", "Bogotá", 500, WarehouseType.Marketplace, null);
            _warehouseRepoMock.Setup(r => r.GetByIdAsync(warehouse.Id, It.IsAny<CancellationToken>()))
                .ReturnsAsync(warehouse);

            var result = await CreateHandler().Handle(
                new UpdateWarehouseCommand(warehouse.Id, "Hub Principal", "Bogotá", 500, false, Guid.NewGuid(), UserRole.Administrator),
                CancellationToken.None);

            Assert.True(result.IsSuccess);
            Assert.False(warehouse.IsActive);
            _warehouseRepoMock.Verify(r => r.UpdateAsync(warehouse, It.IsAny<CancellationToken>()), Times.Once);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        }

        /// <summary>
        /// Objetivo: Verificar que excepciones de dominio ArgumentException (nombre vacío o capacidad negativa)
        /// e InvalidOperationException (bodega eliminada) se capturan y devuelven Result.Failure.
        /// Entradas: Nombre en blanco, capacidad -1, o bodega eliminada.
        /// Aserciones: Result.IsFailure con ErrorKind.Validation y sin llamar SaveChangesAsync.
        /// </summary>
        [Theory(DisplayName = "5. Invariantes de dominio al actualizar bodega retornan Failure")]
        [InlineData("", "Bogotá", 10, false)]
        [InlineData("Bodega", " ", 10, false)]
        [InlineData("Bodega", "Bogotá", -5, false)]
        [InlineData("Bodega Nueva", "Bogotá", 10, true)]
        public async Task Handle_DomainInvariantViolations_ReturnsFailure(
            string name, string location, int capacity, bool deleted)
        {
            var warehouse = new Warehouse("Bodega", "Bogotá", 10, WarehouseType.Marketplace, null);
            if (deleted)
            {
                warehouse.Delete();
            }

            _warehouseRepoMock.Setup(r => r.GetByIdAsync(warehouse.Id, It.IsAny<CancellationToken>()))
                .ReturnsAsync(warehouse);

            var result = await CreateHandler().Handle(
                new UpdateWarehouseCommand(warehouse.Id, name, location, capacity, true, Guid.NewGuid(), UserRole.Administrator),
                CancellationToken.None);

            Assert.True(result.IsFailure);
            Assert.Equal(ErrorKind.Validation, result.ErrorKind);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }
    }
}
