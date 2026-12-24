import { Link } from '@tanstack/react-router';
import { Button } from '@zentric/ui';
import { ArrowUpRight, ImageOff } from 'lucide-react';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { type Product, useHeroProductsQuery } from '../../../core';
import { CatalogPlaceholder } from './CatalogPlaceholder';

function Feature({
  product,
  lead,
  railRef,
}: {
  product: Product;
  lead: boolean;
  railRef?: RefObject<HTMLDivElement | null>;
}) {
  const src = product.imageUrls?.find((url) => url.trim()) || product.imageUrl;
  const [failed, setFailed] = useState<string>();
  const [ready, setReady] = useState(lead);
  const cardRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (lead || ready) return;
    const card = cardRef.current;
    const rail = railRef?.current;
    if (!card || !rail) return;
    if (typeof IntersectionObserver === 'undefined') {
      setReady(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setReady(true);
          observer.disconnect();
        }
      },
      { root: rail, rootMargin: '32px' },
    );
    observer.observe(card);
    return () => observer.disconnect();
  }, [lead, railRef, ready]);

  return (
    <Link
      ref={cardRef}
      to="/buyer/catalog/$productId"
      params={{ productId: product.id }}
      onFocus={() => setReady(true)}
      className={`group focus-visible:outline-brand relative isolate flex min-w-0 overflow-hidden rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 ${lead ? 'min-h-72 flex-col justify-end bg-black text-white' : 'bg-surface text-foreground w-48 shrink-0 snap-start flex-col lg:w-auto'}`}
    >
      <div
        className={
          lead
            ? 'absolute inset-0 -z-10'
            : 'bg-surface-muted/50 relative h-32 overflow-hidden lg:h-40'
        }
      >
        {src && ready && failed !== src ? (
          <img
            src={src}
            alt={product.name}
            loading={lead ? 'eager' : 'lazy'}
            fetchPriority={lead ? 'high' : undefined}
            onError={() => setFailed(src)}
            className="size-full object-cover object-center motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-103"
          />
        ) : !src || failed === src ? (
          <div className="flex h-full items-start justify-center gap-2 pt-5 text-sm">
            <ImageOff aria-hidden="true" />
            Sin imagen
          </div>
        ) : null}
        {lead && (
          <div className="absolute inset-0 bg-linear-to-t from-black/90 via-black/30 to-transparent" />
        )}
      </div>
      <div
        className={
          lead
            ? 'bg-linear-to-t from-black/60 via-black/40 to-transparent px-5 pt-16 pb-5 sm:px-8 sm:pb-8'
            : 'flex flex-1 flex-col gap-1 p-3'
        }
      >
        {lead && (
          <span className="mb-2 block text-xs font-semibold tracking-widest uppercase">
            {product.category || 'Destacado'}
          </span>
        )}
        <h3
          className={
            lead
              ? 'max-w-[23ch] text-2xl leading-tight font-bold tracking-tight wrap-anywhere sm:text-4xl'
              : 'text-sm leading-snug font-medium wrap-anywhere'
          }
        >
          {product.name}
        </h3>
        <div
          className={`flex items-center justify-between gap-1 font-bold tabular-nums ${lead ? 'mt-4 text-xl' : 'mt-auto text-base'}`}
        >
          <span className="wrap-anywhere">
            $ {product.price.toLocaleString('es-CO', { maximumFractionDigits: 2 })}{' '}
            <span className="text-xs font-medium">{product.currency}</span>
          </span>
          <ArrowUpRight
            aria-hidden="true"
            className={lead ? 'size-6 shrink-0 text-white' : 'size-4 shrink-0'}
          />
        </div>
      </div>
    </Link>
  );
}

export function CatalogHero({ onExploreAll }: { onExploreAll: () => void }) {
  const { data, isLoading, isError, refetch } = useHeroProductsQuery();
  const railRef = useRef<HTMLDivElement>(null);
  if (isLoading)
    return (
      <div aria-hidden="true">
        <div className="mb-3 flex h-9 items-center justify-between">
          <CatalogPlaceholder className="h-6 w-2/5 rounded-lg" />
          <CatalogPlaceholder className="h-4 w-1/3 rounded-lg" />
        </div>
        <div className="grid gap-3 lg:grid-cols-[1.1fr_1fr]">
          <CatalogPlaceholder className="min-h-72 rounded-xl" />
          <div className="flex min-w-0 gap-3 overflow-hidden p-1 pb-3 lg:grid lg:grid-cols-2 lg:p-0">
            {['a', 'b', 'c', 'd'].map((key) => (
              <div
                key={key}
                className="bg-surface w-48 shrink-0 overflow-hidden rounded-xl lg:w-auto"
              >
                <CatalogPlaceholder className="h-32 lg:h-40" />
                <div className="space-y-1 p-3">
                  <CatalogPlaceholder className="h-[3.625rem] w-full rounded lg:h-[2.4rem]" />
                  <CatalogPlaceholder className="h-6 w-2/3 rounded" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  if (isError)
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 py-4">
        {' '}
        <p>No pudimos cargar los productos destacados</p>
        <Button variant="outline" onClick={() => refetch()}>
          Reintentar
        </Button>
      </div>
    );
  const [first, ...others] = data ?? [];
  if (!first) return null;
  return (
    <section id="destacados" aria-label="Referencias Destacadas">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold tracking-tight sm:text-2xl">Destacados</h2>
        <button
          type="button"
          onClick={onExploreAll}
          className="min-h-9 cursor-pointer text-sm font-semibold underline underline-offset-4 focus-visible:outline-2"
        >
          Explorar catálogo
        </button>
      </div>
      <div className={others.length ? 'grid gap-3 lg:grid-cols-[1.1fr_1fr]' : 'grid'}>
        <Feature product={first} lead />
        {others.length > 0 && (
          <div
            ref={railRef}
            className="flex min-w-0 snap-x gap-3 overflow-x-auto p-1 lg:grid lg:grid-cols-2 lg:overflow-visible lg:p-0"
          >
            {others.slice(0, 4).map((product) => (
              <Feature
                key={product.id}
                product={product}
                lead={false}
                railRef={railRef}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
