# ADR-0005: Modelado del Carrito de Compras

```yaml
id: 0005
title: El Carrito es el estado inicial del Agregado CustomerOrder
status: accepted
date: 2026-09-19
decided_by: owner del proyecto
supersedes: []
```

## Contexto

Los documentos de especificación discrepaban sobre la naturaleza del Carrito de Compras (`Cart`):
- Algunos documentos lo listaban como un estado de `CustomerOrder` (`OrderStatus.Cart`).
- Otros no lo incluían en el ciclo de vida del pedido, sugiriendo implícitamente un agregado separado.

Además, la regla PED-01 establece un límite de 15 minutos para las reservas preventivas de un pedido.

## Decisión

1. **`Cart` como estado:** `Cart` es el estado inicial del agregado `CustomerOrder`. No se creará un agregado `Cart` independiente.
2. **Ciclo de vida:** Un `CustomerOrder` nace en estado `Cart`. Luego avanza a `PendingPayment` cuando el cliente inicia el proceso de checkout.
3. **Expiración:** Para aplicar el límite de 15 minutos (PED-01), el `CustomerOrder` registrará su fecha de creación (`CreatedAt` o `ExpiresAt`). El sistema rechazará transiciones al checkout si han pasado más de 15 minutos desde su creación.

## Alternativas consideradas

- **Agregado Independiente (`Cart`):** Rechazado. Separar el carrito del pedido requería mapear los ítems del carrito a un nuevo pedido al hacer el checkout, lo que duplica modelos y esfuerzo, siendo innecesario en este dominio.

## Consecuencias

- **Positivas:** Modelo simplificado. `CustomerOrder` traza todo el historial desde la intención de compra.
- **Negativas:** Puede haber muchos registros de `CustomerOrder` abandonados en estado `Cart` en la base de datos (requerirá un job de limpieza o soft-delete en el futuro).

## Documentos actualizados en la misma decisión

- Actualización de código en `OrderStatus.cs` y `CustomerOrder.cs`.
---

## Regla vigente

**Este ADR registra por qué se tomó la decisión; no sustituye la especificación funcional.**
La regla vigente del carrito y el checkout está en el [modelo de dominio compartido](../spec/frontend/zentric-domain-sdd.md); este ADR conserva el motivo para modelar `Cart` como estado de `CustomerOrder`.

Si este documento y la especificación discrepan, prevalece la especificación y se actualiza este ADR.
