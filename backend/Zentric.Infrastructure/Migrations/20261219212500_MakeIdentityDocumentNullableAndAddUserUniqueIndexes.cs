using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Zentric.Infrastructure.Persistence;

#nullable disable

namespace Zentric.Infrastructure.Migrations
{
    [DbContext(typeof(ZentricDbContext))]
    [Migration("20261219212500_MakeIdentityDocumentNullableAndAddUserUniqueIndexes")]
    public partial class MakeIdentityDocumentNullableAndAddUserUniqueIndexes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<string>(
                name: "IdentityDocument",
                table: "Users",
                type: "text",
                nullable: true,
                oldClrType: typeof(string),
                oldType: "text");

            migrationBuilder.CreateIndex(
                name: "IX_Users_Email",
                table: "Users",
                column: "Email",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Users_IdentityDocument",
                table: "Users",
                column: "IdentityDocument",
                unique: true,
                filter: "\"IdentityDocument\" IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Keep the validation and schema changes in the same transaction while
            // preventing concurrent writes from introducing incompatible rows.
            migrationBuilder.Sql("LOCK TABLE \"Users\" IN ACCESS EXCLUSIVE MODE;");
            var whiteSpace = string.Join(" || ", Enumerable.Range(1, char.MaxValue)
                .Where(code => char.IsWhiteSpace((char)code)).Select(code => $"chr({code})"));
            var digits = string.Join(" || ", Enumerable.Range(1, char.MaxValue)
                .Where(code => char.IsDigit((char)code)).Select(code => $"chr({code})"));
            migrationBuilder.Sql(
                $$"""
                DO $$
                BEGIN
                    IF EXISTS (
                        SELECT 1 FROM "Users"
                        WHERE "IdentityDocument" IS NULL
                           OR length(btrim("IdentityDocument", {{whiteSpace}})) = 0
                           OR "FirstName" IS NULL OR "LastName" IS NULL
                           OR length(btrim("FirstName", {{whiteSpace}})) + length(regexp_replace(btrim("FirstName", {{whiteSpace}}), U&'[^\+010000-\+10FFFF]', '', 'g')) NOT BETWEEN 2 AND 80
                           OR length(btrim("LastName", {{whiteSpace}})) + length(regexp_replace(btrim("LastName", {{whiteSpace}}), U&'[^\+010000-\+10FFFF]', '', 'g')) NOT BETWEEN 2 AND 80
                           OR length(translate("FirstName", {{digits}}, '')) <> length("FirstName")
                           OR length(translate("LastName", {{digits}}, '')) <> length("LastName")
                    ) THEN
                        RAISE EXCEPTION 'Cannot revert: user data is incompatible with the previous application.';
                    END IF;
                END $$;
                """);

            migrationBuilder.DropIndex(
                name: "IX_Users_IdentityDocument",
                table: "Users");

            migrationBuilder.DropIndex(
                name: "IX_Users_Email",
                table: "Users");

            migrationBuilder.AlterColumn<string>(
                name: "IdentityDocument",
                table: "Users",
                type: "text",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "text",
                oldNullable: true);
        }
    }
}
