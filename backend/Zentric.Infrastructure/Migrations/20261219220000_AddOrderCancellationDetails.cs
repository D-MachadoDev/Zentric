using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Zentric.Infrastructure.Persistence;

#nullable disable
namespace Zentric.Infrastructure.Migrations;

[DbContext(typeof(ZentricDbContext))]
[Migration("20261219220000_AddOrderCancellationDetails")]
public partial class AddOrderCancellationDetails : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<int>(name: "CancellationCause", table: "CustomerOrders", type: "integer", nullable: true);
        migrationBuilder.AddColumn<string>(name: "CancellationReason", table: "CustomerOrders", type: "text", nullable: true);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("LOCK TABLE \"CustomerOrders\" IN ACCESS EXCLUSIVE MODE;");
        migrationBuilder.Sql("""
            DO $$ BEGIN
                IF EXISTS (SELECT 1 FROM "CustomerOrders" WHERE "CancellationCause" IS NOT NULL OR "CancellationReason" IS NOT NULL) THEN
                    RAISE EXCEPTION 'Cannot revert: order cancellation details would be lost.';
                END IF;
            END $$;
            """);
        migrationBuilder.DropColumn(name: "CancellationCause", table: "CustomerOrders");
        migrationBuilder.DropColumn(name: "CancellationReason", table: "CustomerOrders");
    }
}
