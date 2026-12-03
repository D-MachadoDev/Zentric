using System;
using Zentric.Domain.Returns;

namespace Zentric.Domain.Returns.Services
{
    public sealed class ReturnsApprovalService
    {
        [System.Diagnostics.CodeAnalysis.SuppressMessage("Performance", "CA1822:Mark members as static", Justification = "Stateless DDD domain service injected via DI.")]
        public void ApproveReturn(ReturnRequest returnRequest, bool isSameWarehouseAndVendor)
        {
            ArgumentNullException.ThrowIfNull(returnRequest);

            returnRequest.ApproveByVendor(isSameWarehouseAndVendor);
        }
    }
}
