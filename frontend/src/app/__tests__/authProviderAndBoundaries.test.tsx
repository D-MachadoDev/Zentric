import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CurrentUser, ZentricApiPort } from '../../core';
import { ApiError, ProblemDetailsError, UserRole } from '../../core';
import { MemorySessionAdapter } from '../../core/session/MemorySessionAdapter';
import { GlobalErrorBoundary } from '../components/GlobalErrorBoundary';
import { RolNoAutorizadoError } from '../guards/routeGuards';

const estadoCompartido = vi.hoisted(() => ({
  session: null as MemorySessionAdapter | null,
  getCurrentUser: vi.fn(),
  login: vi.fn(),
  navegarA: vi.fn(),
}));

vi.mock('../providers/appServices', () => ({
  appServices: {
    get session() {
      return estadoCompartido.session!;
    },
    api: {
      getCurrentUser: (...args: unknown[]) => estadoCompartido.getCurrentUser(...args),
      login: (...args: unknown[]) => estadoCompartido.login(...args),
    } as unknown as ZentricApiPort,
  },
}));

vi.mock('../routes/navegacion', () => ({
  navegarA: estadoCompartido.navegarA,
}));

import { AuthProvider } from '../providers/AuthProvider';
import { useAuth } from '../providers/authContext';
import { RouteErrorComponent } from '../routes/RouteErrorComponent';

let toggleBombShouldThrow = false;

function ToggleBomb() {
  if (toggleBombShouldThrow) {
    throw new Error('Fallo de tabla de inventario');
  }
  return <p>Consola recuperada</p>;
}

function AuthConsumer() {
  const { user, accessToken, role, expiredNotice, login, logout, clearExpiredNotice } =
    useAuth();
  return (
    <div>
      <span data-testid="user-name">{user ? user.fullName : 'anon'}</span>
      <span data-testid="access-token">{accessToken ?? 'none'}</span>
      <span data-testid="user-role">{role ?? 'none'}</span>
      <span data-testid="expired-notice">{expiredNotice ?? 'none'}</span>
      <button
        type="button"
        onClick={() => {
          void login({ email: 'buyer@zentric.co', password: 'Password123!' });
        }}
      >
        Entrar
      </button>
      <button type="button" onClick={logout}>
        Salir
      </button>
      <button type="button" onClick={clearExpiredNotice}>
        LimpiarAviso
      </button>
    </div>
  );
}

function BombComponent({
  shouldThrow,
  message,
}: {
  shouldThrow: boolean;
  message?: string;
}) {
  if (shouldThrow) {
    throw new Error(message);
  }
  return <p>Contenido sano</p>;
}

describe('AuthProvider, GlobalErrorBoundary y RouteErrorComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    estadoCompartido.session = new MemorySessionAdapter();
    estadoCompartido.getCurrentUser.mockReset();
    estadoCompartido.login.mockReset();
    estadoCompartido.navegarA.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('AuthProvider y useAuth', () => {
    it('no consulta getCurrentUser al montar cuando no hay token en sesión', () => {
      render(
        <AuthProvider>
          <AuthConsumer />
        </AuthProvider>,
      );

      expect(estadoCompartido.getCurrentUser).not.toHaveBeenCalled();
      expect(screen.getByTestId('user-name')).toHaveTextContent('anon');
      expect(screen.getByTestId('access-token')).toHaveTextContent('none');
    });

    it('restaura la identidad del usuario cuando existe un token previo en sesión', async () => {
      const restoredUser: CurrentUser = {
        userId: 'u-1',
        email: 'seller@zentric.co',
        fullName: 'Carlos Vendedor',
        role: UserRole.Seller,
      };
      estadoCompartido.session!.setAccessToken('tok-valido');
      estadoCompartido.getCurrentUser.mockResolvedValueOnce(restoredUser);

      render(
        <AuthProvider>
          <AuthConsumer />
        </AuthProvider>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('user-name')).toHaveTextContent('Carlos Vendedor');
      });
      expect(screen.getByTestId('user-role')).toHaveTextContent(UserRole.Seller);
      expect(screen.getByTestId('expired-notice')).toHaveTextContent('none');
    });

    it('limpia la sesión y activa expiredNotice cuando la restauración falla con 401', async () => {
      estadoCompartido.session!.setAccessToken('tok-expirado');
      estadoCompartido.session!.setUser({
        userId: 'u-1',
        email: 'buyer@zentric.co',
        fullName: 'Laura Compradora',
        role: UserRole.Buyer,
      });
      estadoCompartido.getCurrentUser.mockRejectedValueOnce(
        new ProblemDetailsError({
          status: 401,
          title: 'Unauthorized',
          detail: 'Token expired',
        }),
      );

      render(
        <AuthProvider>
          <AuthConsumer />
        </AuthProvider>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('expired-notice')).toHaveTextContent(
          'Tu sesión ha caducado. Vuelve a entrar.',
        );
      });
      expect(estadoCompartido.session!.getAccessToken()).toBeNull();
      expect(screen.getByTestId('user-name')).toHaveTextContent('anon');

      fireEvent.click(screen.getByRole('button', { name: 'LimpiarAviso' }));
      expect(screen.getByTestId('expired-notice')).toHaveTextContent('none');
    });

    it('conserva la sesión local en RAM cuando la restauración falla con 500 o error de red', async () => {
      estadoCompartido.session!.setAccessToken('tok-red');
      estadoCompartido.session!.setUser({
        userId: 'u-2',
        email: 'admin@zentric.co',
        fullName: 'Admin Local',
        role: UserRole.Administrator,
      });
      estadoCompartido.getCurrentUser.mockRejectedValueOnce(
        new ProblemDetailsError({
          status: 500,
          title: 'Error del servidor',
          detail: 'DB caída',
        }),
      );

      render(
        <AuthProvider>
          <AuthConsumer />
        </AuthProvider>,
      );

      await waitFor(() => {
        expect(estadoCompartido.getCurrentUser).toHaveBeenCalledTimes(1);
      });
      expect(estadoCompartido.session!.getAccessToken()).toBe('tok-red');
      expect(screen.getByTestId('user-name')).toHaveTextContent('Admin Local');
      expect(screen.getByTestId('expired-notice')).toHaveTextContent('none');
    });

    it('evita actualizar el estado si el componente se desmonta antes de resolver la restauración', async () => {
      let resolveIdentity!: (user: CurrentUser) => void;
      estadoCompartido.session!.setAccessToken('tok-pendiente');
      estadoCompartido.getCurrentUser.mockImplementationOnce(
        () =>
          new Promise<CurrentUser>((resolve) => {
            resolveIdentity = resolve;
          }),
      );

      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { unmount } = render(
        <AuthProvider>
          <AuthConsumer />
        </AuthProvider>,
      );

      unmount();

      await act(async () => {
        resolveIdentity({
          userId: 'u-late',
          email: 'late@zentric.co',
          fullName: 'Tardío',
          role: UserRole.Buyer,
        });
        await Promise.resolve();
      });

      expect(errorSpy).not.toHaveBeenCalled();
    });

    it('login autentica al usuario y logout limpia la sesión en memoria', async () => {
      estadoCompartido.login.mockResolvedValueOnce({
        token: 'tok-login',
        expiresAt: '2026-12-04T21:00:00Z',
        userId: 'u-buyer',
        email: 'buyer@zentric.co',
        fullName: 'Buyer Activo',
        role: UserRole.Buyer,
      });

      render(
        <AuthProvider>
          <AuthConsumer />
        </AuthProvider>,
      );

      fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

      await waitFor(() => {
        expect(screen.getByTestId('user-name')).toHaveTextContent('Buyer Activo');
      });
      expect(estadoCompartido.session!.getAccessToken()).toBe('tok-login');

      fireEvent.click(screen.getByRole('button', { name: 'Salir' }));
      expect(screen.getByTestId('user-name')).toHaveTextContent('anon');
      expect(estadoCompartido.session!.getAccessToken()).toBeNull();
    });

    it('useAuth lanza un error explícito si se invoca fuera de AuthProvider', () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      expect(() => render(<AuthConsumer />)).toThrow(
        'useAuth() requiere <AuthProvider> en el árbol.',
      );
    });
  });

  describe('GlobalErrorBoundary', () => {
    it('renderiza a sus hijos sin interferencias cuando no ocurre ningún error', () => {
      render(
        <GlobalErrorBoundary>
          <BombComponent shouldThrow={false} />
        </GlobalErrorBoundary>,
      );

      expect(screen.getByText('Contenido sano')).toBeInTheDocument();
    });

    it('captura errores de renderizado en un fallback role=alert y reinicia la consola al hacer clic', () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      toggleBombShouldThrow = true;

      render(
        <GlobalErrorBoundary>
          <ToggleBomb />
        </GlobalErrorBoundary>,
      );

      const alert = screen.getByRole('alert');
      expect(alert).toHaveAttribute('aria-live', 'assertive');
      expect(screen.getByText('Algo interrumpió la consola')).toBeInTheDocument();
      expect(screen.getByText('Fallo de tabla de inventario')).toBeInTheDocument();

      toggleBombShouldThrow = false;
      fireEvent.click(screen.getByRole('button', { name: 'Reiniciar Consola' }));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.getByText('Consola recuperada')).toBeInTheDocument();
    });
  });

  describe('RouteErrorComponent — aislamiento de 403 y ocultamiento de detalles técnicos', () => {
    it('muestra pantalla 403 ante RolNoAutorizadoError preservando la sesión y navegando al home del rol', () => {
      estadoCompartido.session!.setAccessToken('tok-supervisor');
      estadoCompartido.session!.setRole(UserRole.Supervisor);
      const reset = vi.fn();

      render(
        <RouteErrorComponent
          error={new RolNoAutorizadoError(UserRole.Administrator)}
          reset={reset}
          info={{ componentStack: '' }}
        />,
      );

      expect(screen.getByText('403')).toBeInTheDocument();
      expect(
        screen.getByRole('heading', { name: 'Sección reservada' }),
      ).toBeInTheDocument();
      expect(estadoCompartido.session!.getAccessToken()).toBe('tok-supervisor');

      fireEvent.click(screen.getByRole('button', { name: 'Volver' }));
      expect(estadoCompartido.navegarA).toHaveBeenCalledWith('/supervisor');
      expect(reset).not.toHaveBeenCalled();
    });

    it('muestra referencia de soporte con traceId cuando es ApiError/ProblemDetailsError y permite reintentar', () => {
      const reset = vi.fn();
      const errWithTrace = new ApiError(
        502,
        'Gateway timeout interno',
        'trace-zentric-502',
      );

      render(
        <RouteErrorComponent
          error={errWithTrace}
          reset={reset}
          info={{ componentStack: '' }}
        />,
      );

      expect(
        screen.getByText(/reporta la referencia trace-zentric-502/),
      ).toBeInTheDocument();
      expect(screen.queryByText(/Gateway timeout interno/)).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
      expect(reset).toHaveBeenCalledTimes(1);
    });

    it('muestra mensaje genérico sin traceId cuando el error no tiene referencia de soporte', () => {
      const reset = vi.fn();

      render(
        <RouteErrorComponent
          error={
            new ProblemDetailsError({ status: 500, title: 'Error', detail: 'SQL secret' })
          }
          reset={reset}
          info={{ componentStack: '' }}
        />,
      );

      expect(
        screen.getByText(/Inténtalo de nuevo o contacta con soporte\./),
      ).toBeInTheDocument();
      expect(screen.queryByText(/SQL secret/)).not.toBeInTheDocument();
    });
  });
});
