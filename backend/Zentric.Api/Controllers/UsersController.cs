using Zentric.Application.Common.Messaging;
using Zentric.Application.Common.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Zentric.Api.Security;
using Zentric.Application.Users.Commands;
using Zentric.Application.Users.Queries;
using Zentric.Domain.Users;
using Zentric.Domain.Users.Enums;

using Zentric.Api.Contracts;

namespace Zentric.Api.Controllers
{
    /// <summary>
    /// Gestión de usuarios, participantes del marketplace y asignación de roles operativos.
    /// </summary>
    [ApiController]
    [Route("api/[controller]")]
    // Los listados de usuario exponen PII (documento de identidad y correo), asi que
    // quedan reservados al Administrador. El Supervisor no los lee porque su rol
    // operativo no incluye datos personales. Cada usuario consulta su identidad en GET /auth/me.
    [Tags("1. Usuarios y Roles")]
    [Produces("application/json")]
    public class UsersController : ApiControllerBase
    {
        private readonly IMediator _mediator;
        private readonly ICurrentUserAccessor _currentUser;

        public UsersController(IMediator mediator, ICurrentUserAccessor currentUser)
        {
            _mediator = mediator;
            _currentUser = currentUser;
        }

        /// <summary>
        /// Registra un nuevo usuario en la plataforma Zentric.
        /// </summary>
        /// <remarks>
        /// <para>
        /// Auto-registro permitido unicamente para Compradores (Buyer) sin token previo.
        /// Cualquier otro rol requiere token de Administrador.
        /// </para>
        /// <para>
        /// <b>Cualquier otro rol</b>: exige token de Administrador. Los vendedores
        /// no pueden auto-registrarse; son
        /// incorporados por el Administrador", y la Matriz de Responsabilidades
        /// asigna "Registro Vendedores" solo al Admin. Extenderlo a
        /// Supervisor y LogisticsOperator es la lectura coherente de "ningun
        /// participante administrara informacion fuera de su rol" .
        /// </para>
        /// </remarks>
        /// <param name="command">Datos de creación del usuario. La contraseña viaja en texto y el hash lo calcula el servidor.</param>
        /// <response code="200">Usuario registrado con éxito. Retorna el identificador único (Guid) generado.</response>
        /// <response code="400">Error de validación (RFC 7807 ProblemDetails).</response>
        /// <response code="403">Rol distinto de Buyer sin token o sin rol de Administrador.</response>
        /// <response code="409">Correo o documento duplicado (RFC 7807 ProblemDetails).</response>
        [HttpPost]
        [AllowAnonymous]
        [ProducesResponseType(typeof(Guid), StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
        public async Task<IActionResult> CreateUser([FromBody] CreateUserCommand command)
        {
            // La unica excepcion a es el auto-registro del comprador.
            if (command.Role != UserRole.Buyer && !IsAdministrator())
            {
                return Problem(
                    statusCode: StatusCodes.Status403Forbidden,
                    title: "Only an administrator can register this role",
                    detail: $"Los vendedores no pueden auto-registrarse. El rol '{command.Role}' solo puede ser creado por un Administrador.");
            }

            var result = await _mediator.Send(command);
            if (result.IsFailure) return result.ToProblem();
            return Ok(result.Value);
        }

        private bool IsAdministrator()
        {
            return User.Identity?.IsAuthenticated == true
                && User.IsInRole(UserRole.Administrator.ToString());
        }

        /// <summary>
        /// Obtiene la lista de usuarios registrados, con filtro opcional por rol.
        /// </summary>
        /// <remarks>
        /// Permite al Administrador consultar todos los usuarios del sistema o filtrar por roles específicos como Vendor o Buyer.
        /// </remarks>
        /// <param name="role">Filtro opcional por rol de usuario (Buyer, Vendor, Admin, LogisticsOperator, Supervisor).</param>
        /// <param name="page">Página (1-based).</param>
        /// <param name="size">Tamaño de página.</param>
        /// <response code="200">Lista de usuarios obtenida exitosamente.</response>
        [HttpGet]
        [Authorize(Policy = AuthorizationPolicies.UserAdministration)]
        [ProducesResponseType(typeof(PagedResult<UserDto>), StatusCodes.Status200OK)]
        public async Task<IActionResult> GetUsers([FromQuery] UserRole? role = null, [FromQuery] int page = 1, [FromQuery] int size = 20)
        {
            var result = await _mediator.Send(new GetUsersQuery(role, page - 1, size));
            if (result.IsFailure) return result.ToProblem();
            return Ok(result.Value);
        }

        /// <summary>
        /// Obtiene el detalle de un usuario registrado por su identificador único.
        /// </summary>
        /// <param name="id">Identificador único (Guid) del usuario.</param>
        /// <response code="200">Detalle del usuario obtenido exitosamente.</response>
        /// <response code="404">Usuario no encontrado (RFC 7807 ProblemDetails).</response>
        [HttpGet("{id}")]
        [Authorize(Policy = AuthorizationPolicies.UserAdministration)]
        [ProducesResponseType(typeof(UserDto), StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
        public async Task<IActionResult> GetUserById(Guid id)
        {
            var result = await _mediator.Send(new GetUserByIdQuery(id));
            if (result.IsFailure) return result.ToProblem();
            return Ok(result.Value);
        }

        /// <summary>
        /// Bloquea un usuario y le cierra el acceso a la plataforma .
        /// </summary>
        /// <remarks>
        /// <para>
        /// El bloqueo no cascadea estados: los productos de un Vendedor bloqueado
        /// <b>siguen Published</b> y lo que impide su venta es la autorizacion, no el
        /// catalogo. Quien cierra la compra es el checkout, que rechaza cualquier
        /// carrito con un producto suyo (decisión de arquitectura 2026-10-04; sustituye la
        /// cascada de estados del 2026-10-03).
        /// </para>
        /// <para>
        /// Ademas cierra el login: <c>User.CanAuthenticate</c> exige <c>Active</c> y no
        /// borrado, asi que un usuario bloqueado no obtiene token.
        /// Los pedidos ya pagados y sus despachos no se tocan .
        /// </para>
        /// </remarks>
        /// <param name="id">Identificador único (Guid) del usuario a bloquear.</param>
        /// <response code="200">Usuario bloqueado exitosamente.</response>
        /// <response code="400">Error si el usuario no existe o ya esta bloqueado (RFC 7807 ProblemDetails).</response>
        /// <response code="401">Sin token de autenticacion.</response>
        /// <response code="403">El rol del llamante no es Administrador.</response>
        [HttpPost("{id}/block")]
        [Authorize(Policy = AuthorizationPolicies.UserAdministration)]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
        public async Task<IActionResult> BlockUser(Guid id)
        {
            var result = await _mediator.Send(new BlockUserCommand(id));
            if (result.IsFailure) return result.ToProblem();
            return Ok();
        }

        /// <summary>
        /// Devuelve el acceso a un usuario bloqueado .
        /// </summary>
        /// <remarks>
        /// Es la inversa de <c>POST {id}/block</c>: sin ella un error del
        /// Administrador seria irreversible, porque no existe otro camino que saque a
        /// un usuario de <c>Blocked</c>. Los productos del Vendedor ya eran visibles de
        /// nuevo desde el primer momento del bloqueo, porque no cambiaron de estado.
        /// </remarks>
        /// <param name="id">Identificador único (Guid) del usuario a reactivar.</param>
        /// <response code="200">Usuario reactivado exitosamente.</response>
        /// <response code="400">Error si el usuario no existe o ya esta activo (RFC 7807 ProblemDetails).</response>
        /// <response code="401">Sin token de autenticacion.</response>
        /// <response code="403">El rol del llamante no es Administrador.</response>
        [HttpPost("{id}/activate")]
        [Authorize(Policy = AuthorizationPolicies.UserAdministration)]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
        public async Task<IActionResult> ActivateUser(Guid id)
        {
            var result = await _mediator.Send(new ActivateUserCommand(id));
            if (result.IsFailure) return result.ToProblem();
            return Ok();
        }

        /// <summary>
        /// Obtiene el perfil del usuario autenticado (incluye dirección y teléfono para compradores).
        /// </summary>
        /// <response code="200">Perfil del usuario autenticado obtenido exitosamente.</response>
        /// <response code="401">Token ausente o inválido.</response>
        /// <response code="404">Usuario no encontrado (RFC 7807 ProblemDetails).</response>
        [HttpGet("profile")]
        [Authorize(Policy = AuthorizationPolicies.AnyAuthenticatedUser)]
        [ProducesResponseType(typeof(UserProfileDto), StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
        public async Task<IActionResult> GetProfile()
        {
            if (!TryGetUserId(_currentUser, out var userId, out var error)) return error;

            var result = await _mediator.Send(new GetUserProfileQuery(userId));
            if (result.IsFailure) return result.ToProblem();
            return Ok(result.Value);
        }

        /// <summary>
        /// Actualiza el perfil del usuario autenticado (nombre, teléfono y dirección física).
        /// </summary>
        /// <param name="request">Datos a actualizar en el perfil.</param>
        /// <response code="200">Perfil actualizado exitosamente.</response>
        /// <response code="400">Error de validación (RFC 7807 ProblemDetails).</response>
        /// <response code="401">Token ausente o inválido.</response>
        /// <response code="409">Documento de identidad duplicado (RFC 7807 ProblemDetails).</response>
        [HttpPut("profile")]
        [Authorize(Policy = AuthorizationPolicies.AnyAuthenticatedUser)]
        [ProducesResponseType(typeof(UserProfileDto), StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
        public async Task<IActionResult> UpdateProfile([FromBody] UpdateUserProfileRequest request)
        {
            if (!TryGetUserId(_currentUser, out var userId, out var error)) return error;

            var address = request.ResolveAddress();
            var command = new UpdateUserProfileCommand(
                userId,
                request.FullName,
                request.Phone,
                address,
                request.DocumentNumber);

            var result = await _mediator.Send(command);
            if (result.IsFailure) return result.ToProblem();
            return Ok(result.Value);
        }
    }
}
