import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearConversionEvents,
  getConversionEvents,
  subscribeConversionEvents,
  trackConversionEvent,
} from '../conversionEvents';

describe('conversionEvents', () => {
  beforeEach(() => {
    clearConversionEvents();
  });

  it('buffers real events and notifies subscribers with typed payload', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeConversionEvents(listener);

    const emitted = trackConversionEvent('add_to_cart', {
      productId: 'prod-1',
      variantId: 'var-1',
      quantity: 2,
      value: 100000,
      currency: 'COP',
    });

    expect(emitted.name).toBe('add_to_cart');
    expect(listener).toHaveBeenCalledWith(emitted);
    expect(getConversionEvents()).toHaveLength(1);

    unsubscribe();
    trackConversionEvent('register_buyer');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(getConversionEvents()).toHaveLength(2);
  });

  it('isolates subscriber errors without blocking other listeners', () => {
    const badListener = vi.fn(() => {
      throw new Error('boom');
    });
    const goodListener = vi.fn();
    const unsubBad = subscribeConversionEvents(badListener);
    const unsubGood = subscribeConversionEvents(goodListener);

    expect(() =>
      trackConversionEvent('checkout_start', { orderId: 'ord-1' }),
    ).not.toThrow();
    expect(goodListener).toHaveBeenCalledTimes(1);

    unsubBad();
    unsubGood();
  });

  it('caps buffered events to the latest 100 entries', () => {
    for (let i = 0; i < 120; i += 1) {
      trackConversionEvent('product_view', { productId: `prod-${i}` });
    }

    const events = getConversionEvents();
    expect(events).toHaveLength(100);
    expect(events[0]?.productId).toBe('prod-20');
    expect(events[99]?.productId).toBe('prod-119');
  });
});
