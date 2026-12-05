using System;
using System.Collections.Generic;
using System.Data;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Zentric.Api.Contracts;
using Zentric.Api.Security;
using Zentric.Domain.Billing.Enums;
using Zentric.Domain.Users;
using Zentric.Infrastructure.Persistence;
using Zentric.Infrastructure.Persistence.Mappers;
using Zentric.Infrastructure.Persistence.Models;

namespace Zentric.Api.Controllers
{
    /// <summary>
    /// Gestión de saldos comerciales, balance liquidado, retiros y cuentas bancarias del vendedor.
    /// </summary>
    [ApiController]
    [Route("api/seller/payouts")]
    [Tags("Seller Payouts")]
    [Produces("application/json")]
    public class SellerPayoutsController : ApiControllerBase
    {
        private readonly ZentricDbContext _dbContext;
        private readonly ICurrentUserAccessor _currentUser;

        public SellerPayoutsController(ZentricDbContext dbContext, ICurrentUserAccessor currentUser)
        {
            _dbContext = dbContext ?? throw new ArgumentNullException(nameof(dbContext));
            _currentUser = currentUser ?? throw new ArgumentNullException(nameof(currentUser));
        }

        /// <summary>
        /// Obtiene el resumen financiero del vendedor: balance disponible (crédito a favor), total liquidado y saldo pendiente.
        /// </summary>
        /// <response code="200">Resumen financiero y cuenta bancaria configurada.</response>
        /// <response code="401">No autenticado o token inválido.</response>
        /// <response code="403">No autorizado: requiere rol Vendedor.</response>
        [HttpGet("summary")]
        [Authorize(Policy = AuthorizationPolicies.ProductManagement)]
        [ProducesResponseType(typeof(SellerPayoutSummaryDto), StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
        public async Task<IActionResult> GetSummary(CancellationToken cancellationToken)
        {
            if (!TryGetUserId(_currentUser, out var userId, out var error)) return error;

            var bankDb = await _dbContext.SellerBankAccounts
                .AsNoTracking()
                .FirstOrDefaultAsync(b => b.SellerId == userId, cancellationToken);

            var (totalSettled, _, pendingOrdersCredit, availableBalance) =
                await ComputePayoutBalancesAsync(userId, cancellationToken);

            var bankDto = bankDb != null ? MapBankAccountDto(bankDb) : null;

            return Ok(new SellerPayoutSummaryDto(
                availableBalance,
                pendingOrdersCredit,
                totalSettled,
                "COP",
                bankDto));
        }

        /// <summary>
        /// Obtiene el historial de solicitudes de retiro y pagos del vendedor autenticado.
        /// </summary>
        /// <response code="200">Listado de transacciones de retiro.</response>
        /// <response code="401">No autenticado o token inválido.</response>
        /// <response code="403">No autorizado: requiere rol Vendedor.</response>
        [HttpGet("history")]
        [Authorize(Policy = AuthorizationPolicies.ProductManagement)]
        [ProducesResponseType(typeof(IReadOnlyList<SellerPayoutDto>), StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
        public async Task<IActionResult> GetHistory(CancellationToken cancellationToken)
        {
            if (!TryGetUserId(_currentUser, out var userId, out var error)) return error;

            var payouts = await _dbContext.SellerPayouts
                .AsNoTracking()
                .Where(p => p.SellerId == userId)
                .OrderByDescending(p => p.RequestedAt)
                .ToListAsync(cancellationToken);

            var list = payouts.Select(MapPayoutDto).ToList();
            return Ok(list);
        }

        /// <summary>
        /// Solicita un retiro o transferencia de fondos del saldo disponible del vendedor.
        /// </summary>
        /// <param name="request">Monto y moneda solicitados.</param>
        /// <param name="cancellationToken">Token de cancelación.</param>
        /// <response code="200">Solicitud de retiro registrada exitosamente.</response>
        /// <response code="400">Monto inválido o excede el saldo disponible.</response>
        /// <response code="401">No autenticado o token inválido.</response>
        /// <response code="403">No autorizado: requiere rol Vendedor.</response>
        [HttpPost("request")]
        [Authorize(Policy = AuthorizationPolicies.ProductManagement)]
        [ProducesResponseType(typeof(SellerPayoutDto), StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
        public async Task<IActionResult> RequestPayout([FromBody] RequestPayoutRequest request, CancellationToken cancellationToken)
        {
            if (!TryGetUserId(_currentUser, out var userId, out var error)) return error;

            if (request.Amount <= 0)
            {
                return BadRequest(new ProblemDetails { Detail = "El monto a retirar debe ser mayor a cero." });
            }

            const int maxAttempts = 3;
            var useSerializableTx = _dbContext.Database.IsRelational()
                && _dbContext.Database.CurrentTransaction is null;

            for (var attempt = 1; attempt <= maxAttempts; attempt++)
            {
                Microsoft.EntityFrameworkCore.Storage.IDbContextTransaction? tx = null;
                try
                {
                    if (useSerializableTx)
                    {
                        tx = await _dbContext.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
                    }

                    var (_, _, _, availableBalance) = await ComputePayoutBalancesAsync(userId, cancellationToken);

                    if (request.Amount > availableBalance)
                    {
                        return BadRequest(new ProblemDetails
                        {
                            Detail = $"El monto solicitado ({request.Amount:N0} COP) excede tu saldo disponible ({availableBalance:N0} COP)."
                        });
                    }

                    var bankDb = await _dbContext.SellerBankAccounts
                        .AsNoTracking()
                        .FirstOrDefaultAsync(b => b.SellerId == userId, cancellationToken);

                    var bankSummary = bankDb != null
                        ? $"{bankDb.BankName} - {bankDb.AccountType} (terminada en {bankDb.AccountNumber[^Math.Min(4, bankDb.AccountNumber.Length)..].Trim()})"
                        : "Bancolombia - Cuenta comercial predeterminada";

                    var payoutDomain = new SellerPayout(
                        userId,
                        request.Amount,
                        bankSummary,
                        currency: request.Currency ?? "COP");

                    var payoutDb = SellerPayoutMapper.ToDbModel(payoutDomain);
                    await _dbContext.SellerPayouts.AddAsync(payoutDb, cancellationToken);
                    await _dbContext.SaveChangesAsync(cancellationToken);

                    if (tx != null)
                    {
                        await tx.CommitAsync(cancellationToken);
                    }

                    return Ok(MapPayoutDto(payoutDb));
                }
                catch (Exception ex) when (useSerializableTx && IsSerializationFailure(ex))
                {
                    _dbContext.ChangeTracker.Clear();

                    if (attempt == maxAttempts)
                    {
                        return Conflict(new ProblemDetails
                        {
                            Status = StatusCodes.Status409Conflict,
                            Detail = "Conflicto de concurrencia al procesar el retiro. Intenta nuevamente."
                        });
                    }
                }
                finally
                {
                    if (tx != null)
                    {
                        await tx.DisposeAsync();
                    }
                }
            }

            return Conflict(new ProblemDetails
            {
                Status = StatusCodes.Status409Conflict,
                Detail = "Conflicto de concurrencia al procesar el retiro. Intenta nuevamente."
            });
        }

        /// <summary>
        /// Guarda o actualiza la cuenta bancaria de dispersión del vendedor.
        /// </summary>
        /// <param name="request">Datos bancarios nacionales.</param>
        /// <param name="cancellationToken">Token de cancelación.</param>
        /// <response code="200">Cuenta bancaria guardada y vinculada exitosamente.</response>
        /// <response code="400">Datos bancarios incompletos o inválidos.</response>
        /// <response code="401">No autenticado o token inválido.</response>
        /// <response code="403">No autorizado: requiere rol Vendedor.</response>
        [HttpPut("bank-account")]
        [Authorize(Policy = AuthorizationPolicies.ProductManagement)]
        [ProducesResponseType(typeof(SellerBankAccountDto), StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
        public async Task<IActionResult> SaveBankAccount([FromBody] SaveSellerBankAccountRequest request, CancellationToken cancellationToken)
        {
            if (!TryGetUserId(_currentUser, out var userId, out var error)) return error;

            if (string.IsNullOrWhiteSpace(request.BankName) ||
                string.IsNullOrWhiteSpace(request.AccountType) ||
                string.IsNullOrWhiteSpace(request.AccountNumber) ||
                string.IsNullOrWhiteSpace(request.AccountHolderName) ||
                string.IsNullOrWhiteSpace(request.DocumentNumber))
            {
                return BadRequest(new ProblemDetails { Detail = "Todos los campos de la cuenta bancaria son obligatorios." });
            }

            var bankDb = await _dbContext.SellerBankAccounts
                .FirstOrDefaultAsync(b => b.SellerId == userId, cancellationToken);

            if (bankDb != null)
            {
                bankDb.BankName = request.BankName.Trim();
                bankDb.AccountType = request.AccountType.Trim();
                bankDb.AccountNumber = request.AccountNumber.Trim();
                bankDb.AccountHolderName = request.AccountHolderName.Trim();
                bankDb.DocumentNumber = request.DocumentNumber.Trim();
                bankDb.UpdatedAt = DateTime.UtcNow;
            }
            else
            {
                var domainAccount = new SellerBankAccount(
                    userId,
                    request.BankName,
                    request.AccountType,
                    request.AccountNumber,
                    request.AccountHolderName,
                    request.DocumentNumber);

                bankDb = SellerBankAccountMapper.ToDbModel(domainAccount);
                await _dbContext.SellerBankAccounts.AddAsync(bankDb, cancellationToken);
            }

            await _dbContext.SaveChangesAsync(cancellationToken);

            return Ok(MapBankAccountDto(bankDb));
        }

        private async Task<(decimal TotalSettled, decimal ActivePayouts, decimal PendingOrdersCredit, decimal AvailableBalance)> ComputePayoutBalancesAsync(
            Guid sellerId,
            CancellationToken cancellationToken)
        {
            var invoices = await _dbContext.Invoices
                .AsNoTracking()
                .Where(i => i.VendorId == sellerId && i.Type == InvoiceType.VendorDetail && i.Status == InvoiceStatus.Issued)
                .ToListAsync(cancellationToken);

            var totalSettled = invoices.Sum(i => i.TotalAmount.Amount);

            var payouts = await _dbContext.SellerPayouts
                .AsNoTracking()
                .Where(p => p.SellerId == sellerId)
                .ToListAsync(cancellationToken);

            var activePayouts = payouts
                .Where(p => !string.Equals(p.Status, "Rejected", StringComparison.OrdinalIgnoreCase))
                .Sum(p => p.Amount);

            var pendingOrdersCredit = payouts
                .Where(p => string.Equals(p.Status, "Pending", StringComparison.OrdinalIgnoreCase))
                .Sum(p => p.Amount);

            var availableBalance = Math.Max(0m, totalSettled - activePayouts);
            return (totalSettled, activePayouts, pendingOrdersCredit, availableBalance);
        }

        private static SellerBankAccountDto MapBankAccountDto(SellerBankAccountDbModel bankDb) =>
            new(
                bankDb.Id,
                bankDb.BankName,
                bankDb.AccountType,
                bankDb.AccountNumber,
                bankDb.AccountHolderName,
                bankDb.DocumentNumber,
                bankDb.UpdatedAt);

        private static SellerPayoutDto MapPayoutDto(SellerPayoutDbModel payoutDb) =>
            new(
                payoutDb.Id,
                payoutDb.Amount,
                payoutDb.Currency,
                payoutDb.Status,
                payoutDb.BankSummary,
                payoutDb.RequestedAt,
                payoutDb.ProcessedAt,
                payoutDb.ReferenceNumber);

        private static bool IsSerializationFailure(Exception exception)
        {
            for (Exception? current = exception; current != null; current = current.InnerException)
            {
                if (current is PostgresException pgEx && pgEx.SqlState == PostgresErrorCodes.SerializationFailure)
                {
                    return true;
                }
            }
            return false;
        }
    }
}
