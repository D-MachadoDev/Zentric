using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Testcontainers.PostgreSql;
using Zentric.Infrastructure.Persistence;

namespace Zentric.Tests.Infrastructure;

public sealed class OrderCancellationMigrationTests
{
    private const string Previous = "20261219212500_MakeIdentityDocumentNullableAndAddUserUniqueIndexes";
    private const string Current = "20261219220000_AddOrderCancellationDetails";

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Migration_preserves_history_and_rejects_destructive_rollback(bool hasData)
    {
        await using var postgres = new PostgreSqlBuilder("postgres:16.15-alpine").Build();
        await postgres.StartAsync();
        await using var db = new ZentricDbContext(new DbContextOptionsBuilder<ZentricDbContext>().UseNpgsql(postgres.GetConnectionString()).Options);
        await using var connection = new NpgsqlConnection(postgres.GetConnectionString());
        await connection.OpenAsync();
        var migrator = db.GetService<IMigrator>();
        await migrator.MigrateAsync(Previous);
        await using (var setup = new NpgsqlCommand("""
            INSERT INTO "CustomerOrders" ("Id", "BuyerId", "Status", "CreatedAt", "UpdatedAt")
            VALUES ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 0, now(), now());
            """, connection)) await setup.ExecuteNonQueryAsync();
        await migrator.MigrateAsync(Current);
        await using (var check = new NpgsqlCommand("SELECT \"CancellationCause\" IS NULL AND \"CancellationReason\" IS NULL FROM \"CustomerOrders\"", connection))
            Assert.Equal(true, await check.ExecuteScalarAsync());
        if (hasData)
        {
            await using var update = new NpgsqlCommand("UPDATE \"CustomerOrders\" SET \"CancellationReason\" = 'synthetic'", connection);
            await update.ExecuteNonQueryAsync();
            await Assert.ThrowsAsync<PostgresException>(() => migrator.MigrateAsync(Previous));
            await using var check = new NpgsqlCommand("SELECT \"CancellationReason\" FROM \"CustomerOrders\"", connection);
            Assert.Equal("synthetic", await check.ExecuteScalarAsync());
        }
        else
        {
            await migrator.MigrateAsync(Previous);
            await using var check = new NpgsqlCommand("SELECT count(*) FROM \"CustomerOrders\"", connection);
            Assert.Equal(1L, await check.ExecuteScalarAsync());
        }
    }
}
