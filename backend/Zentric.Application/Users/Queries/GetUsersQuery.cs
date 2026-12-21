using Zentric.Application.Common.Messaging;
using Zentric.Application.Common.Models;
using Zentric.Domain.Users;
using Zentric.Domain.Users.Enums;
using Zentric.Domain.Users.Ports;

namespace Zentric.Application.Users.Queries
{
    public record UserDto(Guid Id, string Name, string Email, string Role, string IdentityDocument, bool IsActive, DateTime CreatedAt);

    public record GetUsersQuery(UserRole? Role = null, int Page = 0, int Size = PageRequest.DefaultPageSize) : IRequest<Result<PagedResult<UserDto>>>;

    public class GetUsersQueryHandler : IRequestHandler<GetUsersQuery, Result<PagedResult<UserDto>>>
    {
        private readonly IUserRepository _userRepository;

        public GetUsersQueryHandler(IUserRepository userRepository)
        {
            _userRepository = userRepository;
        }

        public async Task<Result<PagedResult<UserDto>>> Handle(GetUsersQuery request, CancellationToken cancellationToken)
        {
            var users = await _userRepository.GetAllAsync(request.Role, cancellationToken);
            var dtos = users.Select(u => new UserDto(
                u.Id,
                u.FullName.Value,
                u.Email.Value,
                u.Role.ToString(),
                u.IdentityDocument ?? string.Empty,
                u.Status == UserStatus.Active,
                u.CreatedAt
            )).ToList();

            var page = new PageRequest(request.Page, request.Size);
            var paged = dtos.Skip(page.Skip).Take(page.Take).ToList();
            return Result<PagedResult<UserDto>>.Success(
                new PagedResult<UserDto>(paged, page.Page, page.Size, dtos.Count));
        }
    }

    public record GetUserByIdQuery(Guid Id) : IRequest<Result<UserDto>>;

    public class GetUserByIdQueryHandler : IRequestHandler<GetUserByIdQuery, Result<UserDto>>
    {
        private readonly IUserRepository _userRepository;

        public GetUserByIdQueryHandler(IUserRepository userRepository)
        {
            _userRepository = userRepository;
        }

        public async Task<Result<UserDto>> Handle(GetUserByIdQuery request, CancellationToken cancellationToken)
        {
            var user = await _userRepository.GetByIdAsync(request.Id);
            if (user == null)
            {
                return Result<UserDto>.NotFound("User not found.");
            }

            var dto = new UserDto(
                user.Id,
                user.FullName.Value,
                user.Email.Value,
                user.Role.ToString(),
                user.IdentityDocument ?? string.Empty,
                user.Status == UserStatus.Active,
                user.CreatedAt
            );

            return Result<UserDto>.Success(dto);
        }
    }
}
