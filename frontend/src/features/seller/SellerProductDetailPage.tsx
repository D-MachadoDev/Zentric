import { useState } from 'react';
import { useParams, Link } from '@tanstack/react-router';
import {
  useProductQuery,
  usePublishProductMutation,
  useSuspendProductMutation,
  useAddProductVariantMutation,
  useUpdateProductMutation,
} from '../../core';
import { ProductStatus, type ProductVariant } from '../../core';
import { NOMBRES_DE_ESTADO_DE_PRODUCTO, TONOS_DE_ESTADO_DE_PRODUCTO } from '../../core';
import {
  Button,
  Badge,
  Input,
  Label,
  Textarea,
  Skeleton,
  Alert,
  AlertTitle,
  AlertDescription,
  MoneyAmount,
  StatusBadge,
} from '@zentric/ui';
import {
  ArrowLeft,
  Boxes,
  PauseCircle,
  CheckCircle,
  AlertCircle,
  Copy,
  Edit2,
  Sparkles,
  Lightbulb,
} from 'lucide-react';
import { generateSmartSku, VARIANT_PRESETS, type VariantPreset } from './skuHelper';

/**
 * Error de validación en línea, asociado al campo mediante aria-describedby.
 */
function FieldError({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p
      id={id}
      role="alert"
      className="text-destructive mt-1.5 flex items-start gap-1.5 text-xs font-medium"
    >
      <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

/**
 * Ficha Técnica y Estado Comercial de Producto para Vendedor (SellerProductDetailPage).
 * Permite auditar variantes SKU, precio individual por SKU, disponibilidad de venta y alternar estado comercial.
 */
export function SellerProductDetailPage() {
  const { productId } = useParams({ strict: false }) as { productId?: string };

  const { data: product, isLoading, isError, error } = useProductQuery(productId ?? '');
  const publishMutation = usePublishProductMutation();
  const suspendMutation = useSuspendProductMutation();
  const addVariantMutation = useAddProductVariantMutation();
  const updateMutation = useUpdateProductMutation();

  const [newSku, setNewSku] = useState('');
  const [newAttrName, setNewAttrName] = useState('Variedad');
  const [newAttrValue, setNewAttrValue] = useState('');
  const [newPrice, setNewPrice] = useState<string>('');
  const [variantError, setVariantError] = useState<string | null>(null);
  const [isSkuManual, setIsSkuManual] = useState(false);
  const [showVariantGuide, setShowVariantGuide] = useState(true);

  const handleAttrValueChange = (val: string) => {
    setNewAttrValue(val);
    if (!isSkuManual && product) {
      const existing = (product.variants ?? []).map((v) => v.sku);
      const generated = generateSmartSku(product.name, val || newAttrName, existing);
      setNewSku(generated);
    }
  };

  const handleAttrNameChange = (name: string) => {
    setNewAttrName(name);
    if (!isSkuManual && product && !newAttrValue.trim()) {
      const existing = (product.variants ?? []).map((v) => v.sku);
      const generated = generateSmartSku(product.name, name, existing);
      setNewSku(generated);
    }
  };

  const handleApplyPreset = (preset: VariantPreset) => {
    const cleanName = (preset.name.split('/')[0] ?? preset.name).trim();
    setNewAttrName(cleanName);
    setNewAttrValue(preset.sampleValue);
    if (product) {
      const existing = (product.variants ?? []).map((v) => v.sku);
      const generated = generateSmartSku(product.name, preset.sampleValue, existing);
      setNewSku(generated);
      setIsSkuManual(false);
    }
  };

  const handleRegenerateSku = () => {
    if (!product) return;
    const existing = (product.variants ?? []).map((v) => v.sku);
    const generated = generateSmartSku(
      product.name,
      newAttrValue || newAttrName,
      existing,
    );
    setNewSku(generated);
    setIsSkuManual(false);
  };

  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editImageUrl, setEditImageUrl] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [editFieldErrors, setEditFieldErrors] = useState<{
    name?: string;
    price?: string;
  }>({});
  const [isEditing, setIsEditing] = useState(false);
  // Formatea un valor numerico como texto con separador de miles (puntos) para COP.
  const formatPriceWithDots = (value: string): string => {
    const digits = value.replace(/\D/g, '');
    if (!digits) return '';
    return Number(digits).toLocaleString('es-CO').replace(/\s/g, '.');
  };

  const stripPriceDots = (value: string): string => value.replace(/\D/g, '');

  const handleStartEdit = () => {
    if (!product) return;
    setEditName(product.name);
    setEditDescription(product.description);
    setEditPrice(String(product.price));
    setEditImageUrl(product.imageUrl ?? '');
    setEditCategory(product.category ?? '');
    setEditError(null);
    setEditFieldErrors({});
    setIsEditing(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productId || !product) return;
    setEditError(null);

    const priceAmount = Number(stripPriceDots(editPrice));
    const nextFieldErrors: { name?: string; price?: string } = {};
    if (!editName.trim()) {
      nextFieldErrors.name = 'El nombre del producto es obligatorio.';
    } else if (Number.isNaN(priceAmount) || priceAmount <= 0) {
      nextFieldErrors.price = 'El precio debe ser un valor positivo.';
    }
    setEditFieldErrors(nextFieldErrors);
    if (Object.keys(nextFieldErrors).length > 0) return;

    try {
      await updateMutation.mutateAsync({
        productId,
        input: {
          name: editName.trim(),
          description: editDescription.trim(),
          priceAmount,
          priceCurrency: product.currency,
          imageUrl: editImageUrl.trim() || null,
          category: editCategory.trim() || undefined,
        },
      });
      setIsEditing(false);
    } catch (err: unknown) {
      setEditError(
        err instanceof Error ? err.message : 'No se pudo actualizar el producto.',
      );
    }
  };

  const handleAddVariant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productId) return;
    setVariantError(null);
    if (!newSku.trim()) {
      setVariantError('El SKU es obligatorio.');
      return;
    }
    const normalizedSku = newSku.trim().toUpperCase();
    if (product?.variants?.some((v) => v.sku?.toUpperCase() === normalizedSku)) {
      setVariantError(
        `Ya existe una variante con el SKU "${normalizedSku}". Usa un código distinto.`,
      );
      return;
    }
    if (!newAttrName.trim() || !newAttrValue.trim()) {
      setVariantError('Debe definir al menos un atributo (nombre y valor).');
      return;
    }
    const priceAmount = newPrice.trim() ? Number(stripPriceDots(newPrice)) : undefined;
    if (priceAmount !== undefined && (Number.isNaN(priceAmount) || priceAmount <= 0)) {
      setVariantError('El precio debe ser un valor positivo.');
      return;
    }
    try {
      await addVariantMutation.mutateAsync({
        productId,
        input: {
          sku: normalizedSku,
          attributes: [{ name: newAttrName.trim(), value: newAttrValue.trim() }],
          priceAmount,
        },
      });
      setNewSku('');
      setNewAttrValue('');
      setNewPrice('');
      setIsSkuManual(false);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? ((err as { userMessage?: string; detail?: string }).userMessage ??
            (err as { detail?: string }).detail ??
            err.message)
          : 'No se pudo crear la variante.';
      setVariantError(msg || 'No se pudo crear la variante.');
    }
  };

  const handleToggleStatus = async () => {
    if (!product) return;
    if (product.status === ProductStatus.Published) {
      await suspendMutation.mutateAsync(product.id);
    } else {
      await publishMutation.mutateAsync(product.id);
    }
  };

  if (isLoading) {
    return (
      <div className="w-full max-w-full space-y-8">
        <Skeleton className="bg-surface h-8 w-48" />
        <Skeleton className="bg-surface h-96 rounded-none" />
      </div>
    );
  }

  if (isError || !product) {
    return (
      <div className="mx-auto w-full max-w-4xl space-y-4 p-6 sm:p-10">
        <Link to="/seller/products">
          <Button
            variant="outline"
            size="sm"
            pill
            className="border-border text-foreground-muted rounded-full"
          >
            <ArrowLeft className="mr-1.5 h-4 w-4" /> Volver a Mis Productos
          </Button>
        </Link>
        <Alert
          variant="destructive"
          className="border-destructive bg-destructive/10 text-destructive rounded-none"
        >
          <AlertCircle className="text-destructive h-5 w-5" />
          <AlertTitle>Error al cargar el producto</AlertTitle>
          <AlertDescription>
            {error instanceof Error
              ? error.message
              : 'El producto solicitado no fue encontrado.'}
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const isPublished = product.status === ProductStatus.Published;

  return (
    <div className="w-full max-w-full space-y-8">
      {/* ── Encabezado y Retorno ────────────────────────────────────────── */}
      <div className="border-border flex flex-col justify-between gap-4 border-b pb-6 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Link to="/seller/products">
              <Button
                variant="outline"
                size="sm"
                pill
                className="border-border text-foreground-muted hover:text-foreground mr-2 rounded-full"
              >
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </Link>
            <h1 className="text-foreground font-sans text-2xl font-bold tracking-tight sm:text-3xl">
              {product.name}
            </h1>
            <StatusBadge tone={TONOS_DE_ESTADO_DE_PRODUCTO[product.status]}>
              {NOMBRES_DE_ESTADO_DE_PRODUCTO[product.status]}
            </StatusBadge>
          </div>
          <p className="text-foreground-muted flex items-center gap-2 font-mono text-sm">
            Creado el {new Date(product.createdAt).toLocaleDateString('es-CO')} • ID:{' '}
            {product.id}
            <button
              type="button"
              onClick={() => navigator.clipboard?.writeText(product.id)}
              className="text-foreground-muted hover:text-foreground"
              title="Copiar ID"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            size="sm"
            variant="outline"
            pill
            onClick={handleStartEdit}
            className="border-border text-foreground-muted hover:text-foreground rounded-full font-mono text-xs"
          >
            <Edit2 className="mr-1.5 h-3.5 w-3.5" /> Editar
          </Button>
          <Button
            size="sm"
            pill
            variant={isPublished ? 'outline' : 'secondary'}
            onClick={handleToggleStatus}
            disabled={publishMutation.isPending || suspendMutation.isPending}
            className={`rounded-full font-mono text-xs ${
              isPublished
                ? 'border-warning/40 text-warning hover:bg-warning/10'
                : 'bg-brand text-primary-foreground font-bold'
            }`}
          >
            {isPublished ? (
              <span className="flex items-center gap-1.5">
                <PauseCircle className="h-3.5 w-3.5" /> Suspender Venta
              </span>
            ) : (
              <span className="flex items-center gap-1.5">
                <CheckCircle className="h-3.5 w-3.5" /> Publicar Producto
              </span>
            )}
          </Button>

          <Link to="/seller/inventory">
            <Button
              variant="secondary"
              size="sm"
              pill
              className="bg-surface border-border text-brand rounded-full border"
            >
              <Boxes className="mr-1.5 h-4 w-4" /> Cargar Stock
            </Button>
          </Link>
        </div>
      </div>

      {/* ── Ficha Técnica ──────────────────────────────────────────────── */}
      {isEditing && (
        <div className="border-brand/30 bg-surface space-y-4 rounded-none border p-6 shadow-2xs">
          <div className="space-y-0.5">
            <h3 className="text-foreground text-sm font-bold">Editar Producto</h3>
            <p className="text-foreground-muted text-xs">
              Actualiza la información básica. El precio se guarda en pesos colombianos
              (COP).
            </p>
          </div>
          <form onSubmit={handleSaveEdit} noValidate className="space-y-4">
            {editError && (
              <Alert
                variant="destructive"
                className="border-destructive bg-destructive/10 text-destructive rounded-none"
              >
                <AlertCircle className="text-destructive h-4 w-4" />
                <AlertDescription className="font-mono text-xs">
                  {editError}
                </AlertDescription>
              </Alert>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="edit-name" required>
                Nombre
              </Label>
              <Input
                id="edit-name"
                value={editName}
                onChange={(e) => {
                  setEditName(e.target.value);
                  if (editFieldErrors.name)
                    setEditFieldErrors((prev) => ({ ...prev, name: undefined }));
                }}
                aria-invalid={editFieldErrors.name ? 'true' : undefined}
                aria-describedby={editFieldErrors.name ? 'edit-name-error' : undefined}
              />
              {editFieldErrors.name && (
                <FieldError id="edit-name-error">{editFieldErrors.name}</FieldError>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-description" optional optionalText="(Opcional)">
                Descripción
              </Label>
              <Textarea
                id="edit-description"
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-price" required>
                Precio base (COP)
              </Label>
              <Input
                id="edit-price"
                type="text"
                inputMode="numeric"
                value={formatPriceWithDots(editPrice)}
                onChange={(e) => {
                  setEditPrice(stripPriceDots(e.target.value));
                  if (editFieldErrors.price)
                    setEditFieldErrors((prev) => ({ ...prev, price: undefined }));
                }}
                aria-invalid={editFieldErrors.price ? 'true' : undefined}
                aria-describedby={editFieldErrors.price ? 'edit-price-error' : undefined}
              />
              {editFieldErrors.price && (
                <FieldError id="edit-price-error">{editFieldErrors.price}</FieldError>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-image" optional optionalText="(Opcional)">
                Imagen URL
              </Label>
              <Input
                id="edit-image"
                value={editImageUrl}
                onChange={(e) => setEditImageUrl(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-category" optional optionalText="(Opcional)">
                Categoría
              </Label>
              <Input
                id="edit-category"
                value={editCategory}
                onChange={(e) => setEditCategory(e.target.value)}
              />
            </div>
            <div className="border-border flex items-center justify-end gap-3 border-t pt-3">
              <Button
                type="button"
                variant="outline"
                pill
                onClick={() => setIsEditing(false)}
                className="border-border text-foreground hover:bg-surface-muted rounded-full text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                pill
                disabled={updateMutation.isPending}
                className="bg-brand text-primary-foreground rounded-full text-xs font-bold shadow-xs"
              >
                {updateMutation.isPending ? 'Guardando…' : 'Guardar Cambios'}
              </Button>
            </div>
          </form>
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          <div className="border-border bg-surface space-y-6 rounded-none border p-6 shadow-2xs sm:p-8">
            <div className="space-y-2">
              <span className="text-foreground-muted block font-mono text-xs uppercase">
                Descripción
              </span>
              <p className="text-foreground-muted text-sm leading-relaxed">
                {product.description || 'Sin descripción detallada provista.'}
              </p>
            </div>

            <div className="border-border grid grid-cols-2 gap-4 border-t pt-4 font-mono text-xs">
              <div>
                <span className="text-foreground-muted block">Tipo de Producto:</span>
                <span className="text-foreground font-bold">{product.type}</span>
              </div>
              <div>
                <span className="text-foreground-muted block">Precio Base:</span>
                <span className="text-brand text-base font-bold">
                  <MoneyAmount amount={product.price} currency={product.currency} />
                </span>
              </div>
            </div>

            {/* Listado de Variantes */}
            <div className="border-border space-y-3 border-t pt-6">
              <h2 className="text-foreground font-mono text-sm tracking-wider uppercase">
                Variantes SKU Registradas ({product.variants.length})
              </h2>

              <div className="divide-border border-border bg-surface-muted/30 divide-y overflow-hidden rounded-none border">
                {product.variants.map((v: ProductVariant) => {
                  const skuPrice = v.price ?? product.price;
                  return (
                    <div
                      key={v.id}
                      className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-foreground font-mono text-xs font-bold">
                            SKU: {v.sku}
                          </span>
                          <Badge
                            variant="outline"
                            className={`rounded-full font-mono text-[10px] ${
                              v.canBeSold
                                ? 'border-brand/30 text-brand'
                                : 'border-destructive/30 text-destructive'
                            }`}
                          >
                            {v.canBeSold ? 'Disponible para Venta' : 'Sin Existencias'}
                          </Badge>
                        </div>
                        {v.attributes && v.attributes.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {v.attributes.map((attr, idx) => (
                              <span
                                key={`${v.id}-${attr.name}-${idx}`}
                                className="border-border bg-surface text-foreground-muted rounded-full border px-2 py-0.5 font-mono text-[10px]"
                              >
                                {attr.name}: {attr.value}
                              </span>
                            ))}
                          </div>
                        )}
                        <span className="text-foreground-muted block font-mono text-[11px]">
                          ID: {v.id}
                        </span>
                      </div>

                      <div className="flex items-center gap-4">
                        <div className="text-right font-mono">
                          <span className="text-foreground-muted block text-[10px] uppercase">
                            Precio SKU
                          </span>
                          <span className="text-brand text-sm font-bold tabular-nums">
                            <MoneyAmount amount={skuPrice} currency={product.currency} />
                          </span>
                        </div>
                        <Link
                          to="/seller/inventory"
                          search={{ variantId: v.id } as never}
                        >
                          <Button
                            variant="outline"
                            size="sm"
                            pill
                            className="border-border text-brand rounded-full font-mono text-xs"
                          >
                            Abastecer
                          </Button>
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-6 lg:col-span-4">
          {/* Guía didáctica para el vendedor */}
          <div className="border-brand/30 bg-brand/5 space-y-3 rounded-none border p-5 shadow-2xs">
            <div className="flex items-center justify-between">
              <div className="text-brand flex items-center gap-2">
                <Lightbulb className="text-brand h-4 w-4 shrink-0" />
                <h4 className="font-mono text-xs font-bold tracking-wide uppercase">
                  ¿Cómo funciona una variante?
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setShowVariantGuide(!showVariantGuide)}
                className="text-foreground-muted hover:text-foreground cursor-pointer font-mono text-[10px] underline"
              >
                {showVariantGuide ? 'Ocultar guía' : 'Ver explicación'}
              </button>
            </div>

            {showVariantGuide && (
              <div className="text-foreground-muted space-y-2.5 pt-1 text-xs">
                <p className="leading-relaxed">
                  Si tu producto es, por ejemplo,{' '}
                  <strong className="text-foreground">Limones</strong> y tienes tipos
                  distintos como <strong className="text-foreground">Eureka</strong> y{' '}
                  <strong className="text-foreground">Taití</strong>, no crees dos
                  productos distintos. Agregas cada opción como una{' '}
                  <strong className="text-foreground">variante</strong>.
                </p>
                <div className="border-border bg-surface space-y-2 rounded-none border p-3 font-mono text-[11px]">
                  <div>
                    <span className="text-brand font-bold">1. Atributo:</span> La cualidad
                    que varía (ej. <em>Variedad</em>, <em>Presentación</em>,{' '}
                    <em>Tamaño</em> o <em>Color</em>).
                  </div>
                  <div>
                    <span className="text-brand font-bold">2. Valor:</span> La opción
                    exacta que ofreces (ej. <em>Eureka</em>, <em>Taití</em>, <em>1 kg</em>
                    , <em>Mediano</em>).
                  </div>
                  <div>
                    <span className="text-brand font-bold">3. Código SKU:</span>{' '}
                    Identificador único de inventario.{' '}
                    <em>¡Lo generamos automáticamente por ti!</em>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="border-border bg-surface space-y-4 rounded-none border p-6 shadow-2xs">
            <div className="space-y-1">
              <h3 className="text-foreground font-mono text-xs font-bold uppercase">
                Agregar Nueva Variante (SKU)
              </h3>
              <p className="text-foreground-muted text-[11px] leading-relaxed">
                Define las opciones de tu producto. El código SKU se calcula
                automáticamente.
              </p>
            </div>

            <form onSubmit={handleAddVariant} className="space-y-4">
              {variantError && (
                <Alert
                  variant="destructive"
                  className="border-destructive bg-destructive/10 text-destructive rounded-none"
                >
                  <AlertDescription className="font-mono text-xs">
                    {variantError}
                  </AlertDescription>
                </Alert>
              )}

              {/* Plantillas Rápidas con un click */}
              <div className="space-y-1.5">
                <label className="text-foreground-muted flex items-center gap-1 font-mono text-[10px] uppercase">
                  <Sparkles className="text-brand h-3 w-3" /> Atributos sugeridos (haz
                  clic para auto-llenar):
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {VARIANT_PRESETS.map((preset) => (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() => handleApplyPreset(preset)}
                      className="border-border bg-surface-muted/60 text-foreground-muted hover:border-brand/60 hover:text-brand hover:bg-brand/5 cursor-pointer rounded-full border px-2.5 py-1 text-left font-mono text-[11px] transition-all"
                      title={preset.exampleDescription}
                    >
                      + {preset.name}
                    </button>
                  ))}
                </div>
              </div>

              {/* Atributo y Valor */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    htmlFor="new-variant-attr-name"
                    className="text-foreground-muted block font-mono text-[10px] uppercase"
                  >
                    Atributo (¿Qué cambia?)
                  </label>
                  <Input
                    id="new-variant-attr-name"
                    value={newAttrName}
                    onChange={(e) => handleAttrNameChange(e.target.value)}
                    placeholder="Ej. Variedad"
                    className="bg-surface-muted/40 border-border rounded-none text-xs"
                  />
                  <p className="text-foreground-muted font-mono text-[9px]">
                    Ej: Variedad, Presentación, Color
                  </p>
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="new-variant-attr-value"
                    className="text-foreground-muted block font-mono text-[10px] uppercase"
                  >
                    Valor (¿Qué opción es?)
                  </label>
                  <Input
                    id="new-variant-attr-value"
                    value={newAttrValue}
                    onChange={(e) => handleAttrValueChange(e.target.value)}
                    placeholder="Ej. Eureka"
                    className="bg-surface-muted/40 border-border rounded-none text-xs"
                  />
                  <p className="text-foreground-muted font-mono text-[9px]">
                    Ej: Eureka, Taití, 1 kg, Mediano
                  </p>
                </div>
              </div>

              {/* Código SKU con automatización */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="new-variant-sku"
                    className="text-foreground-muted flex items-center gap-1.5 font-mono text-[10px] uppercase"
                  >
                    Código SKU
                    {!isSkuManual && newSku && (
                      <span className="text-brand bg-brand/10 border-brand/20 rounded-full border px-1.5 py-0.5 font-mono text-[9px] font-semibold">
                        Automático
                      </span>
                    )}
                  </label>
                  <button
                    type="button"
                    onClick={handleRegenerateSku}
                    className="text-brand flex cursor-pointer items-center gap-1 font-mono text-[10px] hover:underline"
                    title="Regenerar SKU automáticamente según el producto y la variante"
                  >
                    <Sparkles className="h-3 w-3" /> Auto-generar
                  </button>
                </div>
                <Input
                  id="new-variant-sku"
                  value={newSku}
                  onChange={(e) => {
                    setNewSku(e.target.value.toUpperCase());
                    setIsSkuManual(true);
                  }}
                  placeholder="Ej. LIM-EUR-01"
                  className="bg-surface-muted/40 border-border rounded-none font-mono text-xs"
                />
                <p className="text-foreground-muted font-mono text-[10px]">
                  {isSkuManual
                    ? 'Has editado el SKU manualmente. Clic en "Auto-generar" para restaurar el formato automático.'
                    : 'Código único para bodega e inventario. Se autocompleta con el producto y variante.'}
                </p>
              </div>

              {/* Precio individual de la variante */}
              <div className="space-y-1">
                <label
                  htmlFor="new-variant-price"
                  className="text-foreground-muted block font-mono text-[10px] uppercase"
                >
                  Precio SKU (COP) — Opcional
                </label>
                <Input
                  id="new-variant-price"
                  type="text"
                  inputMode="numeric"
                  value={formatPriceWithDots(newPrice)}
                  onChange={(e) => setNewPrice(stripPriceDots(e.target.value))}
                  placeholder={formatPriceWithDots(String(product.price))}
                  className="bg-surface-muted/40 border-border rounded-none font-mono text-xs"
                />
                <p className="text-foreground-muted font-mono text-[10px]">
                  {newPrice.trim()
                    ? `Precio fijado: ${formatPriceWithDots(newPrice)} COP`
                    : `Vacío usa el precio base del producto (${formatPriceWithDots(String(product.price))} COP).`}
                </p>
              </div>

              <Button
                type="submit"
                pill
                disabled={addVariantMutation.isPending}
                className="bg-brand text-primary-foreground w-full rounded-full text-xs font-bold shadow-xs"
              >
                {addVariantMutation.isPending
                  ? 'Creando Variante…'
                  : 'Crear Variante con Precio'}
              </Button>
            </form>
          </div>

          <div className="border-border bg-surface space-y-4 rounded-none border p-6 shadow-2xs">
            <h3 className="text-foreground-muted font-mono text-xs uppercase">
              Condiciones Comerciales
            </h3>
            <p className="text-foreground-muted text-xs leading-relaxed">
              La disponibilidad comercial de una variante se activa automáticamente cuando
              se abastece inventario positivo en alguna bodega física. Cada SKU mantiene
              su propio precio al agregar al carrito.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
