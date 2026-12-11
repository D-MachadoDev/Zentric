import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UserRole } from '../../core';
import type { RouterContext } from '../routes/routerContext';
import {
  exigirRol,
  exigirSesion,
  exigirUnoDeRoles,
  getRoleHomePath,
  RolNoAutorizadoError,
} from './routeGuards';

// Mock redirect de TanStack Router
const mockRedirect = vi.fn();
vi.mock('@tanstack/react-router', () => ({
  redirect: (...args: unknown[]) => {
    mockRedirect(...args);
    return { __redirect: true };
  },
}));

function makeContext(
  token: string | null = 'tok-123',
  role: UserRole | null = UserRole.Administrator,
) {
  const clear = vi.fn();
  const context = {
    session: {
      getAccessToken: () => token,
      getRole: () => role,
      getUser: () => null,
      getUserId: () => null,
      setAccessToken: vi.fn(),
      setUser: vi.fn(),
      setRole: vi.fn(),
      setUserId: vi.fn(),
      clear,
      subscribe: vi.fn(),
      bindIdentityLoader: vi.fn(),
    } as unknown as RouterContext['session'],
  } as unknown as RouterContext;
  return { context, clear };
}

describe('Guardas de ruta (routeGuards)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRedirect.mockClear();
  });

  describe('getRoleHomePath', () => {
    it('resuelve la ruta inicial canónica para los cinco roles del sistema y /login para nulo', () => {
      expect(getRoleHomePath(UserRole.Administrator)).toBe('/admin');
      expect(getRoleHomePath(UserRole.Seller)).toBe('/seller');
      expect(getRoleHomePath(UserRole.Buyer)).toBe('/buyer');
      expect(getRoleHomePath(UserRole.LogisticsOperator)).toBe('/logistics');
      expect(getRoleHomePath(UserRole.Supervisor)).toBe('/supervisor');
      expect(getRoleHomePath(null)).toBe('/login');
    });
  });

  describe('exigirSesion', () => {
    it('lanza redirect cuando no hay token', () => {
      const { context } = makeContext(null, UserRole.Administrator);
      expect(() => exigirSesion(context)).toThrow();
      expect(mockRedirect).toHaveBeenCalledWith({
        to: '/login',
        search: { aviso: 'sin-sesion' },
      });
    });

    it('lanza redirect cuando no hay rol', () => {
      const { context } = makeContext('tok-123', null);
      expect(() => exigirSesion(context)).toThrow();
      expect(mockRedirect).toHaveBeenCalledWith({
        to: '/login',
        search: { aviso: 'sin-sesion' },
      });
    });

    it('no lanza nada cuando hay sesión válida', () => {
      const { context } = makeContext('tok-123', UserRole.Administrator);
      expect(() => exigirSesion(context)).not.toThrow();
      expect(mockRedirect).not.toHaveBeenCalled();
    });

    it('redirige a targetPath personalizado', () => {
      const { context } = makeContext(null, null);
      expect(() => exigirSesion(context, '/entrar')).toThrow();
      expect(mockRedirect).toHaveBeenCalledWith({
        to: '/entrar',
        search: { aviso: 'sin-sesion' },
      });
    });
  });

  describe('exigirRol', () => {
    it('lanza redirect cuando no hay sesión', () => {
      const { context } = makeContext(null, null);
      expect(() => exigirRol(context, UserRole.Administrator)).toThrow();
      expect(mockRedirect).toHaveBeenCalled();
    });

    it('lanza RolNoAutorizadoError cuando el rol no coincide sin limpiar la sesión', () => {
      const { context, clear } = makeContext('tok-123', UserRole.Seller);
      expect(() => exigirRol(context, UserRole.Administrator)).toThrow(
        RolNoAutorizadoError,
      );
      expect(mockRedirect).not.toHaveBeenCalled();
      expect(clear).not.toHaveBeenCalled();
    });

    it('no lanza nada cuando el rol coincide', () => {
      const { context } = makeContext('tok-123', UserRole.Administrator);
      expect(() => exigirRol(context, UserRole.Administrator)).not.toThrow();
      expect(mockRedirect).not.toHaveBeenCalled();
    });
  });

  describe('exigirUnoDeRoles', () => {
    it('lanza redirect cuando no hay sesión', () => {
      const { context } = makeContext(null, null);
      expect(() =>
        exigirUnoDeRoles(context, [UserRole.Administrator, UserRole.Seller]),
      ).toThrow();
      expect(mockRedirect).toHaveBeenCalled();
    });

    it('lanza RolNoAutorizadoError con el rol prioritario cuando el rol no está admitido', () => {
      const { context, clear } = makeContext('tok-123', UserRole.Buyer);
      let caught: unknown;
      try {
        exigirUnoDeRoles(context, [UserRole.Administrator, UserRole.Seller]);
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(RolNoAutorizadoError);
      expect((caught as RolNoAutorizadoError).rolRequerido).toBe(UserRole.Administrator);
      expect((caught as RolNoAutorizadoError).name).toBe('RolNoAutorizadoError');
      expect(clear).not.toHaveBeenCalled();
    });

    it('usa Administrator como fallback cuando la lista de roles admitidos está vacía', () => {
      const { context } = makeContext('tok-123', UserRole.Buyer);
      let caught: unknown;
      try {
        exigirUnoDeRoles(context, []);
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(RolNoAutorizadoError);
      expect((caught as RolNoAutorizadoError).rolRequerido).toBe(UserRole.Administrator);
    });

    it('no lanza nada cuando el rol está admitido', () => {
      const { context } = makeContext('tok-123', UserRole.Seller);
      expect(() =>
        exigirUnoDeRoles(context, [UserRole.Administrator, UserRole.Seller]),
      ).not.toThrow();
    });
  });
});
