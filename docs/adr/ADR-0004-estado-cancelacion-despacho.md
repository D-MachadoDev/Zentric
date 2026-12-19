# ADR-0004: Estado de cancelación de despacho

```yaml
id: 0004
title: Estado general de cancelación con motivo (CancellationReason) en FulfillmentOrder
status: accepted
date: 2026-09-19
decided_by: owner del proyecto
supersedes: []
```

## Contexto

En versiones anteriores de la documentación del dominio aparecían dos nombres para el estado de cancelación de `FulfillmentOrder`: `Cancelled` y `CancelledByStockBreak`. Esta diferencia era documental; este ADR unifica la representación en `Cancelled` y registra el motivo por separado.

Tener estados específicos para cada motivo de cancelación (ej. `CancelledByUser`, `CancelledByStockBreak`) no escala bien si se agregan más motivos a futuro.

## Decisión

Se adopta el uso de un estado único y general `Cancelled` combinado con una propiedad adicional `CancellationReason`.

1. **Estado:** Se elimina `CancelledByStockBreak` de `FulfillmentStatus` y se utiliza únicamente `Cancelled`.
2. **Propiedad:** Se agrega `CancellationReason` (string o enum) a `FulfillmentOrder` para detallar el motivo exacto de la cancelación (ej. "Stock Fantasma").

## Alternativas consideradas

- **Estados múltiples (`CancelledByX`, `CancelledByY`):** Rechazado porque infla la máquina de estados y mezcla la transición lógica con el dato del motivo.

## Consecuencias

- **Positivas:** La máquina de estados de `FulfillmentOrder` es más limpia y extensible a nuevos motivos de cancelación sin alterar el enum.
- **Negativas:** Obliga a tener una propiedad adicional (`CancellationReason`) que solo tiene sentido cuando el estado es `Cancelled`.

## Documentos actualizados en la misma decisión

- Actualización de código en `FulfillmentStatus` y `FulfillmentOrder`.
---

## Regla vigente

**Este ADR registra por qué se tomó la decisión; no sustituye la especificación funcional.**
La especificación funcional vigente describe el ciclo de `FulfillmentOrder`; este ADR conserva
el motivo para representar la cancelación mediante un estado general y un motivo.

Si este documento y la especificación discrepan, prevalece la especificación y se actualiza este ADR.
