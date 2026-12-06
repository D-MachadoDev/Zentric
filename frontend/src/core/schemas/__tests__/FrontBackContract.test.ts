import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  getSellerPayoutsHistory,
  getSellerPayoutsSummary,
  getSellerProfile,
} from '../../../features/seller/sellerApi';
import { HttpClient } from '../../api/HttpClient';
import { MemorySessionAdapter } from '../../session/MemorySessionAdapter';
import {
  FulfillmentStatus,
  InvoiceType,
  OrderStatus,
  ProblemDetailsError,
  ProductStatus,
  ProductType,
  ReturnStatus,
  UserRole,
  WarehouseType,
} from '../../types';

// ── Esquemas Zod espejo 1:1 de los contratos C# System.Text.Json (camelCase) ──

const UserRoleEnumSchema = z.enum([
  UserRole.Buyer,
  UserRole.Seller,
  UserRole.Administrator,
  UserRole.Supervisor,
  UserRole.LogisticsOperator,
]);

const OrderStatusEnumSchema = z.enum([
  OrderStatus.Cart,
  OrderStatus.PendingPayment,
  OrderStatus.Paid,
  OrderStatus.Dispatched,
  OrderStatus.Delivered,
  OrderStatus.Cancelled,
]);

const FulfillmentStatusEnumSchema = z.enum([
  FulfillmentStatus.PendingPack,
  FulfillmentStatus.Packed,
  FulfillmentStatus.Dispatched,
  FulfillmentStatus.Delivered,
  FulfillmentStatus.Cancelled,
]);

const ReturnStatusEnumSchema = z.enum([
  ReturnStatus.Requested,
  ReturnStatus.Approved,
  ReturnStatus.Rejected,
  ReturnStatus.Refunded,
]);

const ProductTypeEnumSchema = z.enum([ProductType.Physical, ProductType.Digital]);

const ProductStatusEnumSchema = z.enum([
  ProductStatus.Published,
  ProductStatus.Suspended,
  ProductStatus.Discontinued,
]);

const InvoiceTypeEnumSchema = z.enum([
  InvoiceType.Master,
  InvoiceType.ZentricDetail,
  InvoiceType.VendorDetail,
]);

const WarehouseTypeEnumSchema = z.enum([WarehouseType.Marketplace, WarehouseType.Vendor]);

const AuthTokenResponseSchema = z.object({
  token: z.string().min(1),
  expiresAt: z.string().min(1),
  userId: z.string().uuid(),
  email: z.string().email(),
  fullName: z.string().min(1),
  role: UserRoleEnumSchema,
});

const CurrentUserResponseSchema = z.object({
  userId: z.string().min(1),
  email: z.string(),
  fullName: z.string(),
  role: UserRoleEnumSchema,
});

const ProductVariantAttributeDtoSchema = z.object({
  name: z.string(),
  value: z.string(),
});

const ProductVariantDtoSchema = z.object({
  id: z.string().uuid(),
  sku: z.string(),
  canBeSold: z.boolean(),
  availableStock: z.number().int().nonnegative(),
  attributes: z.array(ProductVariantAttributeDtoSchema).nullable().optional(),
  price: z.number().nullable().optional(),
});

const ProductDtoSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  description: z.string(),
  price: z.number(),
  currency: z.string(),
  vendorId: z.string().uuid(),
  type: ProductTypeEnumSchema,
  status: ProductStatusEnumSchema,
  variants: z.array(ProductVariantDtoSchema),
  createdAt: z.string(),
  imageUrl: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  averageRating: z.number(),
  reviewsCount: z.number().int().nonnegative(),
});

function pagedResultSchema<T extends z.ZodTypeAny>(itemSchema: T) {
  return z.object({
    items: z.array(itemSchema),
    page: z.number().int().nonnegative(),
    size: z.number().int().positive(),
    totalItems: z.number().int().nonnegative(),
    totalPages: z.number().int().nonnegative(),
    hasPrevious: z.boolean(),
    hasNext: z.boolean(),
  });
}

const OrderItemDtoSchema = z.object({
  id: z.string().uuid(),
  variantId: z.string().uuid(),
  quantity: z.number().int().positive(),
  unitPrice: z.number(),
  totalPrice: z.number(),
  productName: z.string().nullable().optional(),
  sku: z.string().nullable().optional(),
  imageUrl: z.string().nullable().optional(),
  vendorName: z.string().nullable().optional(),
  productId: z.string().uuid().nullable().optional(),
});

const OrderDtoSchema = z.object({
  id: z.string().uuid(),
  buyerId: z.string().uuid(),
  status: OrderStatusEnumSchema,
  totalAmount: z.number(),
  currency: z.string(),
  items: z.array(OrderItemDtoSchema),
  createdAt: z.string(),
  expiresAt: z.string(),
  canStillPay: z.boolean(),
});

const OrderListItemDtoSchema = z.object({
  id: z.string().uuid(),
  status: OrderStatusEnumSchema,
  currency: z.string(),
  totalAmount: z.number(),
  items: z.array(OrderItemDtoSchema),
  itemCount: z.number().int().nonnegative(),
  buyerId: z.string().uuid().nullable(),
  createdAt: z.string(),
  expiresAt: z.string().nullable().optional(),
  canStillPay: z.boolean(),
});

const SellerOrderViewDtoSchema = z
  .object({
    id: z.string().uuid(),
    status: OrderStatusEnumSchema,
    currency: z.string(),
    items: z.array(OrderItemDtoSchema),
    vendorSubtotal: z.number(),
    createdAt: z.string(),
  })
  .strict();

const FulfillmentOrderDtoSchema = z.object({
  id: z.string().uuid(),
  customerOrderId: z.string().uuid(),
  vendorId: z.string().uuid(),
  status: FulfillmentStatusEnumSchema,
  cancellationReason: z.string().nullable(),
  shipments: z.array(
    z.object({
      id: z.string().uuid(),
      warehouseId: z.string().uuid(),
      trackingNumber: z.string(),
    }),
  ),
  createdAt: z.string(),
});

const ReturnRequestDtoSchema = z.object({
  id: z.string().uuid(),
  customerOrderId: z.string().uuid(),
  variantId: z.string().uuid(),
  warehouseId: z.string().uuid(),
  quantity: z.number().int().positive(),
  status: ReturnStatusEnumSchema,
  isGoodCondition: z.boolean(),
  vendorApproved: z.boolean(),
  createdAt: z.string(),
  productName: z.string().nullable().optional(),
  vendorId: z.string().uuid().nullable().optional(),
});

const InvoiceDtoSchema = z.object({
  id: z.string().uuid(),
  customerOrderId: z.string().uuid(),
  vendorId: z.string().uuid().nullable(),
  type: InvoiceTypeEnumSchema,
  totalAmount: z.number(),
  currency: z.string(),
  issuedAt: z.string(),
});

const InventoryDtoSchema = z.object({
  id: z.string().uuid(),
  variantId: z.string().uuid(),
  warehouseId: z.string().uuid(),
  availableQuantity: z.number().int().nonnegative(),
  reservedQuantity: z.number().int().nonnegative(),
  usedQuantity: z.number().int().nonnegative(),
  damagedQuantity: z.number().int().nonnegative(),
  productName: z.string(),
  sku: z.string(),
});

const AdjustInventoryResultSchema = z.object({
  adjustmentId: z.string().uuid(),
  inventoryId: z.string().uuid(),
  previousAvailableQuantity: z.number().int().nonnegative(),
  newAvailableQuantity: z.number().int().nonnegative(),
  adjustedQuantity: z.number().int(),
  reason: z.string(),
  countedAt: z.string(),
});

const WarehouseDtoSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  location: z.string(),
  capacity: z.number().int().nonnegative(),
  type: WarehouseTypeEnumSchema,
  vendorId: z.string().uuid().nullable(),
  isActive: z.boolean(),
  createdAt: z.string(),
});

const UserDtoSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  email: z.string().email(),
  role: UserRoleEnumSchema,
  identityDocument: z.string(),
  isActive: z.boolean(),
  createdAt: z.string(),
});

const AddressDtoSchema = z.object({
  street: z.string(),
  city: z.string(),
  state: z.string(),
  zipCode: z.string(),
  country: z.string(),
});

const UserProfileDtoSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  fullName: z.string(),
  documentNumber: z.string(),
  role: UserRoleEnumSchema,
  phone: z.string().nullable(),
  address: AddressDtoSchema.nullable(),
  street: z.string().nullable().optional(),
  city: z.string().nullable().optional(),
  state: z.string().nullable().optional(),
  zipCode: z.string().nullable().optional(),
  country: z.string().nullable().optional(),
});

const SellerProfileDtoSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  storeName: z.string(),
  logoUrl: z.string().nullable(),
  isVerified: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const SellerBankAccountDtoSchema = z.object({
  id: z.string().uuid(),
  bankName: z.string(),
  accountType: z.string(),
  accountNumber: z.string(),
  accountHolderName: z.string(),
  documentNumber: z.string(),
  updatedAt: z.string(),
});

const SellerPayoutSummaryDtoSchema = z.object({
  availableBalance: z.number(),
  pendingBalance: z.number(),
  totalPaidOut: z.number(),
  currency: z.string(),
  bankAccount: SellerBankAccountDtoSchema.nullable(),
  availableCredit: z.number(),
  totalSettled: z.number(),
  pendingOrdersCredit: z.number(),
});

const SellerPayoutDtoSchema = z.object({
  id: z.string().uuid(),
  amount: z.number(),
  currency: z.string(),
  status: z.string(),
  bankSummary: z.string(),
  requestedAt: z.string(),
  processedAt: z.string().nullable(),
  referenceNumber: z.string(),
});

const BuyerFavoriteItemDtoSchema = z.object({
  id: z.string().uuid(),
  productId: z.string().uuid(),
  productName: z.string(),
  price: z.number(),
  currency: z.string(),
  imageUrl: z.string().nullable(),
  availableQuantity: z.number().int().nonnegative(),
  averageRating: z.number(),
  reviewsCount: z.number().int().nonnegative(),
  createdAt: z.string(),
});

const ProblemDetailsSchema = z.object({
  status: z.number().int(),
  detail: z.string().min(1),
  title: z.string().optional(),
  type: z.string().optional(),
  instance: z.string().optional(),
  traceId: z.string().optional(),
});

const ValidationProblemDetailsSchema = z.object({
  type: z.string(),
  title: z.string().min(1),
  status: z.literal(400),
  errors: z.record(z.string(), z.array(z.string())),
  traceId: z.string().min(1),
});

describe('Paridad de contratos Front-Back (DTOs C# System.Text.Json, enums y ProblemDetails)', () => {
  const UUID_1 = '11111111-1111-4111-8111-111111111111';
  const UUID_2 = '22222222-2222-4222-8222-222222222222';
  const UUID_3 = '33333333-3333-4333-8333-333333333333';
  const UUID_4 = '44444444-4444-4444-8444-444444444444';
  const ISO = '2026-12-04T20:00:00Z';

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('valida serialización estricta de enumeraciones en PascalCase y rechaza valores numéricos o desconocidos', () => {
    expect(UserRoleEnumSchema.safeParse('LogisticsOperator').success).toBe(true);
    expect(UserRoleEnumSchema.safeParse(0).success).toBe(false);
    expect(UserRoleEnumSchema.safeParse('buyer').success).toBe(false);

    expect(OrderStatusEnumSchema.safeParse('PendingPayment').success).toBe(true);
    expect(OrderStatusEnumSchema.safeParse(1).success).toBe(false);

    expect(FulfillmentStatusEnumSchema.safeParse('PendingPack').success).toBe(true);
    expect(FulfillmentStatusEnumSchema.safeParse(2).success).toBe(false);

    expect(ReturnStatusEnumSchema.safeParse('Refunded').success).toBe(true);
    expect(ReturnStatusEnumSchema.safeParse(3).success).toBe(false);

    expect(ProductTypeEnumSchema.safeParse('Physical').success).toBe(true);
    expect(ProductStatusEnumSchema.safeParse('Suspended').success).toBe(true);
    expect(InvoiceTypeEnumSchema.safeParse('VendorDetail').success).toBe(true);
    expect(WarehouseTypeEnumSchema.safeParse('Marketplace').success).toBe(true);
  });

  it('valida todos los DTOs canónicos del backend contra sus esquemas Zod en camelCase', () => {
    expect(
      AuthTokenResponseSchema.parse({
        token: 'eyJhbGciOiJIUzI1NiJ9.payload.sig',
        expiresAt: ISO,
        userId: UUID_1,
        email: 'buyer@zentric.co',
        fullName: 'Laura Pérez',
        role: 'Buyer',
      }).role,
    ).toBe(UserRole.Buyer);

    expect(
      CurrentUserResponseSchema.parse({
        userId: UUID_1,
        email: 'buyer@zentric.co',
        fullName: 'Laura Pérez',
        role: 'Buyer',
      }).userId,
    ).toBe(UUID_1);

    const product = {
      id: UUID_1,
      name: 'Auriculares Studio',
      description: 'Cancelación activa',
      price: 350000,
      currency: 'COP',
      vendorId: UUID_2,
      type: 'Physical',
      status: 'Published',
      variants: [
        {
          id: UUID_3,
          sku: 'AUR-BLK-01',
          canBeSold: true,
          availableStock: 12,
          attributes: [{ name: 'Color', value: 'Negro' }],
          price: 350000,
        },
      ],
      createdAt: ISO,
      imageUrl: 'https://cdn.zentric.co/aur.webp',
      category: 'Audio',
      averageRating: 4.8,
      reviewsCount: 14,
    };

    expect(
      pagedResultSchema(ProductDtoSchema).parse({
        items: [product],
        page: 0,
        size: 20,
        totalItems: 1,
        totalPages: 1,
        hasPrevious: false,
        hasNext: false,
      }).items,
    ).toHaveLength(1);

    const orderItem = {
      id: UUID_4,
      variantId: UUID_3,
      quantity: 2,
      unitPrice: 350000,
      totalPrice: 700000,
      productName: 'Auriculares Studio',
      sku: 'AUR-BLK-01',
      imageUrl: null,
      vendorName: 'Tienda Norte',
      productId: UUID_1,
    };

    expect(
      OrderDtoSchema.parse({
        id: UUID_1,
        buyerId: UUID_2,
        status: 'PendingPayment',
        totalAmount: 700000,
        currency: 'COP',
        items: [orderItem],
        createdAt: ISO,
        expiresAt: ISO,
        canStillPay: true,
      }).status,
    ).toBe(OrderStatus.PendingPayment);

    expect(
      OrderListItemDtoSchema.parse({
        id: UUID_1,
        status: 'Paid',
        currency: 'COP',
        totalAmount: 700000,
        items: [orderItem],
        itemCount: 1,
        buyerId: null,
        createdAt: ISO,
        expiresAt: ISO,
        canStillPay: true,
      }).buyerId,
    ).toBeNull();

    // SellerOrderViewDto no expone buyerId ni totalAmount completo
    expect(
      SellerOrderViewDtoSchema.parse({
        id: UUID_1,
        status: 'Paid',
        currency: 'COP',
        items: [orderItem],
        vendorSubtotal: 700000,
        createdAt: ISO,
      }).vendorSubtotal,
    ).toBe(700000);

    expect(
      FulfillmentOrderDtoSchema.parse({
        id: UUID_1,
        customerOrderId: UUID_2,
        vendorId: UUID_3,
        status: 'PendingPack',
        cancellationReason: null,
        shipments: [{ id: UUID_4, warehouseId: UUID_2, trackingNumber: 'TRK-001' }],
        createdAt: ISO,
      }).status,
    ).toBe(FulfillmentStatus.PendingPack);

    expect(
      ReturnRequestDtoSchema.parse({
        id: UUID_1,
        customerOrderId: UUID_2,
        variantId: UUID_3,
        warehouseId: UUID_4,
        quantity: 1,
        status: 'Requested',
        isGoodCondition: false,
        vendorApproved: false,
        createdAt: ISO,
        productName: 'Auriculares Studio',
        vendorId: UUID_2,
      }).status,
    ).toBe(ReturnStatus.Requested);

    expect(
      InvoiceDtoSchema.parse({
        id: UUID_1,
        customerOrderId: UUID_2,
        vendorId: null,
        type: 'Master',
        totalAmount: 700000,
        currency: 'COP',
        issuedAt: ISO,
      }).type,
    ).toBe(InvoiceType.Master);

    expect(
      InventoryDtoSchema.parse({
        id: UUID_1,
        variantId: UUID_3,
        warehouseId: UUID_4,
        availableQuantity: 10,
        reservedQuantity: 2,
        usedQuantity: 5,
        damagedQuantity: 0,
        productName: 'Auriculares Studio',
        sku: 'AUR-BLK-01',
      }).availableQuantity,
    ).toBe(10);

    expect(
      AdjustInventoryResultSchema.parse({
        adjustmentId: UUID_1,
        inventoryId: UUID_2,
        previousAvailableQuantity: 10,
        newAvailableQuantity: 8,
        adjustedQuantity: 2,
        reason: 'Conteo cíclico',
        countedAt: ISO,
      }).adjustedQuantity,
    ).toBe(2);

    expect(
      WarehouseDtoSchema.parse({
        id: UUID_1,
        name: 'Hub Central',
        location: 'Bogotá',
        capacity: 5000,
        type: 'Marketplace',
        vendorId: null,
        isActive: true,
        createdAt: ISO,
      }).type,
    ).toBe(WarehouseType.Marketplace);

    expect(
      UserDtoSchema.parse({
        id: UUID_1,
        name: 'Carlos Ruiz',
        email: 'carlos@zentric.co',
        role: 'Supervisor',
        identityDocument: '10101010',
        isActive: true,
        createdAt: ISO,
      }).role,
    ).toBe(UserRole.Supervisor);

    expect(
      UserProfileDtoSchema.parse({
        id: UUID_1,
        email: 'buyer@zentric.co',
        fullName: 'Laura Pérez',
        documentNumber: '10987654',
        role: 'Buyer',
        phone: '3001112233',
        address: {
          street: 'Calle 100 #15-20',
          city: 'Bogotá',
          state: 'Cundinamarca',
          zipCode: '110111',
          country: 'Colombia',
        },
        street: 'Calle 100 #15-20',
        city: 'Bogotá',
        state: 'Cundinamarca',
        zipCode: '110111',
        country: 'Colombia',
      }).address?.city,
    ).toBe('Bogotá');

    expect(
      SellerProfileDtoSchema.parse({
        id: UUID_1,
        userId: UUID_2,
        storeName: 'Tienda Norte',
        logoUrl: null,
        isVerified: true,
        createdAt: ISO,
        updatedAt: ISO,
      }).storeName,
    ).toBe('Tienda Norte');

    expect(
      SellerPayoutSummaryDtoSchema.parse({
        availableBalance: 250000,
        pendingBalance: 50000,
        totalPaidOut: 300000,
        currency: 'COP',
        bankAccount: null,
        availableCredit: 250000,
        totalSettled: 300000,
        pendingOrdersCredit: 50000,
      }).totalSettled,
    ).toBe(300000);

    expect(
      SellerPayoutDtoSchema.parse({
        id: UUID_1,
        amount: 100000,
        currency: 'COP',
        status: 'Pending',
        bankSummary: 'Bancolombia - Ahorros (terminada en 4321)',
        requestedAt: ISO,
        processedAt: null,
        referenceNumber: 'RET-20261204-001',
      }).referenceNumber,
    ).toBe('RET-20261204-001');

    expect(
      BuyerFavoriteItemDtoSchema.parse({
        id: UUID_1,
        productId: UUID_2,
        productName: 'Auriculares Studio',
        price: 350000,
        currency: 'COP',
        imageUrl: null,
        availableQuantity: 10,
        averageRating: 4.8,
        reviewsCount: 14,
        createdAt: ISO,
      }).productName,
    ).toBe('Auriculares Studio');
  });

  it('HttpClient procesa contratos ProblemDetails (400 enum, 400 ValidationProblemDetails, 404 anti-enumeración, 401 y 403)', async () => {
    const session = new MemorySessionAdapter();
    session.setAccessToken('jwt-activo');
    session.setUser({
      userId: UUID_1,
      email: 'buyer@zentric.co',
      fullName: 'Laura Pérez',
      role: UserRole.Buyer,
    });

    const enumProblem = {
      status: 400,
      detail:
        "'Invalid' is not a valid Order status. Valid values: Cart, PendingPayment, Paid, Dispatched, Delivered, Cancelled.",
    };
    const validationProblem = {
      type: 'https://tools.ietf.org/html/rfc9110#section-15.5.1',
      title: 'One or more validation errors occurred.',
      status: 400 as const,
      errors: {
        role: [
          'The JSON value could not be converted to Zentric.Domain.Users.Enums.UserRole.',
        ],
      },
      traceId: '00-trace-val-01',
    };
    const notFoundProblem = {
      status: 404,
      detail: 'Order not found.',
    };
    const forbiddenProblem = {
      status: 403,
      detail: 'Forbidden',
    };
    const unauthorizedProblem = {
      status: 401,
      title: 'Unauthorized',
      detail: 'Token expired.',
    };

    expect(ProblemDetailsSchema.safeParse(enumProblem).success).toBe(true);
    expect(ValidationProblemDetailsSchema.safeParse(validationProblem).success).toBe(
      true,
    );

    const responses = [
      new Response(JSON.stringify(enumProblem), {
        status: 400,
        headers: { 'Content-Type': 'application/problem+json' },
      }),
      new Response(JSON.stringify(validationProblem), {
        status: 400,
        headers: { 'Content-Type': 'application/problem+json' },
      }),
      new Response(JSON.stringify(notFoundProblem), {
        status: 404,
        headers: { 'Content-Type': 'application/problem+json' },
      }),
      new Response(JSON.stringify(forbiddenProblem), {
        status: 403,
        headers: { 'Content-Type': 'application/problem+json' },
      }),
      new Response(JSON.stringify(unauthorizedProblem), {
        status: 401,
        headers: { 'Content-Type': 'application/problem+json' },
      }),
    ];

    let idx = 0;
    const client = new HttpClient({
      session,
      baseUrl: 'http://api.zentric.test',
      fetchImpl: (async () => responses[idx++]!) as typeof fetch,
    });

    // 1. 400 enum error
    await expect(client.listOrders('Invalid')).rejects.toMatchObject({
      status: 400,
      detail: enumProblem.detail,
    });

    // 2. 400 ValidationProblemDetails
    await expect(
      client.createUser({
        identityDocument: '123',
        fullName: 'Test',
        email: 'a@b.co',
        password: 'Password123!',
        role: UserRole.Buyer,
      }),
    ).rejects.toMatchObject({
      status: 400,
      title: validationProblem.title,
      errors: validationProblem.errors,
      traceId: validationProblem.traceId,
    });

    // 3. 404 anti-enumeración
    await expect(client.getOrderById(UUID_2)).rejects.toMatchObject({
      status: 404,
      detail: 'Order not found.',
    });

    // 4. 403 conserva la sesión activa en memoria
    await expect(client.listUsers()).rejects.toBeInstanceOf(ProblemDetailsError);
    expect(session.getAccessToken()).toBe('jwt-activo');
    expect(session.getRole()).toBe(UserRole.Buyer);

    // 5. 401 limpia la sesión en memoria (Fail-Closed)
    await expect(client.getCurrentUser()).rejects.toMatchObject({ status: 401 });
    expect(session.getAccessToken()).toBeNull();
  });

  it('sellerApi normaliza exactamente las respuestas reales de SellerPayoutSummaryDto, SellerPayoutDto[] y SellerProfileDto', async () => {
    const summaryDto = {
      availableBalance: 180000,
      pendingBalance: 45000,
      totalPaidOut: 420000,
      currency: 'COP',
      bankAccount: null,
      availableCredit: 180000,
      totalSettled: 420000,
      pendingOrdersCredit: 45000,
    };
    const payoutDtos = [
      {
        id: UUID_1,
        amount: 95000,
        currency: 'COP',
        status: 'Pending',
        bankSummary: 'Bancolombia - Ahorros (terminada en 8899)',
        requestedAt: ISO,
        processedAt: null,
        referenceNumber: 'RET-20261204-99',
      },
      {
        id: UUID_2,
        amount: 125000,
        currency: 'COP',
        status: 'Completed',
        bankSummary: 'Nequi - Ahorros (terminada en 1122)',
        requestedAt: ISO,
        processedAt: ISO,
        referenceNumber: 'RET-20261203-11',
      },
    ];
    const profileDto = {
      id: UUID_3,
      userId: UUID_4,
      storeName: 'Electrónica Bogotá',
      logoUrl: 'https://cdn.zentric.co/logo.png',
      isVerified: true,
      createdAt: ISO,
      updatedAt: ISO,
    };

    SellerPayoutSummaryDtoSchema.parse(summaryDto);
    z.array(SellerPayoutDtoSchema).parse(payoutDtos);
    SellerProfileDtoSchema.parse(profileDto);

    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          text: () => Promise.resolve(JSON.stringify(summaryDto)),
        })
        .mockResolvedValueOnce({
          ok: true,
          text: () => Promise.resolve(JSON.stringify(payoutDtos)),
        })
        .mockResolvedValueOnce({
          ok: true,
          text: () => Promise.resolve(JSON.stringify(profileDto)),
        }),
    );

    const summary = await getSellerPayoutsSummary('tok-seller');
    expect(summary).toEqual({
      availableBalance: 180000,
      totalSettledSales: 420000,
      totalConvertedToCredit: 45000,
      currency: 'COP',
    });

    const history = await getSellerPayoutsHistory('tok-seller');
    expect(history).toEqual([
      {
        id: UUID_1,
        reference: 'RET-20261204-99',
        concept: 'Bancolombia - Ahorros (terminada en 8899)',
        date: ISO,
        amount: 95000,
        type: 'credit_applied',
        status: 'Pendiente',
      },
      {
        id: UUID_2,
        reference: 'RET-20261203-11',
        concept: 'Nequi - Ahorros (terminada en 1122)',
        date: ISO,
        amount: 125000,
        type: 'credit_applied',
        status: 'Aplicado',
      },
    ]);

    const profile = await getSellerProfile('tok-seller');
    expect(profile).toMatchObject({
      storeName: 'Electrónica Bogotá',
      isVerified: true,
    });
  });
});
