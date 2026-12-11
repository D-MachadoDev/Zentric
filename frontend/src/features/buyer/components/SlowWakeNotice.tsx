import { useSlowLoadingNotice } from '@zentric/ui';
import { Clock } from 'lucide-react';

export interface SlowWakeNoticeProps {
  isLoading: boolean;
  thresholdMs?: number;
}

/**
 * Aviso progresivo para arranques en frío del servidor: permanece invisible durante
 * los primeros 3 segundos y solo aparece si la respuesta demora más de lo normal.
 */
export function SlowWakeNotice({ isLoading, thresholdMs = 3000 }: SlowWakeNoticeProps) {
  const showNotice = useSlowLoadingNotice(isLoading, thresholdMs);

  if (!showNotice) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 shadow-2xs sm:items-center dark:border-amber-800/80 dark:bg-amber-950/90 dark:text-amber-100"
    >
      <Clock
        className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 motion-safe:animate-pulse sm:mt-0 dark:text-amber-300"
        aria-hidden="true"
      />
      <span>
        <strong className="font-semibold">Conectando con el servidor…</strong> Si es la
        primera visita tras unos minutos sin tráfico, puede tardar unos segundos en
        despertar.
      </span>
    </div>
  );
}
