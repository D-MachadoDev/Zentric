# ADR-0019 — Cierre de decisiones de la capa Domain

- **Estado:** Aceptado
- **Fecha:** 2026-10-03
- **Dictado por:** Owner (grill de cierre de la capa Domain)

## Contexto
La auditoría de la especificación de Dominio contra el código dejó ocho reglas y estados que el documento
describía pero el código no cumplía, o que eran **inventos nuestros** sin respaldo en la especificación.
La especificación funcional es la fuente de las reglas: cada decisión de aquí la respeta y, cuando ya
estaba descrita, la aplica.

## Decisiones

1. **Ciclo del pedido maestro** (PED-05): el pedido refleja el **mínimo común** de sus despachos — `Dispatched` cuando todos lo están, `Delivered` cuando todos están entregados. *(Ley: Dominio 7, «Despachado: salida física de la bodega» / «Entregado / Finalizado».)*
2. **Precio congelado** (PED-04): el checkout reescribe el precio de la línea con el del catálogo y lo **congela**. *(Ley: Dominio 7, el checkout «congela precio».)* Antes lo mandaba el cliente sin corregirlo. **Precisión de [ADR-0020](ADR-0020-precio-congelado-y-credito-parcial-por-linea.md) (2026-10-04):** el precio lo pone el servidor tomándolo de `Product.Price`, se congela al **añadir la línea al carrito** (no en el checkout) y el contrato de alta de línea ya no admite precio ni vendedor.
3. **Entrega digital** (CAT-02): el pago aprobado marca el digital como **entregado** y deja constancia con fecha. *(Ley: Dominio 5 y CAT-02, «entrega inmediata tras pago».)*
4. **Cancelación parcial por «Stock Fantasma»** (EXC-01): se cancela únicamente el despacho afectado y se acreditan únicamente las líneas afectadas; los demás despachos continúan. El pedido completo pasa a `Cancelled` únicamente cuando se cumple la resolución total y el crédito completo de [ADR-0022](ADR-0022-pedido-resuelto-pasa-a-cancelled.md). «Retracto Temprano» era una etiqueta errónea para este caso; no se define aquí una regla separada de retracto.
5. **Ajuste de stock** (INV-04): solo el **Administrador** ajusta, siempre con motivo escrito. *(Ley: Dominio 6 lista el movimiento «Ajuste»; el Vendedor ya tiene «Ingreso».)*
6. **Bloqueo en cascada** (INV-05): bloquear al vendedor **suspende sus productos** y el checkout rechaza carritos con producto suspendido; lo ya pagado no se toca. *(Ley: Dominio 5 define el estado `Suspendido`; la especificación no encadena estados, esta regla solo conecta los que ya existen.)* **> [ENMIENDA — DECISIÓN DE ARQUITECTURA 2026-10-04, ver [sección Enmiendas](#enmiendas):]** la cascada **se retiró**. Bloquear ya no toca el catálogo: los productos del Vendedor siguen `Published` y quien impide la venta es la política de autorización en el checkout. Manda INV-05 tal como quedó el 2026-10-04.
7. **Evento `CartExpiredDomainEvent`**: se **emite** al vencer el carrito (`OrderId` + fecha de expiración), para que las notificaciones futuras lo reciban.
8. **Factura maestra anulada** (FAC-02): `Anulled` solo cuando el Administrador marca el comprobante como rechazado o vencido por tiempo, y el motivo queda en el comprobante. *(Ley: Dominio 9, «validación de transacciones».)*

## Alternativas descartadas
- Mover el pedido maestro con el **primer** despacho: haría que un pedido con un paquete pendiente se viera «Entregado».
- **Estado nuevo** «Anulado por Vendedor»: contradice el ciclo de la especificación y RG-11.
- **Cascada total** (bloquear vendedor cancela pedidos y carritos): rompe pedidos ya pagados.
- **Borrar** el evento huérfano y el estado `Anulled`: se pierde la costura con módulos futuros y la constancia de una caída real.

## Cambios de código pendientes al registrar esta decisión

Esta lista describe el estado anotado al redactar el ADR el 2026-10-03; no confirma qué sigue pendiente hoy. Comprueba el código y sus pruebas actuales antes de afirmar el estado de implementación.

`CustomerOrder.Dispatch/Deliver` con recálculo por despachos · precio de línea reescrito en el checkout ·
registro de entrega digital · `CancelDueToNoStock` con motivo «Stock Fantasma» · comando de ajuste de
stock (Admin + motivo) · ~~comando `SuspendProduct` + verificación de producto suspendido en el checkout~~
**(retirado por la enmienda del 2026-10-04: ahora es comando de bloqueo de Vendedor + rechazo en el
checkout)** · `CartExpiredDomainEvent` emitido por `CheckoutTimeoutService` (payload con fecha) ·
comando de anulación de factura maestra.

## Seguimiento de implementación revisado el 2026-12-11

La sección anterior conserva la lista histórica. Este seguimiento separa lo implementado de lo reemplazado por decisiones posteriores y de lo que aún necesita definición.

| Punto | Estado actual observado | Evidencia |
|---|---|---|
| 1. Sincronizar el estado del pedido con sus despachos | Implementado; las pruebas focalizadas pasaron. | [OrderFulfillmentProgressSynchronizer.cs](../../backend/Zentric.Domain/Orders/Services/OrderFulfillmentProgressSynchronizer.cs), [OrderFulfillmentProgressSynchronizerTests.cs](../../backend/Zentric.Tests/Domain/Orders/OrderFulfillmentProgressSynchronizerTests.cs) |
| 2. Congelar el precio de la línea | La decisión original quedó precisada por ADR-0020: el precio se congela al añadir la línea, no en checkout. La implementación y prueba focalizada existen. | [ADR-0020](ADR-0020-precio-congelado-y-credito-parcial-por-linea.md), [AddOrderItemCommand.cs](../../backend/Zentric.Application/Orders/Commands/AddOrderItemCommand.cs), [AddOrderItemCommandHandlerTests.cs](../../backend/Zentric.Tests/Application/Orders/AddOrderItemCommandHandlerTests.cs) |
| 3. Registrar la entrega digital | Implementado al pagar; la prueba focalizada pasó. | [PayOrderCommand.cs](../../backend/Zentric.Application/Orders/Commands/PayOrderCommand.cs), [PayOrderCommandHandlerTests.cs](../../backend/Zentric.Tests/Application/Orders/PayOrderCommandHandlerTests.cs) |
| 4. Cancelar por falta de stock | El término confirmado es «Stock Fantasma»; el dominio asigna ese motivo al cancelar un despacho. Esta evidencia no verifica por sí sola el flujo completo de resolución parcial del pedido. | [FulfillmentOrder.cs](../../backend/Zentric.Domain/Logistics/FulfillmentOrder.cs), [FulfillmentOrderTests.cs](../../backend/Zentric.Tests/Logistics/FulfillmentOrderTests.cs), [ADR-0004](ADR-0004-estado-cancelacion-despacho.md), [ADR-0022](ADR-0022-pedido-resuelto-pasa-a-cancelled.md) |
| 5. Permitir ajustes solo al Administrador | Reemplazado por ADR-0021: el ajuste se basa en evidencia y el Administrador audita. La política actual permite Administrador y Supervisor para el conteo físico. La matriz de autorización pasó sus pruebas focalizadas. | [ADR-0021](ADR-0021-ajuste-de-stock-sin-cuello-de-botella.md), [AuthorizationPolicies.cs](../../backend/Zentric.Api/Security/AuthorizationPolicies.cs), [EndpointAuthorizationMatrixTests.cs](../../backend/Zentric.Tests/Presentation/EndpointAuthorizationMatrixTests.cs) |
| 6. Bloquear al vendedor sin suspender sus productos y rechazar la compra | Implementado; las pruebas focalizadas pasaron. | [BlockUserCommand.cs](../../backend/Zentric.Application/Users/Commands/BlockUserCommand.cs), [CheckoutOrderCommandHandler.cs](../../backend/Zentric.Application/Orders/Commands/CheckoutOrderCommandHandler.cs), [CheckoutOrderCommandHandlerTests.cs](../../backend/Zentric.Tests/Application/Orders/CheckoutOrderCommandHandlerTests.cs) |
| 7. Emitir `CartExpiredDomainEvent` con fecha | Implementado; la prueba focalizada pasó. | [CheckoutTimeoutService.cs](../../backend/Zentric.Infrastructure/BackgroundServices/CheckoutTimeoutService.cs), [CheckoutTimeoutServiceTests.cs](../../backend/Zentric.Tests/BackgroundServices/CheckoutTimeoutServiceTests.cs) |
| 8. Anular la factura maestra con motivo | Implementado; la prueba focalizada pasó. | [AnnullMasterInvoiceCommand.cs](../../backend/Zentric.Application/Billing/Commands/AnnullMasterInvoiceCommand.cs), [BillingBranchCoverageTests.cs](../../backend/Zentric.Tests/Application/Billing/BillingBranchCoverageTests.cs) |

Verificación focalizada ejecutada el 2026-12-11:

```bash
dotnet test backend/Zentric.slnx -c Release --no-restore --filter "FullyQualifiedName~OrderFulfillmentProgressSynchronizerTests|FullyQualifiedName~AddOrderItemCommandHandlerTests|FullyQualifiedName~PayOrderCommandHandlerTests|FullyQualifiedName~AdjustInventoryCommandHandlerTests|FullyQualifiedName~BlockActivateUserCommandHandlerTests|FullyQualifiedName~CheckoutOrderCommandHandlerTests|FullyQualifiedName~CheckoutTimeoutServiceTests|FullyQualifiedName~BillingBranchCoverageTests|FullyQualifiedName~FulfillmentOrderTests"
# 70/70 pruebas aprobadas

dotnet test backend/Zentric.slnx -c Release --no-restore --filter "FullyQualifiedName~EndpointAuthorizationMatrixTests"
# 8/8 pruebas aprobadas
```

Estos resultados no equivalen a ejecutar toda la suite ni pruebas E2E.

## Enmiendas

| Fecha | Decisión enmendada | Qué cambió | Quién |
|---|---|---|---|
| **2026-10-04** | **6 (bloqueo en cascada)** | **Retirada la cascada.** Bloquear a un Vendedor **no** suspende sus productos: siguen `Published` y el que impide su venta es la política de autorización, verificada en el checkout. `User` no emite eventos y `Product.Suspend()` deja de formar parte de INV-05. Lo ya pagado sigue sin tocarse (RG-11). Sustituye el texto original de este ADR. | Owner · registro en INV-05 |
| **2026-12-11** | **4 (cancelación por falta de stock)** | **Corregida la lista histórica:** «Retracto Temprano» era un error. El motivo aplicable al quiebre de stock es «Stock Fantasma»; no se define una regla separada de retracto. | Owner · confirmación en conversación |

## Trazabilidad
`06-business-rules.md` (PED-04, PED-05, CAT-02, INV-04, INV-05, EXC-03, FAC-02) ·
`07-lifecycle.md` · `04-domain-events.md` ·
`services/checkout-timeout-service.md` ·
[ADR-0018](ADR-0018-devoluciones-confianza-recepcion-responsabilidad.md)
