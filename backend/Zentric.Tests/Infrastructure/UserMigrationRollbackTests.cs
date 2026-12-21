using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Testcontainers.PostgreSql;
using Zentric.Domain.Users.ValueObjects;
using Zentric.Infrastructure.Persistence;

namespace Zentric.Tests.Infrastructure;

public sealed class UserMigrationRollbackTests
{
    private const string Current = "20261219212500_MakeIdentityDocumentNullableAndAddUserUniqueIndexes";
    private const string Previous = "20261123214730_AddPasswordResetTokens";

    [Theory]
    [InlineData(null, "Ana", "Perez")]
    [InlineData("123", "buyer", "")]
    [InlineData("123", "Ana", "Pérez2")]
    [InlineData("123", "A", "Perez")]
    [InlineData("   ", "Ana", "Perez")]
    [InlineData("123", "Ana", "\u0661Perez")]
    [InlineData("123", "Ana", "\u00a0\u00a0")]
    [InlineData("123", "Ana", "\u00a0A\u00a0")]
    [InlineData("123", "Ana", "١٢")]
    public async Task Rollback_rejects_incompatible_rows_without_changing_schema(string? document, string first, string last)
    {
        await using var postgres = new PostgreSqlBuilder("postgres:16.15-alpine").Build();
        await postgres.StartAsync();
        await using var connection = new NpgsqlConnection(postgres.GetConnectionString());
        await connection.OpenAsync();
        await using var context = CreateContext(postgres.GetConnectionString());
        await PrepareAsync(connection, context, document, first, last);
        var error = await Assert.ThrowsAsync<PostgresException>(() => context.GetService<IMigrator>().MigrateAsync(Previous));
        Assert.Equal("P0001", error.SqlState);
        await using (var row = new NpgsqlCommand("SELECT \"IdentityDocument\", \"FirstName\", \"LastName\" FROM \"Users\"", connection))
        await using (var reader = await row.ExecuteReaderAsync())
        {
            Assert.True(await reader.ReadAsync());
            Assert.Equal(document, reader.IsDBNull(0) ? null : reader.GetString(0));
            Assert.Equal(first, reader.GetString(1));
            Assert.Equal(last, reader.GetString(2));
            Assert.False(await reader.ReadAsync());
        }
        Assert.Equal(context.Database.GetMigrations().LongCount(id => string.CompareOrdinal(id, Current) <= 0), await ScalarAsync<long>(connection, "SELECT count(*) FROM \"__EFMigrationsHistory\""));
        Assert.Equal(2L, await ScalarAsync<long>(connection, "SELECT count(*) FROM pg_indexes WHERE tablename = 'Users' AND indexname IN ('IX_Users_Email', 'IX_Users_IdentityDocument')"));
        Assert.Equal("YES", await ScalarAsync<string>(connection, "SELECT is_nullable FROM information_schema.columns WHERE table_name = 'Users' AND column_name = 'IdentityDocument'"));
    }

    [Theory]
    [InlineData("Ana", "Perez")]
    [InlineData("José", "Muñoz")]
    [InlineData("\u00a0José\u00a0", "Muñoz")]
    [InlineData("😀", "Muñoz")]
    public async Task Rollback_accepts_compatible_row_and_old_constructor_reads_it(string first, string last)
    {
        await using var postgres = new PostgreSqlBuilder("postgres:16.15-alpine").Build();
        await postgres.StartAsync();
        await using var connection = new NpgsqlConnection(postgres.GetConnectionString());
        await connection.OpenAsync();
        await using var context = CreateContext(postgres.GetConnectionString());
        await PrepareAsync(connection, context, "123", first, last);
        await context.GetService<IMigrator>().MigrateAsync(Previous);
        Assert.Equal(context.Database.GetMigrations().LongCount(id => string.CompareOrdinal(id, Current) <= 0) - 1, await ScalarAsync<long>(connection, "SELECT count(*) FROM \"__EFMigrationsHistory\""));
        Assert.Equal("NO", await ScalarAsync<string>(connection, "SELECT is_nullable FROM information_schema.columns WHERE table_name = 'Users' AND column_name = 'IdentityDocument'"));
        await using var command = new NpgsqlCommand("SELECT \"FirstName\", \"LastName\" FROM \"Users\"", connection);
        await using var reader = await command.ExecuteReaderAsync();
        Assert.True(await reader.ReadAsync());
        Assert.Equal(new FullName(first, last).Value, new FullName(reader.GetString(0), reader.GetString(1)).Value);
    }

    private static ZentricDbContext CreateContext(string connectionString) => new(new DbContextOptionsBuilder<ZentricDbContext>().UseNpgsql(connectionString).Options);

    private static async Task PrepareAsync(NpgsqlConnection connection, ZentricDbContext context, string? document, string first, string last)
    {
        const string sql = """
            CREATE TABLE "Users" ("IdentityDocument" text NULL, "FirstName" text NOT NULL, "LastName" text NOT NULL, "Email" text NOT NULL);
            CREATE UNIQUE INDEX "IX_Users_Email" ON "Users" ("Email");
            CREATE UNIQUE INDEX "IX_Users_IdentityDocument" ON "Users" ("IdentityDocument") WHERE "IdentityDocument" IS NOT NULL;
            CREATE TABLE "__EFMigrationsHistory" ("MigrationId" varchar(150) PRIMARY KEY, "ProductVersion" varchar(32) NOT NULL);
            INSERT INTO "Users" VALUES (@document, @first, @last, 'test@example.invalid');
            """;
        await using var command = new NpgsqlCommand(sql, connection);
        command.Parameters.AddWithValue("document", NpgsqlTypes.NpgsqlDbType.Text, (object?)document ?? DBNull.Value);
        command.Parameters.AddWithValue("first", first);
        command.Parameters.AddWithValue("last", last);
        await command.ExecuteNonQueryAsync();
        foreach (var migration in context.Database.GetMigrations().Where(id => string.CompareOrdinal(id, Current) <= 0))
        {
            await using var history = new NpgsqlCommand("INSERT INTO \"__EFMigrationsHistory\" VALUES (@id, '10.0.0')", connection);
            history.Parameters.AddWithValue("id", migration);
            await history.ExecuteNonQueryAsync();
        }
    }

    private static async Task<T> ScalarAsync<T>(NpgsqlConnection connection, string sql)
    {
        await using var command = new NpgsqlCommand(sql, connection);
        return (T)(await command.ExecuteScalarAsync())!;
    }
}
