import '@testing-library/jest-dom/vitest';
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppQueryClientProvider } from '../../../app/providers/AppQueryClientProvider';
import { ProductType } from '../../../core';
import { RecentlyViewedCarousel } from './RecentlyViewedCarousel';

const getRecentlyViewedProductsMock = vi.fn();

vi.mock('../productImages', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../productImages')>();
  return {
    ...actual,
    getRecentlyViewedProducts: () => getRecentlyViewedProductsMock(),
  };
});

function renderCarousel(props?: { title?: string; maxItems?: number }) {
  const rootRoute = createRootRoute({
    component: () => <RecentlyViewedCarousel {...props} />,
  });
  const router = createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  return render(
    <AppQueryClientProvider>
      <RouterProvider router={router} />
    </AppQueryClientProvider>,
  );
}

describe('RecentlyViewedCarousel', () => {
  beforeEach(() => {
    localStorage.clear();
    getRecentlyViewedProductsMock.mockReset();
  });

  it('renders nothing when guest history is empty', () => {
    getRecentlyViewedProductsMock.mockReturnValue([]);
    renderCarousel({ title: 'Historial vacío' });
    expect(screen.queryByRole('region', { name: 'Historial vacío' })).toBeNull();
  });

  it('renders guest recently viewed products capped by maxItems and scrolls on click', async () => {
    getRecentlyViewedProductsMock.mockReturnValue([
      {
        id: 'p1',
        name: 'Audífonos Pro',
        description: 'Audio',
        price: 199000,
        currency: 'COP',
        vendorId: 'v1',
        type: ProductType.Digital,
        variants: [],
      },
      {
        id: 'p2',
        name: 'Lámpara Minimal',
        description: 'Luz',
        price: 89000,
        currency: 'COP',
        vendorId: 'v1',
        type: ProductType.Digital,
        variants: [],
      },
    ]);

    renderCarousel({ title: 'Vistos Recientes', maxItems: 1 });
    expect(
      await screen.findByRole('region', { name: 'Vistos Recientes' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Audífonos Pro')).toBeInTheDocument();
    expect(screen.queryByText('Lámpara Minimal')).toBeNull();

    const list = screen
      .getByRole('region', { name: 'Vistos Recientes' })
      .querySelector('ul');
    expect(list).not.toBeNull();
    if (list) {
      Object.defineProperty(list, 'scrollWidth', { value: 1200, configurable: true });
      Object.defineProperty(list, 'clientWidth', { value: 300, configurable: true });
      Object.defineProperty(list, 'scrollLeft', {
        value: 10,
        writable: true,
        configurable: true,
      });
      const scrollByMock = vi.fn();
      list.scrollBy = scrollByMock;
      fireEvent.scroll(list);

      const nextBtn = await screen.findByRole('button', {
        name: 'Desplazar a la derecha',
      });
      const prevBtn = await screen.findByRole('button', {
        name: 'Desplazar a la izquierda',
      });
      fireEvent.click(nextBtn);
      fireEvent.click(prevBtn);
      expect(scrollByMock).toHaveBeenCalledTimes(2);
    }
  });
});
