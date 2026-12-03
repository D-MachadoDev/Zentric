import { useEffect } from 'react';
import { useState, type ReactNode } from 'react';
import {
  LayoutDashboard,
  Package,
  Layers,
  Warehouse as WarehouseIcon,
  ShoppingBag,
  Truck,
  RotateCcw,
  Wallet,
  Store,
} from 'lucide-react';
import { LayoutHeader } from './LayoutHeader';
import { LayoutSidebar, type NavGroup, type NavItem } from './LayoutSidebar';
import { OperationalFooter } from '../components/OperationalFooter';
import { useAuth } from '../providers/authContext';
import { useNavigate } from '@tanstack/react-router';
import { UserRole } from '../../core';

const sellerAnchor: NavItem[] = [
  { href: '/seller', label: 'Panel del Vendedor', icon: LayoutDashboard },
];

const sellerGroups: NavGroup[] = [
  {
    label: 'Catálogo',
    items: [
      { href: '/seller/products', label: 'Mis Productos', icon: Package },
      { href: '/seller/inventory', label: 'Mi Inventario', icon: Layers },
      { href: '/seller/warehouses', label: 'Mis Bodegas', icon: WarehouseIcon },
    ],
  },
  {
    label: 'Ventas',
    items: [
      { href: '/seller/orders', label: 'Pedidos Recibidos', icon: ShoppingBag },
      { href: '/seller/fulfillments', label: 'Cola de Despachos', icon: Truck },
      { href: '/seller/returns', label: 'Resolución Devoluciones', icon: RotateCcw },
    ],
  },
  {
    label: 'Negocio y Finanzas',
    items: [
      { href: '/seller/pagos', label: 'Saldo y Billetera', icon: Wallet },
      { href: '/seller/perfil', label: 'Mi Tienda y Marca', icon: Store },
    ],
  },
];

interface SellerLayoutProps {
  children?: ReactNode;
}

/**
 * Shell del Vendedor — "Estudio del Vendedor".
 * Exige rol Seller o Administrator en beforeLoad (SellerShell).
 *
 * Estructura diferenciada: barra lateral persistente con secciones mono-caps
 * (Catálogo / Ventas) tipo taller de gestión, acento violeta de socio
 * comercial. El lienzo completo queda para rejillas de catálogo.
 */
export function SellerLayout({ children }: SellerLayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { session } = useAuth();
  const navigate = useNavigate();

  // Título de documento dinámico
  useEffect(() => {
    document.title = 'Zentric · Consola del Vendedor';
  }, []);

  // Defensa en profundidad: verificar sesión al montar y al restaurar de bfcache.
  // Los guardas beforeLoad del router no se ejecutan al restaurar de back-forward cache.
  useEffect(() => {
    const token = session.getAccessToken();
    const userRole = session.getRole();
    if (
      token === null ||
      userRole === null ||
      (userRole !== UserRole.Seller && userRole !== UserRole.Administrator)
    ) {
      void navigate({ to: '/login', search: { aviso: 'sin-sesion' } as never });
    }
  }, [session, navigate]);

  // También escuchar el evento pageshow que dispara al restaurar de bfcache
  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        const token = session.getAccessToken();
        const userRole = session.getRole();
        if (
          token === null ||
          userRole === null ||
          (userRole !== UserRole.Seller && userRole !== UserRole.Administrator)
        ) {
          void navigate({ to: '/login', search: { aviso: 'sin-sesion' } as never });
        }
      }
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, [session, navigate]);

  return (
    <div data-role="seller" className="bg-background text-foreground flex min-h-screen">
      <LayoutSidebar
        items={sellerAnchor}
        groups={sellerGroups}
        homeHref="/seller"
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <LayoutHeader
          title="Consola del Vendedor"
          onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
        />

        <main className="bg-background flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          {children}
        </main>

        <OperationalFooter roleLabel="Estudio del Vendedor & Catálogo" />
      </div>
    </div>
  );
}
