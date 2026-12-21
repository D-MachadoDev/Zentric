using Zentric.Application.Common.Messaging;
using Zentric.Application.Common.Models;
using Zentric.Application.Common.Ports;
using Zentric.Domain.Users;
using Zentric.Domain.Users.Enums;
using Zentric.Domain.Users.Ports;
using Zentric.Domain.Users.ValueObjects;

namespace Zentric.Application.Users.Commands
{
    public record CreateUserCommand(
        string? IdentityDocument,
        string? FullName,
        string Email,
        string Password,
        UserRole Role
    ) : IRequest<Result<Guid>>;

    public class CreateUserCommandHandler : IRequestHandler<CreateUserCommand, Result<Guid>>
    {
        private readonly IUserRepository _userRepository;
        private readonly IUnitOfWork _unitOfWork;
        private readonly IPasswordHasher _passwordHasher;

        public CreateUserCommandHandler(
            IUserRepository userRepository,
            IUnitOfWork unitOfWork,
            IPasswordHasher passwordHasher)
        {
            _userRepository = userRepository;
            _unitOfWork = unitOfWork;
            _passwordHasher = passwordHasher;
        }

        public async Task<Result<Guid>> Handle(CreateUserCommand request, CancellationToken cancellationToken)
        {
            try
            {
                var emailVo = new Email(request.Email);
                var normalizedDoc = string.IsNullOrWhiteSpace(request.IdentityDocument)
                    ? null
                    : request.IdentityDocument.Trim();

                if (request.Role != UserRole.Buyer && normalizedDoc is null)
                {
                    return Result<Guid>.Failure("El documento de identidad es obligatorio.");
                }

                var isEmailUnique = await _userRepository.IsEmailUniqueAsync(emailVo, cancellationToken);
                if (!isEmailUnique)
                {
                    return Result<Guid>.Conflict("A user with this email already exists.");
                }

                if (normalizedDoc is not null)
                {
                    var isDocUnique = await _userRepository.IsIdentityDocumentUniqueAsync(normalizedDoc, cancellationToken);
                    if (!isDocUnique)
                    {
                        return Result<Guid>.Conflict("A user with this identity document already exists.");
                    }
                }

                var fullName = ResolveFullName(request.FullName, emailVo, request.Role);

                var user = new User(
                    normalizedDoc,
                    fullName,
                    emailVo,
                    _passwordHasher.Hash(request.Password),
                    request.Role
                );

                await _userRepository.AddAsync(user);
                await _unitOfWork.SaveChangesAsync(cancellationToken);

                return Result<Guid>.Success(user.Id);
            }
            catch (Exception ex) when (IsUniqueConstraintViolation(ex))
            {
                return Result<Guid>.Conflict("A user with this email or identity document already exists.");
            }
            catch (Exception ex) when (ex is ArgumentException || ex is InvalidOperationException)
            {
                return Result<Guid>.Failure(ex.Message);
            }
        }

        private static FullName ResolveFullName(string? rawFullName, Email email, UserRole role)
        {
            if (!string.IsNullOrWhiteSpace(rawFullName))
            {
                return new FullName(rawFullName);
            }

            if (role != UserRole.Buyer)
            {
                throw new ArgumentException("El nombre completo es obligatorio.", nameof(rawFullName));
            }

            var atIndex = email.Value.IndexOf('@');
            var fallback = atIndex > 0 ? email.Value[..atIndex] : email.Value;
            return FullName.Rehydrate(fallback, string.Empty);
        }

        private static bool IsUniqueConstraintViolation(Exception exception)
        {
            for (var current = exception; current is not null; current = current.InnerException)
            {
                var sqlState = current.GetType().GetProperty("SqlState")?.GetValue(current) as string;
                if (sqlState == "23505")
                {
                    return true;
                }
            }

            return false;
        }
    }
}
