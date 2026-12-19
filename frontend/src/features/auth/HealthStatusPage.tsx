import { Link } from '@tanstack/react-router';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Logo,
  Skeleton,
} from '@zentric/ui';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Database,
  RefreshCw,
  Server,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import { useHealthQuery } from '../../core';

/**
 * Pantalla de Estado y Telemetría del Sistema (Frontend-Role-Modules sección 2.1).
 * Expone la sonda técnica pública consumiendo GET /health.
 */
export function HealthStatusPage() {
  const {
    data: health,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useHealthQuery();
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());

  const handleRefresh = async () => {
    await refetch();
    setLastRefreshed(new Date());
  };

  const getStatusBadge = (status: string | undefined) => {
    switch (status) {
      case 'healthy':
        return (
          <Badge className="bg-success/15 text-success border-success/30 flex items-center gap-1.5 px-3 py-1 text-xs font-semibold tabular-nums">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            OPERACIONAL (HEALTHY)
          </Badge>
        );
      case 'degraded':
        return (
          <Badge className="bg-warning/15 text-warning border-warning/30 flex items-center gap-1.5 px-3 py-1 text-xs font-semibold tabular-nums">
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            DEGRADADO (DEGRADED)
          </Badge>
        );
      default:
        return (
          <Badge className="bg-destructive/15 text-destructive border-destructive/30 flex items-center gap-1.5 px-3 py-1 text-xs font-semibold tabular-nums">
            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
            FUERA DE LÍNEA (UNHEALTHY)
          </Badge>
        );
    }
  };

  const getDbBadge = (dbStatus: string | undefined) => {
    const isUp = dbStatus === 'up';
    return (
      <Badge
        variant="outline"
        className={`px-2.5 py-0.5 text-xs font-semibold tabular-nums ${
          isUp
            ? 'border-success/30 text-success bg-success/10'
            : 'border-destructive/30 text-destructive bg-destructive/10'
        }`}
      >
        {isUp ? 'CONECTADO (UP)' : 'DESCONECTADO (DOWN)'}
      </Badge>
    );
  };

  return (
    <div className="text-foreground my-4 w-full max-w-4xl space-y-6">
      {/* Encabezado */}
      <div className="w-full space-y-6">
        <div className="border-border flex flex-col items-start justify-between gap-4 border-b pb-6 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <Logo />
            <div>
              <h1 className="text-foreground font-sans text-xl font-bold tracking-tight sm:text-2xl">
                Telemetría y Estado de Infraestructura
              </h1>
              <p className="text-foreground-muted font-mono text-xs">
                Sonda de diagnóstico central · Zentric Marketplace API
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link to="/login">
              <Button
                variant="outline"
                size="sm"
                className="border-border text-foreground-muted hover:text-foreground"
              >
                <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
                Volver al Acceso
              </Button>
            </Link>

            <Button
              variant="secondary"
              size="sm"
              onClick={handleRefresh}
              disabled={isFetching}
              className="bg-surface border-border text-foreground hover:bg-surface-muted border"
            >
              <RefreshCw
                className={`mr-1.5 h-3.5 w-3.5 ${isFetching ? 'motion-safe:animate-spin' : ''}`}
                aria-hidden="true"
              />
              Actualizar
            </Button>
          </div>
        </div>

        {/* Panel principal de estado */}
        {isLoading ? (
          <div className="space-y-4" role="status" aria-busy="true">
            <Skeleton className="bg-surface-muted h-28 w-full rounded-xl" />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Skeleton className="bg-surface-muted h-24 rounded-xl" />
              <Skeleton className="bg-surface-muted h-24 rounded-xl" />
              <Skeleton className="bg-surface-muted h-24 rounded-xl" />
            </div>
            <span className="sr-only">Consultando estado de infraestructura…</span>
          </div>
        ) : isError ? (
          <Alert
            variant="destructive"
            className="border-destructive/40 bg-destructive/10 text-destructive"
          >
            <XCircle className="text-destructive h-5 w-5" aria-hidden="true" />
            <AlertTitle>Fallo de Conexión con la API</AlertTitle>
            <AlertDescription className="space-y-3">
              <p>
                {error instanceof Error
                  ? error.message
                  : 'No se pudo contactar el endpoint /health. El servicio podría estar temporalmente inaccesible.'}
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={handleRefresh}
                disabled={isFetching}
              >
                <RefreshCw
                  className={`mr-1.5 h-3.5 w-3.5 ${isFetching ? 'motion-safe:animate-spin' : ''}`}
                  aria-hidden="true"
                />
                Reintentar
              </Button>
            </AlertDescription>
          </Alert>
        ) : (
          <div className="space-y-6">
            {/* Tarjeta Dominante (Hero KPI Strip) */}
            <div className="border-border bg-surface flex flex-col items-start justify-between gap-6 rounded-xl border p-6 shadow-xs sm:flex-row sm:items-center sm:p-8">
              <div className="space-y-2">
                <span className="text-foreground-muted text-xs font-semibold tracking-wider uppercase">
                  Estado Global del Sistema
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="text-foreground font-sans text-3xl font-bold tracking-tight sm:text-4xl">
                    API Core v1.1.0
                  </h2>
                  {getStatusBadge(health?.status)}
                </div>
                <p className="text-foreground-muted text-sm">
                  Orquestación Hexagonal, Dispatcher de eventos y canal seguro de
                  autorización activo.
                </p>
              </div>

              <div className="text-foreground-muted flex flex-col gap-1 text-xs tabular-nums sm:items-end">
                <div className="flex items-center gap-1.5">
                  <Clock
                    className="text-foreground-muted h-3.5 w-3.5"
                    aria-hidden="true"
                  />
                  <span>Último sondeo: {lastRefreshed.toLocaleTimeString()}</span>
                </div>
                <div>
                  Timestamp API:{' '}
                  {health?.timestamp
                    ? new Date(health.timestamp).toLocaleTimeString()
                    : 'N/A'}
                </div>
              </div>
            </div>

            {/* Cuadrícula de Componentes de Infraestructura */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {/* Tarjeta Base de Datos */}
              <div className="border-border bg-surface space-y-3 rounded-xl border p-5 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-foreground flex items-center gap-2">
                    <Database
                      className="text-success h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="text-xs font-semibold tracking-wider uppercase">
                      PostgreSQL 16
                    </span>
                  </div>
                  {getDbBadge(health?.database)}
                </div>
                <p className="text-foreground-muted text-xs leading-relaxed">
                  14 DbSets con modelos mapeados, migraciones al día y Unit of Work
                  transaccional.
                </p>
              </div>

              {/* Tarjeta Pipeline y Handlers */}
              <div className="border-border bg-surface space-y-3 rounded-xl border p-5 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-foreground flex items-center gap-2">
                    <Server
                      className="text-success h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="text-xs font-semibold tracking-wider uppercase">
                      Dispatcher CQRS
                    </span>
                  </div>
                  <Badge
                    variant="outline"
                    className="border-success/30 text-success bg-success/10 text-xs font-semibold"
                  >
                    ACTIVO
                  </Badge>
                </div>
                <p className="text-foreground-muted text-xs leading-relaxed">
                  Validaciones FluentValidation en pipeline antes de alcanzar los handlers
                  de dominio.
                </p>
              </div>

              {/* Tarjeta Fondo Background Service */}
              <div className="border-border bg-surface space-y-3 rounded-xl border p-5 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-foreground flex items-center gap-2">
                    <Activity
                      className="text-success h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="text-xs font-semibold tracking-wider uppercase">
                      Timeout Service
                    </span>
                  </div>
                  <Badge
                    variant="outline"
                    className="border-info/30 text-info bg-info/10 text-xs font-semibold tabular-nums"
                  >
                    15 MIN RECOVERY
                  </Badge>
                </div>
                <p className="text-foreground-muted text-xs leading-relaxed">
                  Barrido de carritos y recuperación de stock vencido con protección
                  contra fallos.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
