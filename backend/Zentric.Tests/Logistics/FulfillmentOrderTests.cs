using Xunit;
using Zentric.Domain.Logistics;
using Zentric.Domain.Logistics.Enums;
using System;

namespace Zentric.Tests.Logistics
{
    public class FulfillmentOrderTests
    {
        [Fact]
        public void Constructor_Valid_CreatesOrderInPendingPack()
        {
            var order = new FulfillmentOrder(Guid.NewGuid(), Guid.NewGuid());
            Assert.Equal(FulfillmentStatus.PendingPack, order.Status);
        }

        [Fact]
        public void Pack_WhenPendingPack_ChangesStatusToPacked()
        {
            var order = new FulfillmentOrder(Guid.NewGuid(), Guid.NewGuid());
            order.Pack();
            Assert.Equal(FulfillmentStatus.Packed, order.Status);
        }

        [Fact]
        public void Dispatch_WhenPacked_ChangesStatusToDispatched()
        {
            var order = new FulfillmentOrder(Guid.NewGuid(), Guid.NewGuid());
            order.Pack();
            order.Dispatch();
            Assert.Equal(FulfillmentStatus.Dispatched, order.Status);
        }

        [Fact]
        public void Deliver_WhenDispatched_ChangesStatusToDelivered()
        {
            var order = new FulfillmentOrder(Guid.NewGuid(), Guid.NewGuid());
            order.Pack();
            order.Dispatch();
            order.Deliver();
            Assert.Equal(FulfillmentStatus.Delivered, order.Status);
        }

        [Fact]
        public void CancelDueToNoStock_WhenPendingPack_ChangesStatusToCancelled()
        {
            var order = new FulfillmentOrder(Guid.NewGuid(), Guid.NewGuid());
            order.CancelDueToNoStock();
            Assert.Equal(FulfillmentStatus.Cancelled, order.Status);
        }

        [Fact]
        public void CancelDueToNoStock_WhenDispatched_Throws()
        {
            var order = new FulfillmentOrder(Guid.NewGuid(), Guid.NewGuid());
            order.Pack();
            order.Dispatch();
            Assert.Throws<InvalidOperationException>(() => order.CancelDueToNoStock());
        }

        [Fact]
        public void CancelBeforePayment_WhenPendingPack_TransitionsToCancelledWithoutEvents()
        {
            var order = new FulfillmentOrder(Guid.NewGuid(), Guid.NewGuid());

            order.CancelBeforePayment("Cancelled by buyer.");

            Assert.Equal(FulfillmentStatus.Cancelled, order.Status);
            Assert.Equal("Cancelled by buyer.", order.CancellationReason);
            Assert.Empty(order.DomainEvents);
        }

        [Fact]
        public void CancelBeforePayment_WhenAlreadyCancelled_IsIdempotentAndEmitsNoEvents()
        {
            var order = new FulfillmentOrder(Guid.NewGuid(), Guid.NewGuid());
            order.CancelBeforePayment("Cancelled by buyer.");

            order.CancelBeforePayment("Checkout reservation expired.");

            Assert.Equal(FulfillmentStatus.Cancelled, order.Status);
            Assert.Equal("Cancelled by buyer.", order.CancellationReason);
            Assert.Empty(order.DomainEvents);
        }

        [Theory]
        [InlineData(FulfillmentStatus.Packed)]
        [InlineData(FulfillmentStatus.Dispatched)]
        [InlineData(FulfillmentStatus.Delivered)]
        public void CancelBeforePayment_WhenNotPendingPack_Throws(FulfillmentStatus targetStatus)
        {
            var order = new FulfillmentOrder(Guid.NewGuid(), Guid.NewGuid());
            order.Pack();
            if (targetStatus is FulfillmentStatus.Dispatched or FulfillmentStatus.Delivered)
            {
                order.Dispatch();
            }

            if (targetStatus == FulfillmentStatus.Delivered)
            {
                order.Deliver();
            }

            Assert.Throws<InvalidOperationException>(() => order.CancelBeforePayment("Cancelled by buyer."));
        }

        [Theory]
        [InlineData("")]
        [InlineData("   ")]
        public void CancelBeforePayment_WhenReasonIsWhitespace_Throws(string reason)
        {
            var order = new FulfillmentOrder(Guid.NewGuid(), Guid.NewGuid());
            Assert.Throws<ArgumentException>(() => order.CancelBeforePayment(reason));
        }

        [Fact]
        public void CancelBeforePayment_BlocksSubsequentPackAndCancelDueToNoStock()
        {
            var order = new FulfillmentOrder(Guid.NewGuid(), Guid.NewGuid());
            order.CancelBeforePayment("Checkout reservation expired.");

            Assert.Throws<InvalidOperationException>(() => order.Pack());
            Assert.Throws<InvalidOperationException>(() => order.CancelDueToNoStock());
            Assert.Empty(order.DomainEvents);
        }
    }
}
