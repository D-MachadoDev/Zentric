# Zentric Marketplace

[![.NET 10](https://img.shields.io/badge/.NET-10.0-512BD4?style=flat-square&logo=dotnet&logoColor=white)](https://dotnet.microsoft.com/)
[![React 19](https://img.shields.io/badge/React-19-20232A?style=flat-square&logo=react&logoColor=61DAFB)](https://react.dev/)
[![PostgreSQL 16](https://img.shields.io/badge/PostgreSQL-16.15-316192?style=flat-square&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Backend CI](https://img.shields.io/github/actions/workflow/status/D-MachadoDev/Zentric/backend.yml?branch=main&style=flat-square&label=Backend%20CI)](https://github.com/D-MachadoDev/Zentric/actions/workflows/backend.yml)
[![Frontend CI](https://img.shields.io/github/actions/workflow/status/D-MachadoDev/Zentric/frontend.yml?branch=main&style=flat-square&label=Frontend%20CI)](https://github.com/D-MachadoDev/Zentric/actions/workflows/frontend.yml)
[![License MIT](https://img.shields.io/badge/License-MIT-F59E0B?style=flat-square)](./LICENSE)

Zentric is a full-stack (frontend and backend) online marketplace where multiple sellers list products for buyers. It manages stock across warehouses, tracks each seller's shipments, includes seller commissions in invoices, and handles returns. The app is built with .NET 10, React 19 + TypeScript, and PostgreSQL 16.

**Try the app:** [zentric.me](https://zentric.me) · **How Zentric is built:** [davidmachado.dev/projects/zentric](https://davidmachado.dev/projects/zentric)

---

## Screenshots

<table>
  <tr>
    <td>
      <img src="./docs/images/zentric-buyer-catalog.png" alt="Zentric storefront home page — light theme" width="100%" />
      <p align="center"><sub>Light-theme storefront home page with featured products and categories</sub></p>
    </td>
    <td>
      <img src="./docs/images/zentric-product-detail.png" alt="Product detail page with variants, price, availability, and cart actions" width="100%" />
      <p align="center"><sub>Product details, variant selection, price, availability, and cart actions</sub></p>
    </td>
  </tr>
</table>

<p align="center">
  <img src="./docs/images/zentric-catalog-grid-dark.png" alt="Zentric product catalog — dark theme with pagination" width="88%" />
  <br />
  <sub>Dark-theme product catalog with pagination</sub>
</p>

---

## Why Zentric exists

Online marketplaces can run into trouble when stock, prices, shipments, and refunds are handled separately without shared rules:
- Two buyers may try to buy the last item at the same time. If both orders go through, the stock count can fall below zero.
- One order may include products from different sellers or warehouses. Each shipment needs to be tracked, and invoices need to include the right seller commissions.
- Physical returns need a warehouse inspection before an item can go back into available stock. Digital products may be sent by email immediately and cannot be returned under Zentric's stated rules.

Zentric is designed to keep these rules consistent. Its business-rules layer (`Zentric.Domain`) works with PostgreSQL updates that reduce stock only when enough remains, access rules that deny actions unless a user's role allows them, and background jobs that compare and sync related records.

### Who uses Zentric

| Role | What they do |
|------|--------------------------|
| **Buyer** | Browses products, uses a guest or signed-in cart, checks out with a 15-minute stock hold, views orders, writes reviews, and requests returns. |
| **Seller** | Manages products and their options, warehouse stock, store details, order packing, and summaries of payments owed to them. |
| **Logistics Operator** | Receives and packs goods at warehouses, hands shipments to delivery companies, records delivery, and inspects physical returns. |
| **Administrator** | Approves sellers, creates warehouses, manages users, prepares order and seller invoices, and issues refunds. |
| **Supervisor** | Views orders, stock, invoices, and returns without changing them. |

---

## How the system is designed

- **Business rules stay separate from web and database code:** `Zentric.Domain` does not depend on EF Core or ASP.NET. `Zentric.Infrastructure` converts business objects to and from database models using `*DbModel` / `*Mapper` pairs.
- **Stock cannot drop below zero during simultaneous checkouts:** PostgreSQL updates stock only when enough units remain ([ADR-0025](./docs/adr/ADR-0025-stock-negativo-update-condicional-atomico.md)). Verified in [PostgresConcurrencyE2ETests.cs](./backend/Zentric.Tests/E2E/PostgresConcurrencyE2ETests.cs#L32): when two buyers race for the last unit, one checkout succeeds (`200 OK`), the other returns `400` `application/problem+json` with a `detail` message, and PostgreSQL stays at `AvailableQuantity = 0` and `ReservedQuantity = 1`.
- **Requests are checked and sent to the right handler:** Zentric uses its own `IMediator` and `ValidationBehavior` with FluentValidation, rather than relying on an external mediator package ([ADR-0007](./docs/adr/ADR-0007-dispatcher-propio-sustituye-mediatr.md)).
- **Access is denied unless a role is allowed:** `FallbackPolicy` requires users to sign in by default. A test checks 21 role rules against controller actions in [EndpointAuthorizationMatrixTests.cs](./backend/Zentric.Tests/Presentation/EndpointAuthorizationMatrixTests.cs) ([ADR-0011](./docs/adr/ADR-0011-matriz-autorizacion-por-rol.md)).
- **Background jobs handle timeouts and repeat requests:** `CheckoutTimeoutService` releases stock after a 15-minute reservation expires, `OutboxProcessor` sends business notifications, and `IdempotencyMiddleware` prevents the same write from being processed twice.
- **Invoices and email:** Zentric creates PDF invoices with `PdfSharpCore` and a Linux font resolver, sends transactional email through Resend, and returns API errors in the standard RFC 7807 `application/problem+json` format ([ADR-0015](./docs/adr/ADR-0015-contrato-de-error-http-problem-json.md)).

The project records major design decisions as Architecture Decision Records (ADRs), numbered `ADR-0001` through `ADR-0032`, in [`docs/adr/`](./docs/adr/). `ADR-0031` and `ADR-0032` are proposed.

---

## Tech stack

| Layer | Technologies |
|-------|--------------|
| **Backend** | .NET 10, ASP.NET Core, C#, FluentValidation, PdfSharpCore |
| **Architecture** | Hexagonal architecture (keeps business rules separate from frameworks and storage), Domain-Driven Design (DDD, models software around business rules), CQRS (separate reads from changes) |
| **Database** | PostgreSQL 16.15, Entity Framework Core 10 (maps app data to the database and applies recorded schema changes) |
| **Security** | Login tokens (JWT, signed with HS256 and a 256-bit key), PBKDF2 password hashing, 21 role-based access rules |
| **Frontend** | React 19, TypeScript, Vite, TanStack Router, TanStack Query, Zod |
| **UI & Styling** | Tailwind CSS v4, Radix UI / shadcn components, Lucide icons |
| **Testing** | xUnit, Testcontainers (temporary PostgreSQL databases for tests), Vitest, Testing Library, Playwright, axe-core |
| **Hosting configuration** | Docker Compose, Nginx, Vercel frontend settings, Render API address |
| **Automated checks (continuous integration)** | GitHub Actions; `TreatWarningsAsErrors` makes backend build warnings fail the build |

---

## Repository structure

```text
backend/
  Zentric.Domain/           # Aggregates, value objects, domain services, events & ports
  Zentric.Application/      # CQRS commands/queries, FluentValidation & PDF invoice generator
  Zentric.Infrastructure/   # EF Core DbContext, migrations, mappers, workers, JWT & Resend
  Zentric.Api/              # REST controllers, RBAC policies, Swagger/OpenAPI & composition root
  Zentric.Tests/            # Unit, architecture reflection & Testcontainers E2E suites
frontend/
  src/app/                  # TanStack Router tree, route guards & per-role layout shells
  src/core/                 # HTTP client, Zod contracts, TanStack Query hooks & session store
  src/features/             # buyer, seller, logistics, admin, supervisor & auth modules
  src/ui/                   # Design tokens, atoms, molecules, organisms & accessibility tests
  tests/e2e/                # Playwright E2E, visual & axe-core accessibility specs
docs/
  adr/                      # Architecture Decision Records (ADR-0001 … ADR-0032; ADR-0031 and ADR-0032 proposed)
  images/                   # Product screenshots
scripts/ops/                # PostgreSQL backup and restore scripts
```

---

## Run Zentric locally

### 1. Docker Compose (recommended)

Copy the sample environment file and set these local passwords and keys: `POSTGRES_PASSWORD`, `Jwt__SigningKey`, and `BOOTSTRAP_ADMIN_PASSWORD`. If your existing local `.env` file uses the old name `JWT_SIGNING_KEY`, rename that variable to `Jwt__SigningKey` and keep the same secret value.

```bash
cp .env.example .env
docker compose up -d --build
```

| Service | Local URL |
|---------|-----------|
| Frontend | http://localhost:15435 |
| API documentation | http://localhost:15433/swagger |
| API status checks | http://localhost:15433/health · http://localhost:15433/ready |
| PostgreSQL database | `localhost:15432` (db `ZentricDb`, user `postgres`) |

Stop the local services and keep the saved database:

```bash
docker compose down
```

Reset the local database. **This deletes its saved data**, then recreates it with EF Core migrations and development sample data:

```bash
docker compose down -v && docker compose up -d --build
```

### 2. Run without Docker (.NET 10 SDK + pnpm 12.6+)

```bash
# Backend
dotnet restore backend/Zentric.slnx
dotnet build backend/Zentric.slnx
dotnet run --project backend/Zentric.Api/Zentric.Api.csproj
# -> API & Swagger: http://localhost:15433/swagger

# Frontend
cd frontend
pnpm install --frozen-lockfile
pnpm dev
# -> Vite app: http://localhost:15434
```

### Environment variables (`.env.example`)

| Variable | Required | Purpose |
|----------|----------|---------|
| `POSTGRES_PASSWORD` | Yes | Password for the local or production database |
| `Jwt__SigningKey` | Yes | Secret of at least 32 bytes used to sign login tokens; the API will not start without it |
| `BOOTSTRAP_ADMIN_PASSWORD` | First run | Password for the first Administrator account |
| `Cors__AllowedOrigins` | Prod | List of allowed website addresses; wildcards are not allowed |
| `RESEND_API_KEY` | Optional | Sends emails for invoices, password resets, and return updates |
| `PAYMENTS_PROVIDER` | Optional | Uses the simulated payment service by default (`IPaymentGatewayService`) |

### Development QA accounts (local `Development` only)

When `ASPNETCORE_ENVIRONMENT=Development`, [AdministratorBootstrapper.cs](./backend/Zentric.Api/Bootstrap/AdministratorBootstrapper.cs) creates sample catalog data and four accounts for local testing. `Production` disables these test accounts:

| Role | Email | Password |
|------|-------|----------|
| Buyer | `buyer@zentric.local` | `BuyerLocal12345` |
| Seller | `seller@zentric.local` | `SellerLocal12345` |
| Logistics Operator | `logistics@zentric.local` | `LogisticsLocal12345` |
| Supervisor | `supervisor@zentric.local` | `SupervisorLocal12345` |

The first Administrator account uses `BOOTSTRAP_ADMIN_EMAIL` (default `admin@zentric.local`) and `BOOTSTRAP_ADMIN_PASSWORD` from `.env`.

---

## First-visit connection notice

`RootLayout` renders `FirstVisitNotice`, which is active only on `/buyer` and `/login`. It runs an
optional liveness probe and never gates the route or user actions.

- After a 2-second delay, if the probe has not succeeded, the layout shows a dismissible
  `role="status"` message: "Estamos conectando con la tienda. Puedes seguir navegando."
- The probe is a `GET /health` with `cache: "no-store"`, `credentials: "omit"`, and
  `referrerPolicy: "no-referrer"`, aborted after 30 seconds.
- TanStack Query deduplicates the read under `first-visit-health`; `staleTime` is infinite,
  `retryOnMount` and `refetchOnWindowFocus` are disabled.
- Automatic retries are bounded: 4xx responses are not retried, while network or 5xx failures
  get at most two retries (three attempts total) with 1s then 2s delays capped at 4s.
- When the probe ends in error, the notice reads "La conexión aún no responde. Puedes seguir
  navegando." and offers **Reintentar conexión**. **Seguir sin esperar** dismisses the notice
  and aborts any pending probe.

## Tests and checks

```bash
# Backend unit & architecture tests (excludes Testcontainers E2E)
dotnet test backend/Zentric.slnx --filter "FullyQualifiedName!~E2E"

# Backend full suite (includes ephemeral PostgreSQL E2E via Testcontainers/Docker)
dotnet test backend/Zentric.slnx

# Frontend typecheck, unit tests & production build
cd frontend
pnpm typecheck
pnpm test:run
pnpm build

# Frontend end-to-end & accessibility checks (requires running stack)
pnpm e2e
```

---

## Current limits and future work

- **Payments:** Payment authorization currently uses `SimulatedPaymentGateway` through `IPaymentGatewayService` (`Payments:Provider=simulated`). Stripe, Wompi, or PSE could be connected later without changing the business rules.
- **Browser test data:** Playwright tests run one at a time (`fullyParallel: false`) because they share a local database. A separate database for each test worker is planned.
- **Product images:** The app stores image URLs directly. Uploading images to cloud storage such as S3/R2 is future work.

---

## License & contact

Zentric is released under the [MIT License](./LICENSE).

- **Portfolio & Architecture Breakdown:** [davidmachado.dev/projects/zentric](https://davidmachado.dev/projects/zentric)
- **GitHub:** [@D-MachadoDev](https://github.com/D-MachadoDev)
- **LinkedIn:** [David Machado](https://www.linkedin.com/in/david-machado-94b3921a2/)
