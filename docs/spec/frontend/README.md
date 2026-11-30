# Zentric Frontend SDD — Índice Rápido

> **Fuente de verdad:** Este directorio contiene la especificación completa del frontend. El backend SDD está en `../backend/`. El dominio compartido está en `zentric-domain-sdd.md`.

## 📁 Estructura

```
frontend/
├── README.md                               ← ESTE ARCHIVO
├── zentric-domain-sdd.md                 ← Dominio base (compartido FE/BE)
├── zentric-matriz-trazabilidad-backend-frontend.md
├── 01-negocio/
│   └── 01-alcance-y-decisiones.md        ← Decisiones consolidadas
├── 02-arquitectura/
│   ├── 01-arquitectura-global.md
│   └── 02-arquitectura-backend-csharp.md
├── 03-roles/
│   └── 01-matriz-de-autorizacion-y-alcance.md
├── 04-experiencia/
│   ├── 01-principios-ux.md
│   └── 02-criterios-accesibilidad.md     ← WCAG 2.2 AA checklist
├── 05-backend/                           ← Espejo de backend/ (ver abajo)
│   ├── 01-casos-de-uso.md
│   ├── 02-api-rest-y-contratos.md
│   ├── 03-persistencia-y-migraciones.md
│   ├── 04-integraciones.md
│   └── 05-plan-de-pruebas.md
├── frontend/
│   ├── 00-frontend-master-sdd.md         ← Arquitectura FE compartida
│   ├── buyer/01-buyer-ux-sdd.md
│   ├── seller/02-seller-ux-sdd.md
│   ├── logistics/03-logistics-ux-sdd.md
│   ├── supervisor/04-supervisor-ux-sdd.md
│   ├── admin/05-admin-ux-sdd.md
│   └── shared/
│       ├── 06-media-image-sdd.md
│       └── 07-routes-components-sdd.md
```

## 🔗 Backend SDD (directorio hermano)

```
backend/
├── 01-dominio/           ← Entidades, VOs, eventos, puertos (desde zentric-domain-sdd.md)
├── 02-arquitectura/      ← Hexagonal, capas, dependencias, transacciones
├── 03-casos-uso/         ← Commands/Queries por bounded context
├── 04-api-contratos/     ← OpenAPI, ProblemDetails, endpoints, paginación
├── 05-persistencia/      ← DDL, índices, concurrencia, migraciones EF Core
├── 06-integraciones/     ← Outbox, Payment, Media, Email, Clock
├── 07-testing-calidad/   ← Pirámide, Testcontainers, Vitest, Playwright
└── 08-despliegue-ops/    ← CI/CD, Rollback, Observabilidad
```

## 🚀 Guía de lectura rápida

1. **Leer en orden**: `00-LEEME-INDICE.md` → `zentric-domain-sdd.md` → `01-negocio/01-alcance-y-decisiones.md` → `02-arquitectura/`
2. **Decisiones arquitectónicas**: Ver [`../../adr/`](../../adr/) (`ADR-0001` … `ADR-0030`)

## 📋 Estado del Sistema

- **Dominio**: ✅ Completo (entidades, invariantes, eventos de dominio y puertos)
- **Arquitectura**: ✅ Hexagonal C#/.NET 10 + React 19 (Vite + TanStack Router + TanStack Query)
- **Backend specs**: ✅ Arquitectura, casos de uso, API, persistencia, integraciones y pruebas
- **Frontend specs**: ✅ 5 roles + flujos compartidos + accesibilidad WCAG 2.2 AA
- **Trazabilidad**: ✅ Matriz BE↔FE y ADRs sincronizados

## ⚠️ Convenciones de Diseño

| Regla | Descripción |
|-------|-------------|
| **Single Source of Truth** | Dominio = `zentric-domain-sdd.md` + ADRs. No duplicar reglas de negocio en UI. |
| **Contratos** | OpenAPI `v1` + esquemas Zod para validación tipada en frontend. |
| **Accesibilidad** | WCAG 2.2 AA verificado con `@axe-core/playwright`. |
| **Tokens color** | Tokens semánticos en `frontend/src/ui/styles/theme.css`. |
| **Calidad CI** | `pnpm typecheck`, `pnpm test:run`, `pnpm build` y Playwright E2E. |