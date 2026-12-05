using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Zentric.Domain.Logistics;
using Zentric.Domain.Logistics.Ports;
using Zentric.Domain.Orders.Ports;
using Zentric.Domain.Orders.Services;

namespace Zentric.Application.Logistics.Commands
{
    /// <summary>
    /// Sincroniza el estado agregado del pedido maestro tras una transición en uno de sus despachos.
    /// </summary>
    internal static class FulfillmentMasterOrderSync
    {
        public static async Task SynchronizeAsync(
            FulfillmentOrder changed,
            ICustomerOrderRepository customerOrderRepository,
            IFulfillmentOrderRepository fulfillmentOrderRepository,
            OrderFulfillmentProgressSynchronizer progressSynchronizer,
            CancellationToken cancellationToken)
        {
            var masterOrder = await customerOrderRepository.GetByIdAsync(changed.CustomerOrderId, cancellationToken);
            if (masterOrder == null)
            {
                return;
            }

            var statusBeforeSync = masterOrder.Status;

            var siblings = await fulfillmentOrderRepository.GetByCustomerOrderIdAsync(
                changed.CustomerOrderId, cancellationToken);

            // El despacho recién cambiado todavía no está persistido: la consulta devuelve
            // su estado anterior, así que se sustituye por el estado en memoria.
            var statuses = siblings
                .Where(f => f.Id != changed.Id)
                .Select(f => f.Status)
                .Append(changed.Status)
                .ToList();

            progressSynchronizer.Synchronize(masterOrder, statuses);

            if (masterOrder.Status != statusBeforeSync)
            {
                await customerOrderRepository.UpdateAsync(masterOrder, cancellationToken);
            }
        }
    }
}
