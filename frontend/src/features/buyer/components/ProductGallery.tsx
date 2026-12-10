import { ImageOff } from 'lucide-react';
import { useState } from 'react';

/**
 * Galería de la ficha de producto: una foto protagonista y la tira de
 * miniaturas del mismo producto en otros ángulos.
 *
 * Con una sola foto no dibuja miniaturas: no inventa un collage que el
 * vendedor no cargó. La imágen rota cae a un marcador explícito en lugar de
 * dejar el hueco vacío. El padre la remonta con `key={product.id}` para que la
 * foto activa arranque siempre en la primera.
 */
export function ProductGallery({ images, alt }: { images: string[]; alt: string }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [failed, setFailed] = useState<string[]>([]);

  const safeIndex = Math.min(activeIndex, Math.max(images.length - 1, 0));
  const current = images[safeIndex];
  const hasMany = images.length > 1;
  const isBroken = current ? failed.includes(current) : true;

  return (
    <figure className="space-y-3 sm:space-y-4">
      {/* Marco de fotografía de estudio de borde a borde (lleno y limpio, sin padding envolvente) */}
      <div className="bg-surface-muted dark:bg-surface-secondary group relative mx-auto flex aspect-square max-h-[560px] w-full items-center justify-center overflow-hidden rounded-2xl border border-zinc-200/80 shadow-xs sm:aspect-[4/3] sm:rounded-3xl lg:aspect-[4/5] dark:border-zinc-800">
        {/* Badge flotante: Envío Gratuito (superficie opaca de alto contraste sobre fotos) */}
        <div className="absolute top-2.5 left-2.5 z-10 inline-flex max-w-[calc(100%-1.5rem)] items-center gap-1.5 rounded-full border border-emerald-200 bg-white/95 px-2.5 py-1 text-[10px] font-semibold text-emerald-800 shadow-sm sm:top-3.5 sm:left-3.5 sm:text-[11px] dark:border-emerald-700/80 dark:bg-zinc-900/95 dark:text-emerald-300">
          <span
            className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-emerald-500"
            aria-hidden="true"
          />
          <span className="truncate">Envío 100% Gratuito</span>
        </div>

        {isBroken ? (
          <div className="text-foreground-muted flex h-full w-full flex-col items-center justify-center gap-2">
            <ImageOff className="text-foreground-subtle h-8 w-8" aria-hidden="true" />
            <span className="text-xs">Imagen no disponible</span>
          </div>
        ) : (
          <img
            key={current}
            src={current}
            alt={alt}
            loading="eager"
            decoding="async"
            onError={() => {
              if (current) setFailed((prev) => [...prev, current]);
            }}
            className="h-full w-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-103 motion-reduce:transition-none"
          />
        )}

        {hasMany && (
          <span className="absolute right-3.5 bottom-3.5 rounded-full border border-white/20 bg-black/60 px-3 py-0.5 text-[11px] font-semibold text-white tabular-nums shadow-xs backdrop-blur-md">
            {safeIndex + 1} / {images.length}
          </span>
        )}
      </div>

      {/* Tira inferior de miniaturas scrollable con snap (fila de 4-5 imágenes) */}
      {hasMany && (
        <fieldset
          aria-label="Fotos del producto"
          className="flex min-w-0 snap-x snap-mandatory scrollbar-none items-center gap-2.5 overflow-x-auto border-0 pt-1 pb-2 sm:gap-3"
        >
          {images.map((src, index) => {
            const selected = index === safeIndex;
            return (
              <button
                key={src}
                type="button"
                onClick={() => setActiveIndex(index)}
                aria-label={`Ver foto ${index + 1} de ${images.length}`}
                aria-pressed={selected}
                className={`focus-visible:ring-brand bg-surface-muted dark:bg-surface-secondary relative size-18 shrink-0 cursor-pointer snap-start overflow-hidden rounded-xl border p-0 transition-all focus-visible:ring-2 focus-visible:outline-none sm:size-22 sm:rounded-2xl ${
                  selected
                    ? 'ring-brand/30 scale-102 border-zinc-950 opacity-100 shadow-xs ring-2 dark:border-white'
                    : 'border-zinc-200 opacity-60 hover:border-zinc-400 hover:opacity-100 dark:border-zinc-800'
                }`}
              >
                <img
                  src={src}
                  alt=""
                  loading="lazy"
                  className="h-full w-full object-cover object-center"
                />
              </button>
            );
          })}
        </fieldset>
      )}
    </figure>
  );
}
