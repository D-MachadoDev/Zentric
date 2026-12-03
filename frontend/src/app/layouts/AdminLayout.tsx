import { useEffect } from 'react';
import { useState, type ReactNode } from 'react';
import { LayoutDashboard, Users, Boxes, Sliders, RotateCcw, Receipt } from 'lucide-react';
import { LayoutHeader } from './LayoutHeader';
import { LayoutSidebar, type NavGroup, type NavItem } from './LayoutSidebar';
import { OperationalFooter } from '../components/OperationalFooter';
import { useAuth } from '../providers/authContext';
import { useNavigate } from '@tanstack/react-router';
import { UserRole } from '../../core';

const adminAnchor: NavItem[] = [
  { href: '/admin', label: 'Panel General', icon: LayoutDashboard },
];

const adminGroups: NavGroup[] = [
  {
    label: 'GOBERNANZA',
    items: [{ href: '/admin/users', label: 'Directorio de Usuarios', icon: Users }],
  },
  {
    label: 'INFRAESTRUCTURA',
    items: [
      { href: '/admin/warehouses', label: 'Red de Bodegas', icon: Boxes },
      {
        href: '/admin/inventory-adjustments',
        label: 'Ajustes de Inventario',
        icon: Sliders,
      },
    ],
  },
  {
    label: 'FINANZAS & POSTVENTA',
    items: [
      { href: '/admin/invoices', label: 'Facturación Split', icon: Receipt },
      { href: '/admin/returns', label: 'Reembolsos y Devoluciones', icon: RotateCcw },
    ],
  },
];

interface AdminLayoutProps {
  children?: ReactNode;
}

/**
 * Shell del Administrador — "Centro de Mando".
 * Exige rol Administrator en beforeLoad (AdminShell).
 *
 * Estructura diferenciada: barra lateral persistente con secciones mono-caps
 * agrupadas (GOBERNANZA / INFRAESTRUCTURA / FINANZAS & POSTVENTA), acento
 * índigo de gobernanza. El lienzo fluido se expande a ancho completo (w-full max-w-none)
 * para evitar recortes en tablas de datos densas.
 */
export function AdminLayout({ children }: AdminLayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { session } = useAuth();
  const navigate = useNavigate();

  // Título de documento dinámico
  useEffect(() => {
    document.title = 'Zentric · Administración Central';
  }, []);

  // Defensa en profundidad: verificar sesión al montar y al restaurar de bfcache.
  // Los guardas beforeLoad del router no se ejecutan al restaurar de back-forward cache.
  useEffect(() => {
    const token = session.getAccessToken();
    const userRole = session.getRole();
    if (token === null || userRole === null || userRole !== UserRole.Administrator) {
      void navigate({ to: '/login', search: { aviso: 'sin-sesion' } as never });
    }
  }, [session, navigate]);

  // También escuchar el evento pageshow que dispara al restaurar de bfcache
  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        const token = session.getAccessToken();
        const userRole = session.getRole();
        if (token === null || userRole === null || userRole !== UserRole.Administrator) {
          void navigate({ to: '/login', search: { aviso: 'sin-sesion' } as never });
        }
      }
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, [session, navigate]);

  return (
    <div data-role="admin" className="bg-background text-foreground flex min-h-screen">
      {/* Barra lateral persistente de administración central con navegación agrupada */}
      <LayoutSidebar
        items={adminAnchor}
        groups={adminGroups}
        homeHref="/admin"
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <LayoutHeader
          title="Administración Central"
          onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
        />

        <main className="bg-background w-full max-w-none flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          {children}
        </main>

        <OperationalFooter roleLabel="Gobernanza & Administración Central" />
      </div>
    </div>
  );
}
