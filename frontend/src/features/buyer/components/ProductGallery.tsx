import { ChevronLeft, ChevronRight, ImageOff, Maximize2, X } from 'lucide-react';
import { useRef, useState } from 'react';

/**
 * Galería de la ficha de producto: una foto protagonista y la tira de
 * miniaturas del mismo producto en otros ángulos.
 *
 * Con una sola foto no dibuja miniaturas: no inventa un collage que el
 * vendedor no cargó. La imagen rota cae a un marcador explícito en lugar de
 * dejar el hueco vacío. El padre la remonta con `key={product.id}` para que la
 * foto activa arranque siempre en la primera.
 */
export function ProductGallery({ images, alt }: { images: string[]; alt: string }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [failed, setFailed] = useState<string[]>([]);
  const [portraits, setPortraits] = useState<string[]>([]);

  const viewer = useRef<HTMLDialogElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const [zoomed, setZoomed] = useState(false);

  const safeIndex = Math.min(activeIndex, Math.max(images.length - 1, 0));
  const current = images[safeIndex];
  const hasMany = images.length > 1;
  const isBroken = current ? failed.includes(current) : true;

  function move(step: number) {
    setZoomed(false);
    setActiveIndex((safeIndex + step + images.length) % images.length);
  }

  function toggleZoom() {
    const frame = viewport.current;
    setZoomed(!zoomed);
    if (!zoomed && frame) {
      requestAnimationFrame(() => {
        frame.scrollLeft = (frame.scrollWidth - frame.clientWidth) / 2;
        frame.scrollTop = (frame.scrollHeight - frame.clientHeight) / 2;
      });
    }
  }

  const control =
    'grid size-11 cursor-pointer place-items-center rounded-full bg-black/60 text-white hover:bg-black focus-visible:outline-2 focus-visible:outline-white';

  return (
    <figure className="space-y-3 sm:space-y-4">
      <div
        className={`bg-surface-muted/50 relative mx-auto flex max-h-[65svh] w-full items-center justify-center overflow-hidden rounded-xl ${current && portraits.includes(current) ? 'aspect-[4/5] max-w-[52svh]' : hasMany || isBroken ? 'aspect-square' : 'min-h-40'}`}
      >
        {isBroken ? (
          <div className="text-foreground-muted flex h-full w-full flex-col items-center justify-center gap-2">
            <ImageOff className="text-foreground-subtle h-8 w-8" aria-hidden="true" />
            <span className="text-xs">Imagen no disponible</span>
          </div>
        ) : (
          <button
            type="button"
            aria-label={`Ampliar imagen de ${alt}`}
            aria-haspopup="dialog"
            onClick={() => viewer.current?.showModal()}
            className="focus-visible:outline-brand size-full cursor-zoom-in focus-visible:outline-2 focus-visible:-outline-offset-2"
          >
            <img
              key={current}
              src={current}
              alt={alt}
              loading="eager"
              decoding="async"
              onLoad={(event) => {
                if (
                  current &&
                  event.currentTarget.naturalHeight > event.currentTarget.naturalWidth
                )
                  setPortraits((previous) =>
                    previous.includes(current) ? previous : [...previous, current],
                  );
              }}
              onError={() => {
                if (current) setFailed((prev) => [...prev, current]);
              }}
              className={
                hasMany
                  ? 'size-full object-contain'
                  : 'max-h-[65svh] w-full object-contain'
              }
            />
            <span className="bg-surface/95 text-foreground absolute top-3 right-3 grid size-9 place-items-center rounded-full">
              <Maximize2 size={17} aria-hidden="true" />
            </span>
          </button>
        )}

        {hasMany && (
          <span className="bg-surface/95 text-foreground pointer-events-none absolute right-3.5 bottom-3.5 rounded-md px-2 py-1 text-xs font-medium tabular-nums">
            {safeIndex + 1} / {images.length}
          </span>
        )}
      </div>

      {/* Tira inferior de miniaturas scrollable con snap (fila de 4-5 imagenes) */}
      {hasMany && (
        <fieldset
          aria-label="Fotos del producto"
          className="flex min-w-0 snap-x snap-mandatory scrollbar-none items-center gap-2.5 overflow-x-auto border-0 p-1 sm:gap-3"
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
                className={`focus-visible:outline-brand bg-surface size-16 shrink-0 cursor-pointer snap-start overflow-hidden rounded-lg border-2 focus-visible:outline-2 focus-visible:outline-offset-2 ${
                  selected
                    ? 'border-brand'
                    : 'hover:border-foreground-muted border-transparent'
                }`}
              >
                <img
                  src={src}
                  alt=""
                  loading="lazy"
                  className="size-full object-contain"
                />
              </button>
            );
          })}
        </fieldset>
      )}
      <dialog
        ref={viewer}
        aria-modal="true"
        aria-label={`Fotos de ${alt}`}
        className="fixed inset-0 m-auto h-[min(85dvh,900px)] max-h-[85dvh] w-[min(94vw,1100px)] max-w-none overflow-hidden rounded-2xl bg-surface p-0 text-foreground shadow-2xl backdrop:bg-black/55 open:flex open:flex-col [html:has(&[open])]:overflow-hidden"
        onClose={() => setZoomed(false)}
        onKeyDown={(event) => {
          if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
          const direction = event.key === 'ArrowLeft' ? -1 : 1;
          if (zoomed) {
            event.preventDefault();
            const frame = viewport.current;
            if (frame)
              frame.scrollBy({
                left: direction * Math.max(80, Math.round(frame.clientWidth * 0.25)),
                behavior: 'auto',
              });
            return;
          }
          if (!hasMany) return;
          event.preventDefault();
          move(direction);
        }}
      >
        <div className="flex items-center justify-end gap-2 px-4 py-2">
          {hasMany && (
            <span aria-live="polite" className="mr-auto text-sm tabular-nums">
              {safeIndex + 1} / {images.length}
            </span>
          )}
          {!isBroken && (
            <button
              type="button"
              className={control}
              onClick={toggleZoom}
              aria-label={zoomed ? 'Reducir a 1x' : 'Ampliar a 2x'}
            >
              {zoomed ? '1×' : '2×'}
            </button>
          )}
          <button
            type="button"
            className={control}
            aria-label="Cerrar visor"
            onClick={() => viewer.current?.close()}
          >
            <X aria-hidden="true" />
          </button>
        </div>
        <div ref={viewport} className="min-h-0 flex-1 overflow-auto overscroll-contain">
          {isBroken ? (
            <p className="grid h-full place-items-center">Imagen no disponible</p>
          ) : (
            <button
              type="button"
              onClick={toggleZoom}
              className={
                zoomed
                  ? 'block size-[200%] cursor-zoom-out'
                  : 'block size-full cursor-zoom-in'
              }
              aria-label={zoomed ? 'Reducir foto' : 'Ampliar foto'}
            >
              <img src={current} alt="" className="size-full object-contain" />
            </button>
          )}
        </div>
        {hasMany && (
          <div className="flex justify-center gap-6 py-2">
            <button
              type="button"
              className={control}
              aria-label="Foto anterior"
              onClick={() => move(-1)}
            >
              <ChevronLeft aria-hidden="true" />
            </button>
            <button
              type="button"
              className={control}
              aria-label="Foto siguiente"
              onClick={() => move(1)}
            >
              <ChevronRight aria-hidden="true" />
            </button>
          </div>
        )}
      </dialog>
    </figure>
  );
}
