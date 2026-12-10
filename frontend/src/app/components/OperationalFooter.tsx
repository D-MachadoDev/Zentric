import { LogoMark } from '@zentric/ui/logo';
import { Activity, Shield } from 'lucide-react';

interface OperationalFooterProps {
  roleLabel?: string;
}

export function OperationalFooter({
  roleLabel = 'Consola Operativa',
}: OperationalFooterProps) {
  return (
    <footer className="border-border bg-surface text-foreground-muted border-t px-4 py-3 text-xs sm:px-6">
      <div className="flex flex-col items-center justify-between gap-2.5 sm:flex-row">
        <div className="flex items-center gap-2">
          <LogoMark className="text-brand size-4 shrink-0" />
          <span className="text-foreground font-mono text-[11px] font-semibold">
            Zentric Platform
          </span>
          <span className="text-foreground-subtle">·</span>
          <span className="text-brand font-mono text-[11px] font-medium">
            {roleLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
          <span className="dark:text-success inline-flex items-center gap-1.5 text-emerald-600">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            <Activity className="inline h-3 w-3" />
            En Línea
          </span>
          <span className="text-foreground-subtle">·</span>
          <span className="flex items-center gap-1">
            <Shield className="text-foreground-muted h-3 w-3" />
            Sesión Segura RBAC
          </span>
          <span className="text-foreground-subtle">·</span>
          <span className="text-foreground-muted inline-flex items-center gap-1">
            <span>Developed with</span>
            <span
              className="text-rose-500 motion-safe:animate-pulse"
              role="img"
              aria-label="love"
            >
              ❤️
            </span>
          </span>
          <span className="text-foreground-subtle">·</span>
          <span>© {new Date().getFullYear()} Zentric Inc.</span>
        </div>
      </div>
    </footer>
  );
}
