import { Link } from '@tanstack/react-router';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Input,
  Label,
  Skeleton,
  Textarea,
} from '@zentric/ui';
import { useEffect, useState } from 'react';
import {
  type CreatedProduct,
  ProductType,
  useCreateProductMutation,
  useProductQuery,
} from '../../core';

export type CreateProductPageMode = 'create' | 'edit';

import {
  AlertCircle,
  ArrowLeft,
  Boxes,
  CheckCircle2,
  Clock,
  FileCode,
  ImageOff,
  Lightbulb,
  Package,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { generateSmartSku, VARIANT_PRESETS, type VariantPreset } from './skuHelper';

// Formatea un valor numérico como texto con separador de miles (puntos) para COP.
const formatPriceWithDots = (value: number | string): string => {
  const digits = String(value).replace(/\D/g, '');
  if (!digits) return '';
  return Number(digits).toLocaleString('es-CO').replace(/\s/g, '.');
};

const stripPriceDots = (value: string): string => value.replace(/\D/g, '');

interface VariantDraft {
  /** Identificador estable de la fila para usarlo como `key` de React. */
  id: string;
  sku: string;
  attrName: string;
  attrValue: string;
  attr2Name?: string;
  attr2Value?: string;
  priceAmount?: number;
  isSkuManual?: boolean;
}

/** Contador local para generar identificadores estables de variantes en el borrador. */
let variantDraftSeq = 0;
const nextVariantDraftId = (): string => `variant-draft-${++variantDraftSeq}`;

/** Forma mínima que leemos del producto cargado en modo edición. */
interface EditableVariantDto {
  sku?: string;
  attr?: Array<{ name?: string; value?: string }>;
}

interface FieldErrors {
  name?: string;
  price?: string;
  variants?: string;
}

/**
 * Encabezado de sección numerado para guiar a un vendedor primerizo.
 * Número + título + descripción breve, con el acento violeta del rol vendedor.
 */
function SectionHeader({
  step,
  title,
  description,
}: {
  step: number;
  title: string;
  description?: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <span
        aria-hidden="true"
        className="border-brand/25 bg-brand/10 text-brand mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-mono text-xs font-bold"
      >
        {step}
      </span>
      <div className="space-y-0.5">
        <h2 className="text-foreground font-sans text-sm font-bold tracking-tight">
          {title}
        </h2>
        {description && (
          <p className="text-foreground-muted text-xs leading-relaxed">{description}</p>
        )}
      </div>
    </div>
  );
}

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
 * Alta de Producto con Constructor de Variantes y Precio por SKU (CreateProductPage - Frontend-Role-Modules sección 2.3).
 * Split-Frame Asimétrico (60% Formulario / 40% Ficha Técnica en Vivo).
 * Cumple con ADR-0003: exige al menos una variante para productos físicos y permite fijar precio específico por SKU.
 */
export function CreateProductPage({ productId }: { productId?: string }) {
  const createProductMutation = useCreateProductMutation();

  // Para modo edición: cargar datos del producto
  const { data: productData, isLoading: isProductLoading } = useProductQuery(
    productId ?? '',
  );

  // Estado inicial del formulario - modo creación o edición
  const initialName = productId ? (productData?.name ?? '') : '';
  const initialDescription = productId ? (productData?.description ?? '') : '';
  const initialImageUrl = productId ? (productData?.imageUrl ?? '') : '';
  const initialPriceAmount = productId ? (productData?.price ?? 0) : 0;
  const initialType = productId
    ? (productData?.type ?? ProductType.Physical)
    : ProductType.Physical;
  const initialCategory = productId
    ? (productData?.category ?? 'tecnologia')
    : 'tecnologia';

  const [variants, setVariants] = useState<VariantDraft[]>(() => {
    if (productId && productData?.variants) {
      return productData.variants.map((v: EditableVariantDto) => ({
        id: nextVariantDraftId(),
        sku: v.sku ?? '',
        attrName: v.attr?.[0]?.name ?? '',
        attrValue: v.attr?.[0]?.value ?? '',
      }));
    }
    return [{ id: nextVariantDraftId(), sku: '', attrName: '', attrValue: '' }];
  });

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [createdResult, setCreatedResult] = useState<CreatedProduct | null>(null);
  const [isLoading] = useState(false);

  const [name, setName] = useState(initialName);
  const [category, setCategory] = useState(initialCategory);
  const [description, setDescription] = useState(initialDescription);
  const [imageUrl, setImageUrl] = useState(initialImageUrl);
  const [digitalDownloadUrl, setDigitalDownloadUrl] = useState('');
  const [priceAmount, setPriceAmount] = useState(initialPriceAmount);
  const [type, setType] = useState(initialType);
  const [previewImageFailed, setPreviewImageFailed] = useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset the failed-preview flag whenever the image URL changes so a new URL is retried
  useEffect(() => {
    setPreviewImageFailed(false);
  }, [imageUrl]);

  const [isSimpleProductMode, setIsSimpleProductMode] = useState(true);
  const [showVariantGuide, setShowVariantGuide] = useState(false);

  const handleAddVariant = () => {
    setIsSimpleProductMode(false);
    setFieldErrors((prev) => ({ ...prev, variants: undefined }));
    setVariants((prev) => {
      const nextNum = prev.length + 1;
      const otherSkus = prev.map((v) => v.sku);
      const autoSku = generateSmartSku(name || 'PROD', `VAR${nextNum}`, otherSkus);
      return [
        ...prev,
        {
          id: nextVariantDraftId(),
          sku: autoSku,
          attrName: '',
          attrValue: '',
          isSkuManual: false,
        },
      ];
    });
  };

  const handleRemoveVariant = (index: number) => {
    setVariants((prev) => prev.filter((_, i) => i !== index));
  };

  const handleVariantChange = (
    index: number,
    field: keyof VariantDraft,
    value: string | number | boolean | undefined,
  ) => {
    setVariants((prev) =>
      prev.map((v, i) => (i === index ? { ...v, [field]: value } : v)),
    );
  };

  const handleAttrValueChange = (index: number, val: string) => {
    setVariants((prev) => {
      const current = prev[index];
      if (!current) return prev;
      const otherSkus = prev.filter((_, i) => i !== index).map((v) => v.sku);
      const nextSku = !current.isSkuManual
        ? generateSmartSku(name || 'PROD', val || current.attrName, otherSkus)
        : current.sku;
      return prev.map((v, i) =>
        i === index ? { ...v, attrValue: val, sku: nextSku } : v,
      );
    });
  };

  const handleApplyPreset = (index: number, preset: VariantPreset) => {
    const cleanName = (preset.name.split('/')[0] ?? preset.name).trim();
    setVariants((prev) => {
      const current = prev[index];
      if (!current) return prev;
      const otherSkus = prev.filter((_, i) => i !== index).map((v) => v.sku);
      const nextSku = generateSmartSku(name || 'PROD', preset.sampleValue, otherSkus);
      return prev.map((v, i) =>
        i === index
          ? {
              ...v,
              attrName: cleanName,
              attrValue: preset.sampleValue,
              sku: nextSku,
              isSkuManual: false,
            }
          : v,
      );
    });
  };

  const handleAutoGenerateSku = (index: number) => {
    setVariants((prev) => {
      const current = prev[index];
      if (!current) return prev;
      const otherSkus = prev.filter((_, i) => i !== index).map((v) => v.sku);
      const autoSku = generateSmartSku(
        name || 'PROD',
        current.attrValue || current.attrName,
        otherSkus,
      );
      return prev.map((v, i) =>
        i === index ? { ...v, sku: autoSku, isSkuManual: false } : v,
      );
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const nextFieldErrors: FieldErrors = {};

    if (!name.trim()) {
      nextFieldErrors.name = 'El nombre del producto es obligatorio.';
    } else if (priceAmount <= 0) {
      nextFieldErrors.price = 'El precio base debe ser un valor positivo.';
    } else if (
      type === ProductType.Physical &&
      (variants.length === 0 || !variants.some((v) => v.sku.trim().length > 0))
    ) {
      // Regla ADR-0003: al menos 1 variante con SKU no vacío si es producto físico
      nextFieldErrors.variants =
        'Los productos físicos deben contener al menos una variante con SKU definido (ADR-0003).';
    }

    setFieldErrors(nextFieldErrors);

    if (Object.keys(nextFieldErrors).length > 0) {
      return;
    }

    try {
      const formattedVariants = variants
        .filter((v) => v.sku.trim().length > 0)
        .map((v) => {
          const attrs: Array<{ name: string; value: string }> = [];
          if (v.attrName.trim() && v.attrValue.trim()) {
            attrs.push({ name: v.attrName.trim(), value: v.attrValue.trim() });
          }
          if (v.attr2Name?.trim() && v.attr2Value?.trim()) {
            attrs.push({ name: v.attr2Name.trim(), value: v.attr2Value.trim() });
          }
          if (attrs.length === 0) {
            attrs.push({ name: 'Tipo', value: 'Estándar' });
          }
          return {
            sku: v.sku.trim(),
            priceAmount: v.priceAmount && v.priceAmount > 0 ? v.priceAmount : undefined,
            attributes: attrs,
          };
        });

      const result = await createProductMutation.mutateAsync({
        name: name.trim(),
        description: description.trim(),
        priceAmount,
        priceCurrency: 'COP',
        type,
        category: category.trim().toLowerCase(),
        variants: formattedVariants.length > 0 ? formattedVariants : undefined,
        imageUrl: imageUrl.trim() || undefined,
        digitalDownloadUrl: digitalDownloadUrl.trim() || undefined,
      });

      setCreatedResult(result);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Error al dar de alta el producto.';
      setErrorMsg(msg);
    }
  };

  if (isLoading || isProductLoading) {
    return (
      <div className="w-full max-w-full space-y-8">
        <Skeleton className="bg-surface h-8 w-48 rounded-none" />
        <Skeleton className="border-border bg-surface h-96 rounded-none border" />
      </div>
    );
  }

  return (
    <div className="w-full max-w-full space-y-8">
      {/* ── Encabezado y Retorno ────────────────────────────────────────── */}
      <div className="border-border flex items-center justify-between border-b pb-6">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Link to="/seller/products">
              <Button
                pill
                variant="outline"
                size="sm"
                className="border-border text-foreground-muted hover:text-foreground mr-2 rounded-full"
              >
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </Link>
            <h1 className="text-foreground font-sans text-2xl font-bold tracking-tight sm:text-3xl">
              Dar de Alta Nuevo Producto
            </h1>
          </div>
          <p className="text-foreground-muted text-sm">
            Completa las secciones en orden; solo pedimos lo necesario y el SKU se calcula
            solo.
          </p>
        </div>
      </div>

      {errorMsg && (
        <Alert
          variant="destructive"
          className="border-destructive bg-destructive/10 text-destructive rounded-none"
        >
          <AlertCircle className="text-destructive h-5 w-5" />
          <AlertTitle>No se pudo publicar el producto</AlertTitle>
          <AlertDescription className="mt-1 font-mono text-xs">
            {errorMsg}
          </AlertDescription>
        </Alert>
      )}

      {/* Confirmación de éxito siempre visible tras publicar, incluso antes de
          desplazarse hasta la ficha lateral (en móvil queda bajo el formulario). */}
      {createdResult && (
        <Alert
          role="status"
          aria-live="polite"
          className="border-brand/40 bg-brand/5 text-brand rounded-none shadow-2xs"
        >
          <CheckCircle2 className="text-brand h-5 w-5 shrink-0" />
          <AlertTitle className="text-foreground">
            Producto publicado correctamente
          </AlertTitle>
          <AlertDescription className="text-brand/90 mt-0.5 text-xs">
            El producto quedó registrado en tu catálogo con{' '}
            {createdResult.variantIds.length}{' '}
            {createdResult.variantIds.length === 1 ? 'variante' : 'variantes'}. Ya puedes
            cargar el stock inicial en bodega.
          </AlertDescription>
        </Alert>
      )}

      {/* ── Split-Frame Asimétrico (60% Formulario / 40% Resumen / Éxito) ──── */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Lado Izquierdo: Formulario de Creación (60% -> col-span-7) */}
        <div className="lg:col-span-7">
          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            {/* ── Sección 1: Tipo de Producto ───────────────────────────── */}
            <section
              aria-labelledby="section-type-title"
              className="border-border bg-surface space-y-4 rounded-none border p-5 shadow-sm sm:p-6"
            >
              <SectionHeader
                step={1}
                title="Tipo de Producto"
                description="Elige si vendes un producto físico que se despacha, o una licencia/membresía digital."
              />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  aria-pressed={type === ProductType.Physical}
                  onClick={() => setType(ProductType.Physical)}
                  className={`focus-visible:ring-brand flex cursor-pointer items-center gap-3 rounded-none border p-4 text-left transition-all focus-visible:ring-2 focus-visible:outline-none ${
                    type === ProductType.Physical
                      ? 'border-brand bg-brand/10 text-foreground'
                      : 'border-border bg-surface-muted/50 text-foreground-muted'
                  }`}
                >
                  <Package className="text-brand h-5 w-5" />
                  <div>
                    <span className="block text-sm font-bold">Físico</span>
                    <span className="text-foreground-muted text-[11px]">
                      Hogar, Moda, Despensa, Deporte, Tech
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  aria-pressed={type === ProductType.Digital}
                  onClick={() => setType(ProductType.Digital)}
                  className={`focus-visible:ring-brand flex cursor-pointer items-center gap-3 rounded-none border p-4 text-left transition-all focus-visible:ring-2 focus-visible:outline-none ${
                    type === ProductType.Digital
                      ? 'border-info bg-info/10 text-foreground'
                      : 'border-border bg-surface-muted/50 text-foreground-muted'
                  }`}
                >
                  <FileCode className="text-info h-5 w-5" />
                  <div>
                    <span className="block text-sm font-bold">Digital</span>
                    <span className="text-foreground-muted text-[11px]">
                      Membresías y licencias
                    </span>
                  </div>
                </button>
              </div>
            </section>

            {/* ── Sección 2: Información Básica ─────────────────────────── */}
            <section
              aria-labelledby="section-basic-title"
              className="border-border bg-surface space-y-4 rounded-none border p-5 shadow-sm sm:p-6"
            >
              <SectionHeader
                step={2}
                title="Información Básica"
                description="Nombre, categoría y una breve descripción para que el comprador entienda qué vendes."
              />

              <div className="space-y-2">
                <Label htmlFor="product-name" required>
                  Nombre del Producto
                </Label>
                <Input
                  id="product-name"
                  placeholder="Ej. Monitor Curvo 34'' / Cafetera Espresso / Tenis Running"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (fieldErrors.name)
                      setFieldErrors((prev) => ({ ...prev, name: undefined }));
                  }}
                  aria-invalid={fieldErrors.name ? 'true' : undefined}
                  aria-describedby={fieldErrors.name ? 'product-name-error' : undefined}
                  className="bg-surface-muted border-border text-foreground px-4"
                />
                {fieldErrors.name && (
                  <FieldError id="product-name-error">{fieldErrors.name}</FieldError>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="product-category">Categoría del Producto</Label>
                <select
                  id="product-category"
                  aria-label="Categoría del Producto"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="border-border bg-surface-muted text-foreground focus:border-brand w-full rounded-none border px-4 py-2 text-sm focus:outline-none"
                >
                  <option value="tecnologia">Tecnología</option>
                  <option value="hogar">Hogar & Confort</option>
                  <option value="moda">Moda & Calzado</option>
                  <option value="deportes">Deportes</option>
                  <option value="supermercado">Supermercado & Despensa</option>
                  <option value="audio">Audio Pro</option>
                  <option value="digital">Digital & Servicios</option>
                </select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="product-description" optional optionalText="(Opcional)">
                  Descripción
                </Label>
                <Textarea
                  id="product-description"
                  rows={3}
                  placeholder="Características principales, materiales, dimensiones o contenido..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="bg-surface-muted border-border text-foreground"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="product-image-url" optional optionalText="(Opcional)">
                  Imagen del Producto
                </Label>
                <Input
                  id="product-image-url"
                  type="url"
                  placeholder="https://images.unsplash.com/photo-..."
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  className="bg-surface-muted border-border text-foreground px-4 font-mono text-xs"
                />
                {imageUrl.trim() && (
                  <div className="border-border bg-surface mt-2 flex items-center gap-3 rounded-none border p-2">
                    <img
                      src={imageUrl.trim()}
                      alt="Vista previa"
                      className="border-border h-12 w-12 rounded-none border object-cover"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = 'none';
                      }}
                    />
                    <span className="text-brand font-mono text-xs">
                      Vista previa de fotografía cargada
                    </span>
                  </div>
                )}
              </div>

              {type === ProductType.Digital && (
                <div className="space-y-2">
                  <Label
                    htmlFor="product-download-url"
                    optional
                    optionalText="(Opcional)"
                  >
                    Link de descarga (producto digital)
                  </Label>
                  <Input
                    id="product-download-url"
                    type="url"
                    placeholder="https://drive.google.com/... o https://tudominio.com/archivo.zip"
                    value={digitalDownloadUrl}
                    onChange={(e) => setDigitalDownloadUrl(e.target.value)}
                    className="bg-surface-muted border-border text-foreground px-4 font-mono text-xs"
                  />
                  <p className="text-foreground-muted text-[11px]">
                    El comprador recibirá este enlace por correo después de pagar. Pega
                    una URL http(s) directa al archivo o página de descarga.
                  </p>
                </div>
              )}
            </section>

            {/* ── Sección 3: Precio ─────────────────────────────────────── */}
            <section
              aria-labelledby="section-price-title"
              className="border-border bg-surface space-y-4 rounded-none border p-5 shadow-sm sm:p-6"
            >
              <SectionHeader
                step={3}
                title="Precio"
                description="El precio de referencia en pesos colombianos (COP). Puedes fijar un precio distinto por variante más abajo."
              />

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="product-price" required>
                    Precio Base (COP)
                  </Label>
                  {priceAmount > 0 && (
                    <span className="text-brand font-mono text-xs font-semibold">
                      $ {formatPriceWithDots(priceAmount)} COP
                    </span>
                  )}
                </div>
                <div className="relative">
                  <span className="text-foreground-muted absolute top-1/2 left-3 -translate-y-1/2 font-mono text-sm select-none">
                    $
                  </span>
                  <Input
                    id="product-price"
                    type="text"
                    inputMode="numeric"
                    placeholder="0.00"
                    value={priceAmount > 0 ? formatPriceWithDots(priceAmount) : ''}
                    onChange={(e) => {
                      setPriceAmount(Number(stripPriceDots(e.target.value)) || 0);
                      if (fieldErrors.price)
                        setFieldErrors((prev) => ({ ...prev, price: undefined }));
                    }}
                    aria-invalid={fieldErrors.price ? 'true' : undefined}
                    aria-describedby={
                      fieldErrors.price ? 'product-price-error' : undefined
                    }
                    className="bg-surface-muted border-border text-foreground pl-7 font-mono text-base font-semibold"
                  />
                </div>
                {fieldErrors.price && (
                  <FieldError id="product-price-error">{fieldErrors.price}</FieldError>
                )}
                <p className="text-foreground-muted text-[11px]">
                  Precio de referencia del producto con separador de miles. Abajo puedes
                  asignar un precio específico a cada SKU si varía.
                </p>
              </div>
            </section>

            {/* ── Sección 4: Variantes e Inventario ─────────────────────── */}
            <section
              aria-labelledby="section-variants-title"
              className="border-border bg-surface space-y-4 rounded-none border p-5 shadow-sm sm:p-6"
            >
              <SectionHeader
                step={4}
                title="Variantes e Inventario"
                description="Una opción única o varias (tallas, colores, sabores). Cada opción tiene su código SKU, que se genera automáticamente."
              />

              {/* Selector de Modo: Simple vs Múltiples Variantes */}
              <div className="border-border bg-surface-muted/40 space-y-3 rounded-none border p-4">
                <div>
                  <span className="text-foreground block text-xs font-bold tracking-wide uppercase">
                    Modalidad de Producto
                  </span>
                  <p className="text-foreground-muted mt-0.5 text-[11px]">
                    ¿Este producto es una opción única o tiene variaciones (tallas,
                    colores, tipos)?
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    aria-pressed={isSimpleProductMode && variants.length <= 1}
                    onClick={() => {
                      setIsSimpleProductMode(true);
                      if (variants.length > 1) {
                        setVariants([
                          variants[0] || {
                            id: nextVariantDraftId(),
                            sku: '',
                            attrName: 'Tipo',
                            attrValue: 'Estándar',
                          },
                        ]);
                      }
                    }}
                    className={`focus-visible:ring-brand flex cursor-pointer items-start gap-3 rounded-none border p-3 text-left transition-all focus-visible:ring-2 focus-visible:outline-none ${
                      isSimpleProductMode && variants.length <= 1
                        ? 'border-brand bg-brand/10 text-foreground shadow-xs'
                        : 'border-border bg-surface text-foreground-muted hover:border-brand/40'
                    }`}
                  >
                    <Package className="text-brand mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <span className="block text-xs font-bold">
                        Producto Simple (Opción única)
                      </span>
                      <p className="text-foreground-muted mt-0.5 text-[10px] leading-relaxed">
                        No necesitas variantes. El producto se registra con su SKU
                        estándar directamente para inventario.
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    aria-pressed={!isSimpleProductMode || variants.length > 1}
                    onClick={() => {
                      setIsSimpleProductMode(false);
                      setShowVariantGuide(true);
                    }}
                    className={`focus-visible:ring-brand flex cursor-pointer items-start gap-3 rounded-none border p-3 text-left transition-all focus-visible:ring-2 focus-visible:outline-none ${
                      !isSimpleProductMode || variants.length > 1
                        ? 'border-brand bg-brand/10 text-foreground shadow-xs'
                        : 'border-border bg-surface text-foreground-muted hover:border-brand/40'
                    }`}
                  >
                    <Boxes className="text-brand mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <span className="block text-xs font-bold">
                        Producto con Variantes
                      </span>
                      <p className="text-foreground-muted mt-0.5 text-[10px] leading-relaxed">
                        Tallas, colores, sabores o modelos diferenciados con su propio SKU
                        y precio.
                      </p>
                    </div>
                  </button>
                </div>
              </div>

              {/* Guía didáctica para vendedores */}
              {(!isSimpleProductMode || variants.length > 1) && (
                <div className="border-brand/30 bg-brand/5 space-y-3 rounded-none border p-4 shadow-xs sm:p-5">
                  <div className="flex items-center justify-between">
                    <div className="text-brand flex items-center gap-2">
                      <Lightbulb className="text-brand h-4 w-4 shrink-0" />
                      <h4 className="text-xs font-bold tracking-wide uppercase">
                        ¿Cómo funcionan las variantes y el código SKU?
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
                        Si vendes por ejemplo{' '}
                        <strong className="text-foreground">Limones</strong> y tienes
                        variedades como{' '}
                        <strong className="text-foreground">Eureka</strong> y{' '}
                        <strong className="text-foreground">Taití</strong>, no necesitas
                        crear dos productos diferentes. Creas este único producto y le
                        agregas sus <strong className="text-foreground">variantes</strong>
                        :
                      </p>
                      <div className="border-border bg-surface space-y-1.5 rounded-none border p-3 font-mono text-[11px]">
                        <div>
                          <span className="text-brand font-bold">1. Atributo:</span> La
                          cualidad que cambia (ej. <em>Variedad</em>,{' '}
                          <em>Presentación</em>, <em>Tamaño</em> o <em>Color</em>).
                        </div>
                        <div>
                          <span className="text-brand font-bold">2. Valor:</span> La
                          opción específica (ej. <em>Eureka</em>, <em>Taití</em>,{' '}
                          <em>1 kg</em>, <em>Mediano</em>).
                        </div>
                        <div>
                          <span className="text-brand font-bold">3. Código SKU:</span>{' '}
                          Identificador único para bodega.{' '}
                          <em>¡Se genera automáticamente al escribir el valor!</em>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-foreground text-xs font-bold tracking-wider uppercase">
                    {isSimpleProductMode && variants.length <= 1
                      ? 'Código de Inventario (SKU)'
                      : 'Variantes del Producto (SKU) y Precios Individuales'}
                  </h3>
                  <p className="text-foreground-muted text-[11px]">
                    {isSimpleProductMode && variants.length <= 1
                      ? 'Código único de bodega asignado a este producto.'
                      : type === ProductType.Physical
                        ? 'Cada opción (variedad, tamaño, color) puede tener su propio precio y stock.'
                        : 'Define planes o licencias con precios diferenciados.'}
                  </p>
                </div>

                {!isSimpleProductMode && (
                  <Button
                    pill
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleAddVariant}
                    className="border-border text-brand hover:bg-surface-muted shrink-0 rounded-full font-mono text-xs"
                  >
                    <Plus className="mr-1 h-3.5 w-3.5" /> Añadir Variante
                  </Button>
                )}
              </div>

              <div className="space-y-3">
                {variants.map((variant, index) => (
                  <div
                    key={variant.id}
                    className="border-border bg-surface-muted/40 hover:border-brand/40 focus-within:border-brand/60 focus-within:bg-surface-muted/60 space-y-3 rounded-none border p-4 shadow-xs transition-all"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-foreground text-xs font-bold">
                        {isSimpleProductMode && variants.length <= 1
                          ? 'Identificador de Existencias'
                          : `Variante #${index + 1}`}
                      </span>
                      {variants.length > 1 && (
                        <Button
                          pill
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleRemoveVariant(index)}
                          aria-label={`Eliminar Variante #${index + 1}`}
                          className="text-destructive hover:text-destructive h-7 rounded-full px-2"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>

                    {(!isSimpleProductMode || variants.length > 1) && (
                      <div className="space-y-1.5">
                        <span className="text-foreground-muted flex items-center gap-1 font-mono text-[10px]">
                          <Sparkles className="text-brand h-3 w-3" /> Plantillas
                          sugeridas:
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {VARIANT_PRESETS.map((preset) => (
                            <button
                              key={preset.name}
                              type="button"
                              onClick={() => handleApplyPreset(index, preset)}
                              className="border-border bg-surface text-foreground-muted hover:border-brand/50 hover:text-brand cursor-pointer rounded-full border px-2.5 py-0.5 font-mono text-[10px] transition-colors"
                              title={preset.exampleDescription}
                            >
                              + {preset.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div
                      className={`grid grid-cols-1 ${
                        isSimpleProductMode && variants.length <= 1
                          ? 'sm:grid-cols-2'
                          : 'sm:grid-cols-2 lg:grid-cols-4'
                      } gap-3`}
                    >
                      <div>
                        <div className="mb-1 flex items-center justify-between">
                          <label
                            htmlFor={`variant-sku-${index}`}
                            className="text-foreground-muted block font-mono text-[10px] uppercase"
                          >
                            Código SKU
                          </label>
                          <button
                            type="button"
                            onClick={() => handleAutoGenerateSku(index)}
                            className="text-brand flex cursor-pointer items-center gap-0.5 font-mono text-[9px] hover:underline"
                            title="Regenerar SKU automáticamente"
                          >
                            <Sparkles className="h-2.5 w-2.5" /> Auto
                          </button>
                        </div>
                        <Input
                          id={`variant-sku-${index}`}
                          placeholder="SKU-REF-01"
                          value={variant.sku}
                          onChange={(e) => {
                            handleVariantChange(
                              index,
                              'sku',
                              e.target.value.toUpperCase(),
                            );
                            handleVariantChange(index, 'isSkuManual', true);
                            if (fieldErrors.variants)
                              setFieldErrors((prev) => ({
                                ...prev,
                                variants: undefined,
                              }));
                          }}
                          className="bg-surface border-border text-foreground px-3 font-mono text-xs"
                        />
                        <p className="text-foreground-muted mt-1 font-mono text-[9px]">
                          {variant.isSkuManual ? 'Manual' : 'Automático'}
                        </p>
                      </div>

                      {(!isSimpleProductMode || variants.length > 1) && (
                        <div>
                          <label
                            htmlFor={`variant-price-${index}`}
                            className="text-foreground-muted mb-1 block font-mono text-[10px] uppercase"
                          >
                            Precio SKU (COP)
                          </label>
                          <div className="relative">
                            <span className="text-foreground-muted absolute top-1/2 left-2.5 -translate-y-1/2 font-mono text-xs select-none">
                              $
                            </span>
                            <Input
                              id={`variant-price-${index}`}
                              type="text"
                              inputMode="numeric"
                              placeholder={
                                priceAmount > 0
                                  ? formatPriceWithDots(priceAmount)
                                  : 'Igual a base'
                              }
                              value={
                                variant.priceAmount
                                  ? formatPriceWithDots(variant.priceAmount)
                                  : ''
                              }
                              onChange={(e) =>
                                handleVariantChange(
                                  index,
                                  'priceAmount',
                                  e.target.value
                                    ? Number(stripPriceDots(e.target.value)) || undefined
                                    : undefined,
                                )
                              }
                              className="bg-surface border-border text-foreground pl-6 font-mono text-xs"
                            />
                          </div>
                          <p className="text-foreground-muted mt-1 font-mono text-[9px]">
                            Opcional (vacío = $
                            {priceAmount > 0 ? formatPriceWithDots(priceAmount) : '0'})
                          </p>
                        </div>
                      )}

                      <div
                        className={
                          isSimpleProductMode && variants.length <= 1 ? 'hidden' : 'block'
                        }
                      >
                        <label
                          htmlFor={`variant-attr-name-${index}`}
                          className="text-foreground-muted mb-1 block font-mono text-[10px] uppercase"
                        >
                          Atributo (¿Qué cambia?)
                        </label>
                        <Input
                          id={`variant-attr-name-${index}`}
                          placeholder="Nombre"
                          value={variant.attrName}
                          onChange={(e) =>
                            handleVariantChange(index, 'attrName', e.target.value)
                          }
                          className="bg-surface border-border text-foreground px-3 text-xs"
                        />
                        <p className="text-foreground-muted mt-1 font-mono text-[9px]">
                          Ej. Variedad, Talla, Peso
                        </p>
                      </div>

                      <div
                        className={
                          isSimpleProductMode && variants.length <= 1 ? 'hidden' : 'block'
                        }
                      >
                        <label
                          htmlFor={`variant-attr-value-${index}`}
                          className="text-foreground-muted mb-1 block font-mono text-[10px] uppercase"
                        >
                          Valor (¿Qué opción es?)
                        </label>
                        <Input
                          id={`variant-attr-value-${index}`}
                          placeholder="Valor"
                          value={variant.attrValue}
                          onChange={(e) => handleAttrValueChange(index, e.target.value)}
                          className="bg-surface border-border text-foreground px-3 text-xs"
                        />
                        <p className="text-foreground-muted mt-1 font-mono text-[9px]">
                          Ej. Eureka, Taití, 1 kg
                        </p>
                      </div>
                    </div>

                    {(!isSimpleProductMode || variants.length > 1) && (
                      <div className="border-border/50 grid grid-cols-1 gap-3 border-t pt-1 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor={`variant-attr2-name-${index}`}
                            className="text-foreground-muted mb-1 block font-mono text-[10px] uppercase"
                          >
                            2° Atributo Opcional (ej. Talla / Presentación / Garantía)
                          </label>
                          <Input
                            id={`variant-attr2-name-${index}`}
                            placeholder="Ej. Presentación"
                            value={variant.attr2Name ?? ''}
                            onChange={(e) =>
                              handleVariantChange(index, 'attr2Name', e.target.value)
                            }
                            className="bg-surface border-border text-foreground px-3 text-xs"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`variant-attr2-value-${index}`}
                            className="text-foreground-muted mb-1 block font-mono text-[10px] uppercase"
                          >
                            Valor 2° Atributo
                          </label>
                          <Input
                            id={`variant-attr2-value-${index}`}
                            placeholder="Ej. Edición Especial"
                            value={variant.attr2Value ?? ''}
                            onChange={(e) =>
                              handleVariantChange(index, 'attr2Value', e.target.value)
                            }
                            className="bg-surface border-border text-foreground px-3 text-xs"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {fieldErrors.variants && (
                <FieldError id="product-variants-error">
                  {fieldErrors.variants}
                </FieldError>
              )}
            </section>

            {/* ── Acción Principal ──────────────────────────────────────── */}
            <div className="border-border bg-surface space-y-2 rounded-none border p-5 shadow-sm sm:p-6">
              <Button
                pill
                type="submit"
                disabled={createProductMutation.isPending}
                className="bg-brand hover:bg-brand/90 text-primary-foreground shadow-brand/20 h-12 w-full rounded-full text-sm font-bold shadow-md transition-all active:scale-[0.98] disabled:opacity-50"
              >
                {createProductMutation.isPending ? (
                  <span className="flex items-center gap-2">
                    <Clock className="h-4 w-4 animate-spin" />
                    Registrando en el catálogo...
                  </span>
                ) : (
                  <span className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4" />
                    Publicar en Catálogo del Vendedor
                  </span>
                )}
              </Button>
              <p className="text-foreground-muted text-center text-[11px]">
                Al publicar, el producto quedará guardado en tu catálogo. Luego podrás
                cargar el stock inicial.
              </p>
            </div>
          </form>
        </div>

        {/* Lado Derecho: Estado de Éxito o Vista Previa (40% -> col-span-5) */}
        <div className="space-y-6 lg:col-span-5">
          {createdResult ? (
            <div className="border-brand/40 bg-surface animate-fade-in space-y-6 rounded-none border p-6 shadow-md sm:p-8">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="text-brand h-8 w-8" />
                <div>
                  <h2 className="text-foreground font-sans text-lg font-bold">
                    ¡Producto Registrado con Éxito!
                  </h2>
                  <p className="text-brand font-mono text-xs">
                    Publicado en catálogo comercial
                  </p>
                </div>
              </div>

              <div className="border-border space-y-3 border-t pt-4 font-mono text-xs">
                <div>
                  <span className="text-foreground-muted block">ID de Producto:</span>
                  <span className="text-foreground font-bold">
                    {createdResult.productId}
                  </span>
                </div>
                <div>
                  <span className="text-foreground-muted block">
                    Variantes creadas ({createdResult.variantIds.length}):
                  </span>
                  <div className="mt-1 space-y-1">
                    {createdResult.variantIds.map((varId, idx) => (
                      <div
                        key={varId}
                        className="bg-surface-muted border-border text-brand rounded-none border p-2"
                      >
                        Variante #{idx + 1}: {varId}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="border-border space-y-3 border-t pt-4">
                <p className="text-foreground-muted text-xs">
                  Las variantes físicas se crean inicialmente sin existencias (`canBeSold
                  = false`). Continúe al módulo de inventario para cargar el stock inicial
                  en bodega.
                </p>

                <div className="flex flex-col gap-2.5">
                  <Link
                    to="/seller/inventory"
                    search={{ variantId: createdResult.variantIds[0] } as never}
                  >
                    <Button
                      pill
                      className="bg-brand hover:bg-brand/90 text-primary-foreground w-full rounded-full font-bold"
                    >
                      <Boxes className="mr-2 h-4 w-4" />
                      Cargar Stock Inicial en Bodega
                    </Button>
                  </Link>

                  <Link to="/seller/products">
                    <Button
                      pill
                      variant="outline"
                      className="border-border text-foreground hover:bg-surface-muted w-full rounded-full text-xs font-medium"
                    >
                      <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
                      Ir a Mis Productos
                    </Button>
                  </Link>
                </div>
              </div>
            </div>
          ) : (
            <div className="border-border bg-surface sticky top-6 space-y-4 rounded-none border p-6 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="text-foreground-muted font-mono text-sm tracking-wider uppercase">
                  Vista Previa del Catálogo
                </h2>
                <span className="text-brand bg-brand/10 border-brand/20 inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px]">
                  <Sparkles className="h-3 w-3" /> En Vivo
                </span>
              </div>

              <div className="border-border bg-surface-muted/40 overflow-hidden rounded-none border shadow-xs transition-all">
                {/* Visualización de Fotografía de Producto en Vivo */}
                <div className="bg-surface-muted border-border relative flex aspect-[16/10] w-full items-center justify-center overflow-hidden border-b">
                  {imageUrl.trim() && !previewImageFailed ? (
                    <img
                      src={imageUrl.trim()}
                      alt={name || 'Vista previa del producto'}
                      onError={() => setPreviewImageFailed(true)}
                      className="h-full w-full object-cover object-center transition-all duration-300"
                    />
                  ) : (
                    <div className="text-foreground-muted flex h-full w-full flex-col items-center justify-center gap-2 p-6">
                      <div className="bg-surface border-border/60 flex h-12 w-12 items-center justify-center rounded-none border">
                        {previewImageFailed ? (
                          <ImageOff className="text-foreground-muted/50 h-6 w-6" />
                        ) : (
                          <Package className="text-foreground-muted/50 h-6 w-6" />
                        )}
                      </div>
                      <span className="text-foreground-muted font-mono text-xs">
                        {previewImageFailed
                          ? 'No se pudo cargar la imagen del enlace'
                          : 'Sin imagen cargada'}
                      </span>
                    </div>
                  )}

                  <div className="absolute top-2.5 right-2.5">
                    <span className="bg-surface/90 text-foreground border-border/50 inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold shadow-xs backdrop-blur-xs">
                      {type === ProductType.Physical ? (
                        <Package className="text-brand h-3 w-3" />
                      ) : (
                        <FileCode className="text-info h-3 w-3" />
                      )}
                      {type === ProductType.Physical ? 'Físico' : 'Digital'}
                    </span>
                  </div>
                </div>

                <div className="space-y-3 p-5">
                  <div className="space-y-1">
                    <div className="text-foreground-muted flex items-center gap-2 text-[11px]">
                      <span className="text-brand font-mono font-medium">
                        {type === ProductType.Physical
                          ? 'Producto Físico'
                          : 'Licencia Digital'}
                      </span>
                      <span>·</span>
                      <span className="text-success dark:text-success font-mono text-[10px] uppercase">
                        {category}
                      </span>
                      <span>·</span>
                      <span className="font-mono">
                        {variants.length} {variants.length === 1 ? 'opción' : 'variantes'}
                      </span>
                    </div>
                    <h3 className="text-foreground line-clamp-2 font-sans text-base leading-snug font-bold">
                      {name || 'Nombre del Producto'}
                    </h3>
                  </div>

                  <p className="text-foreground-muted line-clamp-3 text-xs leading-relaxed">
                    {description || 'Aquí aparecerá la descripción del producto...'}
                  </p>

                  {/* Jerarquía Tipográfica de Precios Optimizada */}
                  <div className="border-border border-t pt-3">
                    <span className="text-foreground-muted mb-0.5 block font-mono text-[10px] tracking-wider uppercase">
                      {variants.length > 1 ? 'Desde (Precio Base)' : 'Precio'}
                    </span>
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-foreground font-sans text-2xl font-extrabold tracking-tight tabular-nums sm:text-3xl">
                        ${priceAmount > 0 ? formatPriceWithDots(priceAmount) : '0'}
                      </span>
                      <span className="text-brand font-mono text-xs font-bold uppercase">
                        COP
                      </span>
                    </div>
                  </div>

                  {/* Selector en Buy Box del Comprador */}
                  <div className="border-border space-y-2 border-t pt-3">
                    <span className="text-foreground-muted block font-mono text-[10px] tracking-wider uppercase">
                      Selector en Buy Box del Comprador ({variants.length})
                    </span>
                    <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                      {variants.map((v, i) => {
                        const labelParts = [
                          v.attrName && v.attrValue
                            ? `${v.attrName}: ${v.attrValue}`
                            : null,
                          v.attr2Name && v.attr2Value
                            ? `${v.attr2Name}: ${v.attr2Value}`
                            : null,
                        ].filter(Boolean);
                        const effectivePrice =
                          v.priceAmount && v.priceAmount > 0
                            ? v.priceAmount
                            : priceAmount;
                        return (
                          <div
                            key={v.id}
                            className="border-border bg-surface flex items-center justify-between rounded-none border p-2.5 text-xs"
                          >
                            <div className="min-w-0 pr-2">
                              <div className="text-foreground truncate font-semibold">
                                {labelParts.length > 0
                                  ? labelParts.join(' · ')
                                  : `Opción #${i + 1}`}
                              </div>
                              <div className="text-foreground-muted truncate font-mono text-[10px]">
                                SKU: {v.sku || 'PENDIENTE'}
                              </div>
                            </div>
                            <div className="shrink-0 text-right">
                              <div className="flex items-baseline justify-end gap-1">
                                <span className="text-brand font-sans text-sm font-bold tabular-nums">
                                  ${formatPriceWithDots(effectivePrice || 0)}
                                </span>
                                <span className="text-foreground-muted font-mono text-[10px] font-normal uppercase">
                                  COP
                                </span>
                              </div>
                              <span className="text-foreground-muted block font-mono text-[10px]">
                                Opción #{i + 1}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
