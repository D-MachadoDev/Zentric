export type ConversionEventName =
  | 'product_view'
  | 'add_to_cart'
  | 'checkout_start'
  | 'checkout_blocked_missing_doc'
  | 'register_buyer'
  | 'order_paid';

export interface ConversionEvent {
  name: ConversionEventName;
  timestamp: string;
  productId?: string;
  variantId?: string;
  orderId?: string;
  quantity?: number;
  value?: number;
  currency?: string;
}

type ConversionListener = (event: ConversionEvent) => void;

const MAX_BUFFERED_EVENTS = 100;
const bufferedEvents: ConversionEvent[] = [];
const listeners = new Set<ConversionListener>();

/**
 * Emits a typed, privacy-safe conversion event (no PII, no fake metrics).
 * Consumers can subscribe in-memory or listen to the `zentric:conversion` window event.
 */
export function trackConversionEvent(
  name: ConversionEventName,
  payload: Omit<ConversionEvent, 'name' | 'timestamp'> = {},
): ConversionEvent {
  const event: ConversionEvent = {
    name,
    timestamp: new Date().toISOString(),
    ...payload,
  };

  bufferedEvents.push(event);
  if (bufferedEvents.length > MAX_BUFFERED_EVENTS) {
    bufferedEvents.shift();
  }

  for (const listener of listeners) {
    try {
      listener(event);
    } catch {
      // Isolate subscriber errors from checkout and catalog flows.
    }
  }

  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(
      new CustomEvent<ConversionEvent>('zentric:conversion', { detail: event }),
    );
  }

  return event;
}

export function subscribeConversionEvents(listener: ConversionListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getConversionEvents(): readonly ConversionEvent[] {
  return [...bufferedEvents];
}

export function clearConversionEvents(): void {
  bufferedEvents.length = 0;
}
