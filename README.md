# Zentric Marketplace

[![.NET 10](https://img.shields.io/badge/.NET-10.0-512BD4?style=flat-square&logo=dotnet&logoColor=white)](https://dotnet.microsoft.com/)
[![React 19](https://img.shields.io/badge/React-19-20232A?style=flat-square&logo=react&logoColor=61DAFB)](https://react.dev/)
[![PostgreSQL 16](https://img.shields.io/badge/PostgreSQL-16.15-316192?style=flat-square&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Backend CI](https://img.shields.io/github/actions/workflow/status/D-MachadoDev/Zentric/backend.yml?branch=main&style=flat-square&label=Backend%20CI)](https://github.com/D-MachadoDev/Zentric/actions/workflows/backend.yml)
[![Frontend CI](https://img.shields.io/github/actions/workflow/status/D-MachadoDev/Zentric/frontend.yml?branch=main&style=flat-square&label=Frontend%20CI)](https://github.com/D-MachadoDev/Zentric/actions/workflows/frontend.yml)
[![License MIT](https://img.shields.io/badge/License-MIT-F59E0B?style=flat-square)](./LICENSE)

Full-stack multi-vendor e-commerce marketplace built with **.NET 10** (Hexagonal Architecture, DDD, CQRS), **PostgreSQL 16**, and **React 19 + TypeScript**. Designed to coordinate buyers, sellers, warehouses, logistics operators, billing splits, and returns in one centralized platform with strict data integrity.

**Live demo:** [zentric.me](https://zentric.me) · **Architecture case study:** [davidmachado.dev/projects/zentric](https://davidmachado.dev/projects/zentric)

---

## Preview

<table>
  <tr>
    <td>
      <img src="./docs/images/zentric-buyer-catalog.png" alt="Zentric Buyer Catalog — Light Mode" width="100%" />
      <p align="center"><sub>Public Marketplace Catalog &amp; Category Rail</sub></p>
    </td>
    <td>
      <img src="./docs/images/zentric-product-detail.png" alt="Zentric Product Detail &amp; Variants" width="100%" />
      <p align="center"><sub>Product Detail Page, SKU Variants &amp; Stock Availability</sub></p>
    </td>
  </tr>
</table>

<p align="center">
  <img src="./docs/images/zentric-catalog-grid-dark.png" alt="Zentric Catalog Grid — Dark Mode" width="88%" />
  <br />
  <sub>Responsive Product Grid &amp; Dual-Theme Support (Dark Mode)</sub>
</p>

---

## The problem Zentric solves

Multi-vendor marketplaces break when inventory, pricing, fulfillment, and refunds live in disconnected CRUD endpoints:
- Concurrent checkouts can oversell shared SKUs (`stock = -1`).
- A single buyer order often spans multiple sellers and physical warehouses, requiring split fulfillment tracking and commission-aware invoicing.
- Returns must distinguish physical stock (warehouse inspection + condition re-entry) from digital goods (instant email delivery, non-returnable).

Zentric enforces these invariants inside a pure **Domain layer** backed by PostgreSQL conditional updates, fail-closed role authorization, and background reconciliation workers.

### Roles & boundaries

| Role | Scope & Responsibilities |
|------|--------------------------|
| **Buyer** | Public catalog, guest/authenticated cart, 15-minute reservation checkout, orders, reviews, and return requests. |
| **Seller** | Product/SKU management, warehouse inventory, store profile, fulfillment preparation, and payout summaries. |
| **Logistics Operator** | Warehouse receiving, packing, carrier dispatch, delivery certification, and physical return inspection. |
| **Administrator** | Seller onboarding, warehouse creation, user governance, master/split invoices, and refund execution. |
| **Supervisor** | Read-only operational oversight across orders, inventories, invoices, and returns. |

---

## Key engineering decisions

- **Hexagonal layering with strict persistence isolation:** `Zentric.Domain` has zero EF Core or ASP.NET dependencies; `Zentric.Infrastructure` maps aggregates via explicit `*DbModel` / `*Mapper` pairs.
- **Race-condition-safe inventory reservation:** Conditional SQL updates prevent negative stock under concurrent checkouts ([ADR-0025](./docs/adr/ADR-0025-stock-negativo-update-condicional-atomico.md)).
- **Custom CQRS mediator & validation pipeline:** In-house `IMediator` + `ValidationBehavior` (FluentValidation) without third-party mediator lock-in ([ADR-0007](./docs/adr/ADR-0007-dispatcher-propio-sustituye-mediatr.md)).
- **Fail-closed authorization matrix:** `FallbackPolicy` requires authentication globally; 21 role policies are verified via reflection against every controller action in [EndpointAuthorizationMatrixTests.cs](./backend/Zentric.Tests/Presentation/EndpointAuthorizationMatrixTests.cs) ([ADR-0011](./docs/adr/ADR-0011-matriz-autorizacion-por-rol.md)).
- **Background workers & reliability:** `CheckoutTimeoutService` releases expired 15-minute stock reservations, `OutboxProcessor` dispatches domain notifications, and `IdempotencyMiddleware` guards duplicate writes.
- **Invoices & notifications:** PDF invoice generation (`PdfSharpCore` + Linux font resolver), Resend transactional emails, and RFC 7807 `application/problem+json` error contracts ([ADR-0015](./docs/adr/ADR-0015-contrato-de-error-http-problem-json.md)).

Architecture Decision Records (`ADR-0001` … `ADR-0030`) live in [`docs/adr/`](./docs/adr/).

---

## Tech stack

| Layer | Technologies |
|-------|--------------|
| **Backend** | .NET 10, ASP.NET Core, C#, FluentValidation, PdfSharpCore |
| **Architecture** | Hexagonal (Ports & Adapters), Domain-Driven Design, CQRS |
| **Database** | PostgreSQL 16.15, Entity Framework Core 10 (versioned migrations) |
| **Security** | JWT (HS256, 256-bit key validation), PBKDF2 hashing, 21 RBAC policies |
| **Frontend** | React 19, TypeScript, Vite, TanStack Router, TanStack Query, Zod |
| **UI & Styling** | Tailwind CSS v4, Radix UI / shadcn primitives, Lucide icons |
| **Testing** | xUnit, Testcontainers (PostgreSQL), Vitest, Testing Library, Playwright, axe-core |
| **Infra & CI** | Docker Compose, Nginx, GitHub Actions (`TreatWarningsAsErrors` enabled) |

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
  adr/                      # Architecture Decision Records (ADR-0001 … ADR-0030)
  images/                   # Product screenshots
  spec/                     # Functional & technical domain specifications (Spanish)
scripts/ops/                # PostgreSQL backup and restore scripts
```

---

## Running locally

### 1. Docker Compose (recommended)

Copy the environment template and set your local secrets (`POSTGRES_PASSWORD`, `JWT_SIGNING_KEY`, `BOOTSTRAP_ADMIN_PASSWORD`):

```bash
cp .env.example .env
docker compose up -d --build
```

| Service | Local URL |
|---------|-----------|
| Frontend | http://localhost:15435 |
| API & Swagger UI | http://localhost:15433/swagger |
| Health / Readiness | http://localhost:15433/health · http://localhost:15433/ready |
| PostgreSQL | `localhost:15432` (db `ZentricDb`, user `postgres`) |

Stop containers (preserving database volume):

```bash
docker compose down
```

Reset database cleanly (re-runs EF Core migrations and development seed):

```bash
docker compose down -v && docker compose up -d --build
```

### 2. Local development (.NET 10 SDK + pnpm 12.6+)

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
| `POSTGRES_PASSWORD` | Yes | PostgreSQL password for local/prod compose |
| `JWT_SIGNING_KEY` / `Jwt__SigningKey` | Yes | >=32-byte HS256 signing secret (API fails closed if missing) |
| `BOOTSTRAP_ADMIN_PASSWORD` | First run | Creates initial Administrator if none exists |
| `Cors__AllowedOrigins` | Prod | Explicit origin allowlist (no wildcards) |
| `RESEND_API_KEY` | Optional | Transactional emails (invoices, password reset, return updates) |
| `PAYMENTS_PROVIDER` | Optional | Defaults to `simulated` (`IPaymentGatewayService`) |

### Development QA accounts (local `Development` only)

When `ASPNETCORE_ENVIRONMENT=Development`, [AdministratorBootstrapper.cs](./backend/Zentric.Api/Bootstrap/AdministratorBootstrapper.cs) seeds demo catalog data and 4 local QA accounts (`Production` disables all seeded QA accounts):

| Role | Email | Password |
|------|-------|----------|
| Buyer | `buyer@zentric.local` | `BuyerLocal12345` |
| Seller | `seller@zentric.local` | `SellerLocal12345` |
| Logistics Operator | `logistics@zentric.local` | `LogisticsLocal12345` |
| Supervisor | `supervisor@zentric.local` | `SupervisorLocal12345` |

The initial Administrator uses `BOOTSTRAP_ADMIN_EMAIL` (default `admin@zentric.local`) and `BOOTSTRAP_ADMIN_PASSWORD` from `.env`.

---

## Testing & quality gates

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

## Known trade-offs & roadmap

- **Payment gateway adapter:** Payment authorization currently runs through `SimulatedPaymentGateway` behind `IPaymentGatewayService` (`Payments:Provider=simulated`), ready to swap for Stripe/Wompi/PSE without modifying domain logic.
- **E2E test isolation:** Playwright specs run serialized (`fullyParallel: false`) because they share one local database instance; per-worker database isolation is a planned improvement.
- **Media storage:** Product image URLs are stored directly; direct S3/R2 signed-upload integration is left as a future infrastructure adapter.

---

## License & contact

Released under the [MIT License](./LICENSE).

- **Portfolio & Architecture Breakdown:** [davidmachado.dev/projects/zentric](https://davidmachado.dev/projects/zentric)
- **GitHub:** [@D-MachadoDev](https://github.com/D-MachadoDev)
- **LinkedIn:** [David Machado](https://www.linkedin.com/in/david-machado-94b3921a2/)
