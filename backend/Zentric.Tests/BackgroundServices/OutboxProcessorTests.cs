using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Moq;
using Xunit;
using Zentric.Infrastructure.BackgroundServices;
using Zentric.Infrastructure.Persistence;
using Zentric.Infrastructure.Persistence.Models;

namespace Zentric.Tests.BackgroundServices
{
    /// <summary>
    /// Pruebas unitarias para OutboxProcessor: marcado de mensajes pendientes y tolerancia a fallos de bucle.
    /// </summary>
    public sealed class OutboxProcessorTests
    {
        /// <summary>
        /// Objetivo: Verificar que OutboxProcessor procese mensajes pendientes (ProcessedAt == null) y preserve los ya procesados.
        /// Entradas: Dos mensajes pendientes y uno ya procesado en ZentricDbContext InMemory.
        /// Aserciones: Los mensajes pendientes quedan con ProcessedAt asignado y el ya procesado conserva su timestamp original.
        /// </summary>
        [Fact(DisplayName = "1. OutboxProcessor: Procesa mensajes pendientes y conserva mensajes ya procesados")]
        public async Task ExecuteAsync_PendingMessages_MarksThemAsProcessed()
        {
            var dbName = $"OutboxProcessor_{Guid.NewGuid()}";
            var options = new DbContextOptionsBuilder<ZentricDbContext>()
                .UseInMemoryDatabase(dbName)
                .Options;

            var alreadyProcessedAt = DateTime.UtcNow.AddMinutes(-30);
            var pendingId1 = Guid.NewGuid();
            var pendingId2 = Guid.NewGuid();
            var completedId = Guid.NewGuid();

            await using (var seedDb = new ZentricDbContext(options))
            {
                seedDb.OutboxMessages.AddRange(
                    new OutboxMessageDbModel
                    {
                        Id = pendingId1,
                        EventType = "OrderCreated",
                        Payload = "{}",
                        OccurredAt = DateTime.UtcNow.AddMinutes(-2)
                    },
                    new OutboxMessageDbModel
                    {
                        Id = pendingId2,
                        EventType = "OrderPaid",
                        Payload = "{}",
                        OccurredAt = DateTime.UtcNow.AddMinutes(-1)
                    },
                    new OutboxMessageDbModel
                    {
                        Id = completedId,
                        EventType = "AlreadyDone",
                        Payload = "{}",
                        OccurredAt = DateTime.UtcNow.AddMinutes(-40),
                        ProcessedAt = alreadyProcessedAt
                    });
                await seedDb.SaveChangesAsync();
            }

            var services = new ServiceCollection();
            services.AddScoped(_ => new ZentricDbContext(options));
            using var provider = services.BuildServiceProvider();
            var loggerMock = new Mock<ILogger<OutboxProcessor>>();

            using var processor = new OutboxProcessor(provider, loggerMock.Object);
            using var cts = new CancellationTokenSource();

            await processor.StartAsync(cts.Token);

            // Esperar a que la primera iteración complete SaveChangesAsync antes de entrar al delay de 5s.
            for (var i = 0; i < 40; i++)
            {
                await using var checkDb = new ZentricDbContext(options);
                var countProcessed = await checkDb.OutboxMessages.CountAsync(m => m.ProcessedAt != null);
                if (countProcessed == 3)
                {
                    break;
                }
                await Task.Delay(25);
            }

            cts.Cancel();
            await processor.StopAsync(CancellationToken.None);

            await using var verifyDb = new ZentricDbContext(options);
            var msgs = await verifyDb.OutboxMessages.ToDictionaryAsync(m => m.Id);
            Assert.NotNull(msgs[pendingId1].ProcessedAt);
            Assert.NotNull(msgs[pendingId2].ProcessedAt);
            Assert.Equal(alreadyProcessedAt, msgs[completedId].ProcessedAt);
        }

        /// <summary>
        /// Objetivo: Verificar que OutboxProcessor registre el error en logs si falla la resolución del DbContext sin propagar excepción no controlada.
        /// Entradas: ServiceProvider sin ZentricDbContext registrado y cancelación rápida.
        /// Aserciones: El servicio registra LogError y se detiene limpiamente al cancelar.
        /// </summary>
        [Fact(DisplayName = "2. OutboxProcessor: Error en el ciclo de lectura registra LogError y detiene limpiamente al cancelar")]
        public async Task ExecuteAsync_WhenScopeFails_LogsErrorAndStopsOnCancel()
        {
            var services = new ServiceCollection();
            using var provider = services.BuildServiceProvider();
            var loggerMock = new Mock<ILogger<OutboxProcessor>>();

            using var processor = new OutboxProcessor(provider, loggerMock.Object);
            using var cts = new CancellationTokenSource();

            await processor.StartAsync(cts.Token);
            await Task.Delay(50);
            cts.Cancel();
            await processor.StopAsync(CancellationToken.None);

            loggerMock.Verify(
                l => l.Log(
                    LogLevel.Error,
                    It.IsAny<EventId>(),
                    It.IsAny<It.IsAnyType>(),
                    It.IsAny<Exception>(),
                    It.IsAny<Func<It.IsAnyType, Exception?, string>>()),
                Times.AtLeastOnce);
        }
    }
}
