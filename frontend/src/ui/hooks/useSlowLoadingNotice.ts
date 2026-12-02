import { useEffect, useState } from 'react';

/**
 * Devuelve true únicamente cuando una operación de carga sigue activa pasado `thresholdMs`
 * (por defecto 3000 ms), evitando mostrar avisos innecesarios en respuestas rápidas.
 */
export function useSlowLoadingNotice(isLoading: boolean, thresholdMs = 3000): boolean {
  const [hasTimedOut, setHasTimedOut] = useState(false);

  useEffect(() => {
    if (!isLoading) return;

    const timer = window.setTimeout(() => {
      setHasTimedOut(true);
    }, thresholdMs);

    return () => {
      window.clearTimeout(timer);
      setHasTimedOut(false);
    };
  }, [isLoading, thresholdMs]);

  return isLoading && hasTimedOut;
}
