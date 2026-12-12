# ADR-0031 — Modelo híbrido de bodegas y abastecimiento

- **Estado:** [PROPUESTO]
- **Fecha de decisión:** 2026-10-17
- **Dictado por:** Owner (addendum de los dominios 4 y 6)
- **Registrado:** 2026-12-11

## Contexto

El addendum del Owner define la administración de bodegas centrales y propias, la incorporación del vendedor y los destinos permitidos para `AddStock`. La especificación funcional vigente recoge estas reglas en [alcance y decisiones de negocio](../spec/frontend/01-negocio/01-alcance-y-decisiones.md) y en el [modelo de dominio compartido](../spec/frontend/zentric-domain-sdd.md).

## Decisión

1. El `Administrator` gestiona las bodegas centrales `WarehouseType.Marketplace`, con `VendorId = null`, y registra la primera bodega del vendedor durante su incorporación.
2. El `Seller` puede crear bodegas propias adicionales `WarehouseType.Vendor`, vinculadas a su propio `VendorId`.
3. No se realiza borrado físico (`DELETE`) de bodegas. `Warehouse.Delete()` es una operación lógica: establece `DeletedAt` y `IsActive = false`. El estado operativo se controla con `IsActive` (activa/inactiva).
4. Para `AddStock`, el vendedor puede ingresar existencias de variantes de sus propios productos en sus bodegas propias y en cualquier bodega central activa de tipo `WarehouseType.Marketplace`.

## Fuente de la decisión

Addendum dictado por el Owner el 2026-10-17, dominios 4 y 6, en la versión confirmada de `HEAD:ZENTRIC.md`.

## Estado

[PROPUESTO] — pendiente de promoción según la gobernanza de estados del [índice de ADR](README.md).
