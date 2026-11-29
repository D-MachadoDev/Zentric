using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using Zentric.Application.Common.Messaging;
using Zentric.Application.Common.Models;
using Zentric.Application.Common.Ports;
using Zentric.Domain.Products;
using Zentric.Domain.Products.Ports;

namespace Zentric.Application.Catalog.Commands
{
    public record ReviewDto(
        Guid Id,
        Guid ProductId,
        Guid UserId,
        int Rating,
        string? Comment,
        DateTime CreatedAt,
        string? BuyerName = null,
        IReadOnlyList<string>? ImageUrls = null);

    public record CreateProductReviewCommand(
        Guid ProductId,
        Guid UserId,
        int Rating,
        string? Comment,
        string? BuyerName = null,
        IReadOnlyList<string>? ImageUrls = null) : IRequest<Result<ReviewDto>>;

    public class CreateProductReviewCommandHandler : IRequestHandler<CreateProductReviewCommand, Result<ReviewDto>>
    {
        private readonly IProductRepository _productRepository;
        private readonly IReviewRepository _reviewRepository;
        private readonly IUnitOfWork _unitOfWork;

        public CreateProductReviewCommandHandler(
            IProductRepository productRepository,
            IReviewRepository reviewRepository,
            IUnitOfWork unitOfWork)
        {
            _productRepository = productRepository ?? throw new ArgumentNullException(nameof(productRepository));
            _reviewRepository = reviewRepository ?? throw new ArgumentNullException(nameof(reviewRepository));
            _unitOfWork = unitOfWork ?? throw new ArgumentNullException(nameof(unitOfWork));
        }

        public async Task<Result<ReviewDto>> Handle(CreateProductReviewCommand request, CancellationToken cancellationToken)
        {
            var product = await _productRepository.GetByIdAsync(request.ProductId, cancellationToken);
            if (product is null)
            {
                return Result<ReviewDto>.NotFound($"Product with ID '{request.ProductId}' was not found.");
            }

            var existingReview = await _reviewRepository.GetByProductAndUserAsync(request.ProductId, request.UserId, cancellationToken);

            Review persistedReview;
            if (existingReview is not null)
            {
                existingReview.Update(request.Rating, request.Comment, request.BuyerName, request.ImageUrls);
                await _reviewRepository.UpdateAsync(existingReview, cancellationToken);
                persistedReview = existingReview;
            }
            else
            {
                persistedReview = new Review(
                    request.ProductId,
                    request.UserId,
                    request.Rating,
                    request.Comment,
                    request.BuyerName,
                    request.ImageUrls);
                await _reviewRepository.AddAsync(persistedReview, cancellationToken);
            }

            // Recalcular promedio y conteo desde la tabla real de reseñas evita deriva incremental y conteos fantasma.
            var (averageRating, reviewsCount) = await _reviewRepository.GetRatingSummaryByProductIdAsync(request.ProductId, cancellationToken);
            product.SetRatingMetrics(averageRating, reviewsCount);

            await _productRepository.UpdateAsync(product, cancellationToken);
            await _unitOfWork.SaveChangesAsync(cancellationToken);

            return Result<ReviewDto>.Success(new ReviewDto(
                persistedReview.Id,
                persistedReview.ProductId,
                persistedReview.UserId,
                persistedReview.Rating,
                persistedReview.Comment,
                persistedReview.CreatedAt,
                persistedReview.BuyerName,
                persistedReview.ImageUrls));
        }
    }
}
