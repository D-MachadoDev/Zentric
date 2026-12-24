import { act, fireEvent, render, screen } from '@testing-library/react';
import { forwardRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Product } from '../../../core';
import { CatalogHero } from './CatalogHero';

const heroQuery = vi.hoisted(() => vi.fn());

vi.mock('../../../core', () => ({ useHeroProductsQuery: heroQuery }));
vi.mock('@tanstack/react-router', () => ({
  Link: forwardRef<
    HTMLAnchorElement,
    { children: React.ReactNode; onFocus?: () => void }
  >(({ children, onFocus }, ref) => (
    <a href="/buyer/catalog/product" onFocus={onFocus} ref={ref}>
      {children}
    </a>
  )),
}));

const product = (index: number, imageUrl?: string): Product =>
  ({
    id: `product-${index}`,
    name: `Product ${index}`,
    imageUrl,
    price: 12000 + index,
    currency: 'COP',
  }) as Product;

function showProducts(products: Product[]) {
  heroQuery.mockReturnValue({
    data: products,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  heroQuery.mockReset();
});

describe('CatalogHero image loading', () => {
  it('prioritizes the lead image and waits to assign offscreen image sources', () => {
    const observed: Element[] = [];
    const disconnect = vi.fn();
    const callbacks: IntersectionObserverCallback[] = [];
    const configurations: (IntersectionObserverInit | undefined)[] = [];
    class TestIntersectionObserver {
      constructor(
        callback: IntersectionObserverCallback,
        options?: IntersectionObserverInit,
      ) {
        callbacks.push(callback);
        configurations.push(options);
      }
      observe(element: Element) {
        observed.push(element);
      }
      disconnect() {
        disconnect();
      }
    }
    vi.stubGlobal('IntersectionObserver', TestIntersectionObserver);
    showProducts([
      product(1, '/images/lead.jpg'),
      product(2, '/images/near.jpg'),
      product(3, '/images/far.jpg'),
    ]);

    render(<CatalogHero onExploreAll={vi.fn()} />);

    expect(screen.getByRole('img', { name: 'Product 1' })).toHaveAttribute(
      'fetchpriority',
      'high',
    );
    expect(screen.queryByRole('img', { name: 'Product 2' })).not.toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Product 3' })).not.toBeInTheDocument();
    expect(screen.queryByText('Sin imagen')).not.toBeInTheDocument();
    expect(callbacks).toHaveLength(2);
    expect(observed).toHaveLength(2);
    expect(configurations[0]).toMatchObject({
      rootMargin: '32px',
      root: expect.any(HTMLElement),
    });

    act(() =>
      callbacks[1]?.(
        [{ isIntersecting: false }] as IntersectionObserverEntry[],
        {} as IntersectionObserver,
      ),
    );
    expect(screen.queryByRole('img', { name: 'Product 3' })).not.toBeInTheDocument();

    act(() =>
      callbacks[0]?.(
        [{ isIntersecting: true }] as IntersectionObserverEntry[],
        {} as IntersectionObserver,
      ),
    );
    expect(screen.getByRole('img', { name: 'Product 2' })).toHaveAttribute(
      'src',
      '/images/near.jpg',
    );
    expect(screen.queryByRole('img', { name: 'Product 3' })).not.toBeInTheDocument();
    expect(disconnect).toHaveBeenCalled();
  });

  it('loads an offscreen card on keyboard focus and preserves the empty-image state', () => {
    class TestIntersectionObserver {
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal('IntersectionObserver', TestIntersectionObserver);
    showProducts([product(1), product(2, '/images/focus.jpg')]);

    render(<CatalogHero onExploreAll={vi.fn()} />);

    expect(screen.getByText('Sin imagen')).toBeInTheDocument();
    const secondary = screen.getByRole('link', { name: /Product 2/ });
    fireEvent.focus(secondary);
    expect(screen.getByRole('img', { name: 'Product 2' })).toHaveAttribute(
      'src',
      '/images/focus.jpg',
    );
  });

  it('loads secondary images when IntersectionObserver is unavailable and reports load failure', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    showProducts([product(1, '/images/lead.jpg'), product(2, '/images/secondary.jpg')]);

    render(<CatalogHero onExploreAll={vi.fn()} />);

    const secondary = screen.getByRole('img', { name: 'Product 2' });
    expect(secondary).toHaveAttribute('src', '/images/secondary.jpg');
    fireEvent.error(secondary);
    expect(screen.queryByRole('img', { name: 'Product 2' })).not.toBeInTheDocument();
    expect(screen.getByText('Sin imagen')).toBeInTheDocument();
  });
});
