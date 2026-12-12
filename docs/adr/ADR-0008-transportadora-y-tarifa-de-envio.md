# ADR-0008: Envío: transportadora propia, tarifa a definir, sin implementación

```yaml
id: 0008
title: Política de envío decidida y aplazada; no se implementa código todavía
status: accepted (implementation deferred)
date: 2026-09-27
decided_by: owner del proyecto
```

## Contexto

El invariante 7 ya presupone una `FlatShippingFee` (Tarifa Plana de Envío) dentro
del total del `CustomerOrder`, y la entidad `Shipment` ya existe para una guía por bodega de
origen. Pero **falta decidir la política concreta**: quién transporta, cuánto cuesta el envío y
quién lo paga.

La especificación funcional disponible entonces **no mencionaba** envío, transportadora, guía
ni costo. Este ADR no pretende inventar una regla: registra una decisión de negocio tomada por el Owner.

## Anexo funcional - DICTADO POR OWNER (2026-09-27)

1. **Transportadora:** la propia Zentric. Una única transportadora, de nombre "Zentric".
2. **Número de guía:** obligatorio. Se genera **sí o sí** en cada despacho; no es opcional ni
   queda pendiente de un tercero.
3. **Quién paga el envío:** **lo paga el cliente**, no Zentric. El envío noAbsorbe margen de
   la plataforma.
4. **Tarifa:** **tarifa fija**. No se calcula por peso ni por tamaño, porque el sistema no
   modela ubicación geográfica y no puede calcular una tarifa realista por dimensión.
5. **Implementación:** **aplazada**. No habrá módulo de envío en el corto plazo; el Owner
   estima que la funcionalidad llegará **en algunos años**.

## Consecuencias

**Lo que este ADR NO hace:** no añade código, endpoints, columnas ni migraciones de envío.
El Owner decidió explícitamente aplazar la implementación, y escribir código ahora sería
construir algo que todavía no se sabe cómo se cobrará.

**Lo que sí fija, para que no se pierda:**

| Decisión | Efecto futuro |
|---|---|
| Transportadora única Zentric | No habrá integración con terceros; el modelo de guías es propio |
| Guía obligatoria | `Shipment` debe tener guía **no nula** cuando se implemente |
| Lo paga el cliente | El envío se agrega al total del pedido como línea aparte, no como comisión |
| Tarifa fija | No se necesita peso, volumen ni matriz de zonas, lo que simplifica el modelo |
| Sin implementación | `FlatShippingFee` sigue siendo una decisión de diseño documentada, no una funcionalidad |

**Deuda que este ADR deja explícita:** la tarifa fija **no tiene valor definido**. Cuando se
implemente, el Owner deberá dictar la cifra y si cambia por zona, por peso o por promoción.
Hasta ese momento, ningún código debe asumir un importe de envío.

## Nota de alcance

El lote 5 del plan de trabajo contemplaba implementar envío. Se cierra **sin código**, en
respeto de la decisión 5. Si cambia de opinión, este ADR es el punto de partida y
debe actualizarse antes de escribir la primera línea de implementación.
---

## Regla vigente

**Este ADR registra la decisión de negocio y su aplazamiento.** No implica que exista una
funcionalidad implementada ni que la especificación defina una tarifa concreta.
