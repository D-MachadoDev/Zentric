import { Link } from '@tanstack/react-router';
import { Logo, Skeleton } from '@zentric/ui';
import { Clock, CreditCard, FileText, Headphones, Lock, ShieldCheck } from 'lucide-react';
import { useCategoriesQuery } from '../../core';

export function BuyerFooter() {
  const { data: categories, isLoading: areCategoriesLoading } = useCategoriesQuery();

  return (
    <footer className="border-border/80 bg-surface text-foreground border-t transition-colors duration-200">
      {/* ── 1. Columnas Principales de Enlaces y Recursos ── */}
      <div className="mx-auto max-w-[1440px] px-4 py-12 sm:px-6 lg:px-8 2xl:max-w-[1600px]">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-5">
          {/* Columna de Marca (2 slots en lg) */}
          <div className="space-y-4 lg:col-span-2">
            <div className="flex items-center gap-2.5">
              <Logo className="h-7" />
              <span className="border-brand/30 bg-brand/10 text-brand rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-wide uppercase">
                Marketplace Oficial
              </span>
            </div>
            <p className="text-foreground-muted max-w-sm text-xs leading-relaxed sm:text-sm">
              Plataforma centralizada de comercio electrónico con inventario físico
              garantizado, despacho seguro y protección de compra integral.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <span className="border-border bg-surface text-foreground-muted inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium">
                <Lock className="text-brand h-3.5 w-3.5" />
                Conexión Segura SSL
              </span>
              <span className="border-border bg-surface text-foreground-muted inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium">
                <CreditCard className="h-3.5 w-3.5 text-emerald-600" />
                Pagos Certificados
              </span>
            </div>
          </div>

          {/* Columna: Explorar Catálogo */}
          <div className="space-y-3">
            <h5 className="text-foreground text-xs font-bold tracking-wider uppercase">
              Comprar
            </h5>
            <ul className="text-foreground-muted space-y-1 text-xs sm:text-sm">
              <li>
                <Link
                  to="/buyer"
                  className="hover:text-brand inline-flex min-h-7 items-center py-0.5 transition-colors"
                >
                  Todo el Catálogo
                </Link>
              </li>
              {areCategoriesLoading &&
                Array.from({ length: 3 }, (_, index) => `category-skeleton-${index}`).map(
                  (key) => (
                    <li key={key} aria-hidden="true">
                      <Skeleton className="h-3.5 w-32 rounded" />
                    </li>
                  ),
                )}
              {(categories ?? []).map((category) => (
                <li key={category.id}>
                  <Link
                    to="/buyer"
                    search={{ cat: category.id } as never}
                    className="hover:text-brand inline-flex min-h-7 items-center py-0.5 transition-colors"
                  >
                    {category.name}
                  </Link>
                </li>
              ))}
              <li>
                <Link
                  to="/buyer"
                  search={{ filter: 'ofertas' }}
                  className="inline-flex min-h-7 items-center py-0.5 font-semibold text-amber-700 transition-colors hover:text-amber-800"
                >
                  Ofertas Destacadas
                </Link>
              </li>
            </ul>
          </div>

          {/* Columna: Mi Cuenta y Soporte */}
          <div className="space-y-3">
            <h5 className="text-foreground text-xs font-bold tracking-wider uppercase">
              Mi Cuenta
            </h5>
            <ul className="text-foreground-muted space-y-1 text-xs sm:text-sm">
              <li>
                <Link
                  to="/buyer/orders"
                  className="hover:text-brand inline-flex min-h-7 items-center py-0.5 transition-colors"
                >
                  Mis Pedidos y Compras
                </Link>
              </li>
              <li>
                <Link
                  to="/buyer/cart"
                  className="hover:text-brand inline-flex min-h-7 items-center py-0.5 transition-colors"
                >
                  Carrito Activo
                </Link>
              </li>
              <li>
                <Link
                  to="/buyer/profile"
                  className="hover:text-brand inline-flex min-h-7 items-center py-0.5 transition-colors"
                >
                  Direcciones y Perfil
                </Link>
              </li>
              <li>
                <Link
                  to="/buyer/returns/new"
                  className="hover:text-brand inline-flex min-h-7 items-center py-0.5 transition-colors"
                >
                  Solicitar Devolución
                </Link>
              </li>
              <li>
                <a
                  href="mailto:ayuda@zentric.local"
                  className="text-foreground-muted hover:text-brand inline-flex min-h-7 items-center gap-1.5 py-0.5 transition-colors"
                >
                  <Headphones className="text-brand h-3.5 w-3.5" />
                  Soporte al Comprador
                </a>
              </li>
            </ul>
          </div>

          {/* Columna: Confianza y Legal */}
          <div className="space-y-3">
            <h5 className="text-foreground text-xs font-bold tracking-wider uppercase">
              Transparencia
            </h5>
            <ul className="text-foreground-muted space-y-1 text-xs sm:text-sm">
              <li className="flex items-center gap-1.5">
                <FileText className="text-foreground-subtle h-3.5 w-3.5 shrink-0" />
                <Link
                  to="/legal"
                  className="hover:text-brand inline-flex min-h-7 items-center py-0.5 transition-colors"
                >
                  Aviso Legal y Estatuto
                </Link>
              </li>
              <li className="flex items-center gap-1.5">
                <ShieldCheck className="text-foreground-subtle h-3.5 w-3.5 shrink-0" />
                <Link
                  to="/terms"
                  className="hover:text-brand inline-flex min-h-7 items-center py-0.5 transition-colors"
                >
                  Términos y Condiciones
                </Link>
              </li>
              <li className="flex items-center gap-1.5">
                <Lock className="text-foreground-subtle h-3.5 w-3.5 shrink-0" />
                <Link
                  to="/privacy"
                  className="hover:text-brand inline-flex min-h-7 items-center py-0.5 transition-colors"
                >
                  Política de Privacidad
                </Link>
              </li>
              <li className="flex items-center gap-1.5">
                <Clock className="text-foreground-subtle h-3.5 w-3.5 shrink-0" />
                <Link
                  to="/cookies"
                  className="hover:text-brand inline-flex min-h-7 items-center py-0.5 transition-colors"
                >
                  Ventana de Compra Protegida
                </Link>
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* ── 2. Barra Final de Derechos y Enlaces Institucionales ── */}
      <div className="border-border/60 bg-surface-muted/30 border-t px-4 py-4 sm:px-6 lg:px-8">
        <div className="text-foreground-muted mx-auto flex max-w-[1440px] flex-col items-center justify-between gap-3 text-xs sm:flex-row 2xl:max-w-[1600px]">
          <div className="flex flex-wrap items-center gap-2">
            <p>
              © {new Date().getFullYear()} Zentric Marketplace. Todos los derechos
              reservados.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <Link to="/buyer" className="hover:text-brand transition-colors">
              Red de Bodegas Físicas
            </Link>
            <span>·</span>
            <Link to="/buyer/orders" className="hover:text-brand transition-colors">
              Despacho Verificado
            </Link>
            <span>·</span>
            <Link
              to="/acceso-corporativo"
              className="text-foreground-muted hover:text-brand font-medium transition-colors"
            >
              Portal Operativo (Vendedores y Logística)
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
