# ADR-0002: Clave del inventario: VariantId (SKU)

```yaml
id: 0002
title: La clave del inventario es VariantId (SKU)
status: accepted
date: 2026-09-17
decided_by: owner del proyecto
supersedes: []
```

## Contexto

La especificación de dominio definía la clave del inventario de dos formas
incompatibles:

- El [modelo de dominio compartido](../spec/frontend/zentric-domain-sdd.md):
  el inventario se lleva por `VariantId` ("Tiene su propio `VariantId` (que sirve
  como SKU para el inventario)"), y `Product.cs` define `ProductVariant` como entidad hija
  que "maneja las combinaciones (ej. Talla/Color)".
- La especificación anterior del Dominio 6: el inventario está
  "vinculado a un producto y una bodega". El código existente usaba
  `Inventory.ProductId`.

Esto bloqueaba el agregado de inventario, el `InventoryReservationService`, el
`OrderSplitterService` y los puertos de persistencia.

## Decisión

**El inventario se lleva por variante.** Se adopta el modelo de marketplace:

1. Se crea la entidad hija `ProductVariant` dentro del agregado `Product`
   (el agregado controla su ciclo de vida).
2. `ProductVariant.Id` **es** el `VariantId` y actúa como **SKU** (unidad de mantenimiento de existencias e identificador usado por el inventario).
3. `Inventory.VariantId` sustituye a `Inventory.ProductId`. La clave de stock es
   la pareja `(VariantId, WarehouseId)`.
4. La variante se compone de **atributos** (`VariantAttribute`: nombre + valor,
   ej. `Talla=M`, `Color=Rojo`), que representan las combinaciones de la spec.
5. El SKU es único **dentro del producto** (invariante del agregado). La unicidad
   global del SKU queda para la capa de persistencia (fase `Infrastructure`).

**No se decide** aquí si todo producto debe tener al menos una variante: esa era
la opción B3, no elegida. Se registra como pregunta abierta.

## Alternativas consideradas

| Alternativa | Decisión | Motivo |
|---|---|---|
| **B1. Inventario por `ProductId`** (sin `ProductVariant`) | **Rechazada** | Impide controlar stock por talla/color, que la spec de catálogo exige; obligaría a rehacer la clave al introducir variantes |
| **B2. Inventario por `VariantId`** (elegida) | **Aceptada** | Modelo de marketplace real; alinea catálogo, inventario y logística bajo el mismo identificador |
| **B3. `ProductVariant` obligatoria** (toda producto tiene ≥1 variante) | **Aplazada** | Coherente a largo plazo, pero decide sobre la obligatoriedad del catálogo, fuera del alcance de esta decisión. |

## Consecuencias

- **Positivas:** un único identificador (SKU) conecta catálogo, inventario,
  pedidos y logística; el stock se controla por combinación real de venta.
- **Negativas / costes:** el inventario exige que la variante exista antes de
  registrar stock; el catálogo y la reserva deben crearse con la variante como
  unidad. Las pruebas del agregado de inventario se migraron de `ProductId` a
  `VariantId`.
- **Deuda declarada:** `VariantId` y `ProductVariant.Id` son `Guid` planos, no un
  `record struct VariantId`. La conversión a IDs fuertemente tipados corresponde a
  G-07 / T-004 y se ejecuta de forma consistente para todo el dominio, no solo
  para este caso.
- **Impacto en datos:** ninguno; no hay persistencia ni datos productivos.
- **Riesgo abierto:** un producto físico sin variantes no puede tener inventario;
  debe resolverse antes de implementar `InventoryReservationService`.

## Documentos actualizados en la misma decisión

- El [modelo de dominio compartido](../spec/frontend/zentric-domain-sdd.md) documenta `ProductVariant`,
  `VariantId` y la clave compuesta del inventario.
- Código: `Zentric.Domain/Products/ProductVariant.cs`,
  `Zentric.Domain/Products/ValueObjects/VariantAttribute.cs`,
  `Zentric.Domain/Products/Product.cs`, `Zentric.Domain/Inventories/Inventory.cs`
  y las pruebas correspondientes en `Zentric.Tests`.

## Estado

`accepted` — vigente. Sustituye a la clave `ProductId` del inventario.
---

## Regla vigente

**Este ADR registra por qué se tomó la decisión; no sustituye la especificación funcional.**
La especificación funcional describe las reglas vigentes y este documento conserva el motivo de la decisión.

Si este documento y la especificación discrepan, prevalece la especificación y se actualiza este ADR.
