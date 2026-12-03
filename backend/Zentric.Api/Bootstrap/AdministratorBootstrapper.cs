using Zentric.Application.Common.Ports;
using Zentric.Domain.Users;
using Zentric.Domain.Users.Enums;
using Zentric.Domain.Users.Ports;
using Zentric.Domain.Users.ValueObjects;

namespace Zentric.Api.Bootstrap
{
    /// <summary>
    /// Alta inicial del primer Administrador.
    ///
    /// El auto-registro anonimo solo permite crear Compradores, y un Comprador no puede crear al Administrador.
    /// Es la unica via para crear un rol privilegiado y exige configuracion explicita.
    /// </summary>
    public static class AdministratorBootstrapper
    {
        /// <summary>
        /// Identificador canónico para la vendedora demo Valeria Mendoza.
        /// </summary>
        public static readonly Guid CanonicalSellerId = Guid.Parse("0b01129d-c0a9-4325-8394-4b9e636a4e88");

        /// <summary>
        /// Crea el Administrador inicial si y solo si no existe ya ninguno, de modo que un
        /// despliegue no lo duplique en cada reinicio. No hace nada si faltan las credenciales.
        /// </summary>
        /// <param name="services">Proveedor del host ya construido.</param>
        /// <param name="config">Configuracion de la aplicacion.</param>
        public static void Run(IServiceProvider services, IConfiguration config)
        {
            var logger = services.GetRequiredService<ILoggerFactory>().CreateLogger("Zentric.Bootstrap");

            string email = config["Bootstrap:AdministratorEmail"] ?? "admin@zentric.local";
            // Fail-closed: sin contrasena por defecto. Si falta Bootstrap:AdministratorPassword, la
            // validacion IsNullOrWhiteSpace de abajo registra el aviso y omite la creacion del admin.
            string password = config["Bootstrap:AdministratorPassword"] ?? string.Empty;

            if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(password))
            {
                logger.LogWarning(
                    "No se creo el administrador inicial: faltan Bootstrap:AdministratorEmail o Bootstrap:AdministratorPassword. Solo podran registrarse Compradores.");
                return;
            }

            using var scope = services.CreateScope();
            var users = scope.ServiceProvider.GetRequiredService<IUserRepository>();
            var hasher = scope.ServiceProvider.GetRequiredService<IPasswordHasher>();
            var unitOfWork = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();

            bool changed = false;

            var existing = users.GetAllAsync(UserRole.Administrator).GetAwaiter().GetResult();

            if (existing.Count == 0)
            {
                var admin = new User(
                    config["Bootstrap:AdministratorIdentityDocument"] ?? "DOC-BOOTSTRAP-0001",
                    new FullName(config["Bootstrap:AdministratorFullName"] ?? "Administrador Inicial"),
                    new Email(email),
                    hasher.Hash(password),
                    UserRole.Administrator);

                users.AddAsync(admin).GetAwaiter().GetResult();
                changed = true;
                logger.LogWarning(
                    "Administrador inicial creado con el correo {Email}. Cambie la contrasena y retire Bootstrap__* de la configuracion.",
                    email);
            }

            // Solo Development crea cuentas demo con contrasenas conocidas; Produccion no debe recibir
            // usuarios canonicos de QA (fail-closed sobre seeds).
            var isDevelopment = services.GetService<IHostEnvironment>()?.IsDevelopment() == true;

            if (isDevelopment)
            {
                // Cuentas canonicas de QA para pruebas locales y operacion determinista (sin credenciales aleatorias)
                var qaAccounts = new (string Doc, string Name, string Email, string Pass, UserRole Role, Guid? Id)[]
                {
                    ("DOC-SELLER-001", "Valeria Mendoza (vendedor)", "seller@zentric.local", "SellerLocal12345", UserRole.Seller, CanonicalSellerId),
                    ("DOC-BUYER-001", "Andrés Castillo (comprador)", "buyer@zentric.local", "BuyerLocal12345", UserRole.Buyer, null),
                    ("DOC-LOG-001", "Camila Ríos (logística)", "logistics@zentric.local", "LogisticsLocal12345", UserRole.LogisticsOperator, null),
                    ("DOC-SUP-001", "Mateo Vargas (supervisor)", "supervisor@zentric.local", "SupervisorLocal12345", UserRole.Supervisor, null)
                };

                foreach (var qa in qaAccounts)
                {
                    var existingUser = users.GetByEmailAsync(new Email(qa.Email)).GetAwaiter().GetResult();
                    if (existingUser is null)
                    {
                        var newUser = new User(
                            qa.Doc,
                            new FullName(qa.Name),
                            new Email(qa.Email),
                            hasher.Hash(qa.Pass),
                            qa.Role)
                        {
                            Id = qa.Id ?? Guid.NewGuid()
                        };

                        users.AddAsync(newUser).GetAwaiter().GetResult();
                        changed = true;
                        if (logger.IsEnabled(LogLevel.Information))
                        {
                            logger.LogInformation("Usuario canonico QA creado: {Email} ({Role}) con ID {UserId}", qa.Email, qa.Role, newUser.Id);
                        }
                    }
                    else if (existingUser.Status == UserStatus.Blocked)
                    {
                        existingUser.Activate();
                        changed = true;
                        if (logger.IsEnabled(LogLevel.Information))
                        {
                            logger.LogInformation("Usuario canonico QA reactivado: {Email}", qa.Email);
                        }
                    }
                }
            }

            if (changed)
            {
                unitOfWork.SaveChangesAsync().GetAwaiter().GetResult();
            }

            // Sembrado de catálogo, bodegas e inventarios para Valeria Mendoza y el marketplace.
            // Solo Development recibe catálogo demo; Producción no debe sembrar datos de muestra.
            if (isDevelopment)
            {
                CatalogSeeder.Seed(scope.ServiceProvider, logger);
            }
        }
    }
}