using System;
using System.Diagnostics.CodeAnalysis;
using System.Security.Claims;
using Microsoft.AspNetCore.Mvc;
using Zentric.Api.Security;
using Zentric.Application.Common.Messaging;
using Zentric.Domain.Users.Enums;

namespace Zentric.Api.Controllers
{
    [ApiController]
    public abstract class ApiControllerBase : ControllerBase
    {
        private IMediator? _mediator;
        protected IMediator Mediator => _mediator ??= HttpContext.RequestServices.GetRequiredService<IMediator>();

        /// <summary>
        /// 401 uniforme para peticiones sin identidad válida.
        /// </summary>
        protected UnauthorizedObjectResult MissingIdentity() =>
            Unauthorized(new ProblemDetails { Detail = "Missing or invalid bearer token." });

        protected bool TryGetUserId(
            ICurrentUserAccessor currentUser,
            out Guid userId,
            [NotNullWhen(false)] out IActionResult? errorResult)
        {
            var id = currentUser.UserId;
            if (id is null)
            {
                userId = Guid.Empty;
                errorResult = MissingIdentity();
                return false;
            }

            userId = id.Value;
            errorResult = null;
            return true;
        }

        protected bool TryGetUserIdentity(
            ICurrentUserAccessor currentUser,
            ClaimsPrincipal? user,
            out Guid userId,
            out UserRole role,
            [NotNullWhen(false)] out IActionResult? errorResult)
        {
            var id = currentUser.UserId;
            var parsedRole = user?.GetUserRole();
            if (id is null || parsedRole is null)
            {
                userId = Guid.Empty;
                role = default;
                errorResult = MissingIdentity();
                return false;
            }

            userId = id.Value;
            role = parsedRole.Value;
            errorResult = null;
            return true;
        }

        protected bool TryParseQueryEnum<TEnum>(
            string? rawValue,
            string entityLabel,
            out TEnum? parsed,
            [NotNullWhen(false)] out IActionResult? errorResult)
            where TEnum : struct, Enum
        {
            parsed = null;
            errorResult = null;

            if (string.IsNullOrWhiteSpace(rawValue))
            {
                return true;
            }

            if (!Enum.TryParse<TEnum>(rawValue, ignoreCase: true, out var value)
                || !Enum.IsDefined(value))
            {
                errorResult = BadRequest(new ProblemDetails
                {
                    Detail = $"'{rawValue}' is not a valid {entityLabel} status. Valid values: {string.Join(", ", Enum.GetNames<TEnum>())}."
                });
                return false;
            }

            parsed = value;
            return true;
        }

        // No hay HandleResult aqui a proposito. Existio hasta el 2026-10-01 y era codigo muerto:
        // ningun controlador lo usaba, los 27 fallos de la capa de presentacion pasan por
        // ResultMapping.ToProblem(). Ademas estaba mal: leia result.IsSuccess pero ignoraba
        // result.ErrorKind y devolvia siempre 400, asi que un NotFound que hubiera pasado por ahi
        // habria respondido 400 en vez de 404, rompiendo el contrato de identidad. Se elimino para que
        // no vuelva a temptar a quien lo use creyendo que es la via correcta.
    }
}
