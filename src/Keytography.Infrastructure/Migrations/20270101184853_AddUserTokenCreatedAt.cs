using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Keytography.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddUserTokenCreatedAt : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_UserTokens_UserId",
                table: "UserTokens");

            migrationBuilder.AddColumn<long>(
                name: "CreatedAt",
                table: "UserTokens",
                type: "INTEGER",
                nullable: false,
                defaultValue: 0L);

            // Linhas antigas nao tem data de emissao: deriva-se de ExpiresAt menos o prazo da finalidade (verificacao 24 h,
            // redefinicao 1 h), em ticks UTC (segundos desde 0001-01-01 x 10^7). Sem isto o teto por hora nao as veria.
            migrationBuilder.Sql(
                "UPDATE \"UserTokens\" SET \"CreatedAt\" = " +
                "(CAST(strftime('%s', \"ExpiresAt\") AS INTEGER) + 62135596800 - " +
                "CASE \"Purpose\" WHEN 0 THEN 86400 ELSE 3600 END) * 10000000;");

            migrationBuilder.CreateIndex(
                name: "IX_UserTokens_UserId_Purpose_CreatedAt",
                table: "UserTokens",
                columns: new[] { "UserId", "Purpose", "CreatedAt" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_UserTokens_UserId_Purpose_CreatedAt",
                table: "UserTokens");

            migrationBuilder.DropColumn(
                name: "CreatedAt",
                table: "UserTokens");

            migrationBuilder.CreateIndex(
                name: "IX_UserTokens_UserId",
                table: "UserTokens",
                column: "UserId");
        }
    }
}
