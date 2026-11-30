# Zentric — Paquete integral de SDD frontend y backend

## Propósito
Este paquete organiza la especificación de Zentric en cuatro perspectivas complementarias: **negocio**, **arquitectura**, **roles** y **experiencia**. Contiene el dominio base, especificaciones frontend y backend, contratos transversales, trazabilidad y criterios de aceptación.

## Orden de lectura recomendado
1. `01-negocio/01-alcance-y-decisiones.md`
2. `zentric-domain-sdd.md` (documento de dominio base conservado)
3. `02-arquitectura/01-arquitectura-global.md`
4. `02-arquitectura/02-arquitectura-backend-csharp.md`
5. `03-roles/01-matriz-de-autorizacion-y-alcance.md`
6. `04-experiencia/` y las especificaciones por rol en `frontend/`
7. `05-backend/` para servicios, API, persistencia, integración y pruebas
8. `zentric-matriz-trazabilidad-backend-frontend.md`

## Jerarquía de fuentes de verdad
- Las decisiones explícitas consolidadas en `docs/adr/` (`ADR-0001` … `ADR-0030`) y `01-negocio/01-alcance-y-decisiones.md` prevalecen sobre documentos anteriores cuando se marca una contradicción concreta.
- El dominio aprobado define entidades, invariantes, estados y reglas de negocio; no se puede cambiar desde una capa de UI o infraestructura.
- Los contratos API versionados/OpenAPI definen el contrato ejecutable frontend-backend.
- Los documentos de experiencia definen comportamiento de interfaz, no reglas de negocio ni autorización efectiva.

## Estructura
- `01-negocio/`: alcance y reglas consolidadas.
- `02-arquitectura/`: límites, dependencias y arquitectura backend/global.
- `03-roles/`: capacidades y alcance por rol.
- `04-experiencia/`: principios y journeys de usuario.
- `05-backend/`: casos de uso, API, persistencia, medios, integración y calidad.
- `frontend/`: especificaciones frontend por rol y componentes transversales.
- Documentos `zentric-*` en raíz: dominio base y matriz de trazabilidad.