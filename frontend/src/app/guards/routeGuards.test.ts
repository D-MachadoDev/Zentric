import { describe, it, expect, vi, beforeEach } from 'vitest';
import { UserRole } from '../../core';
import type { RouterContext } from '../routes/routerContext';
import {
  exigirSesion,
  exigirRol,
  exigirUnoDeRoles,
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
): RouterContext {
  return {
    session: {
      getAccessToken: () => token,
      getRole: () => role,
      getUser: () => null,
      getUserId: () => null,
      setAccessToken: vi.fn(),
      setUser: vi.fn(),
      setRole: vi.fn(),
      setUserId: vi.fn(),
      clear: vi.fn(),
      subscribe: vi.fn(),
      bindIdentityLoader: vi.fn(),
    } as unknown as RouterContext['session'],
  } as unknown as RouterContext;
}

describe('routeGuards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRedirect.mockClear();
  });

  describe('exigirSesion', () => {
    it('lanza redirect cuando no hay token', () => {
      const ctx = makeContext(null, UserRole.Administrator);
      expect(() => exigirSesion(ctx)).toThrow();
      expect(mockRedirect).toHaveBeenCalledWith({
        to: '/login',
        search: { aviso: 'sin-sesion' },
      });
    });

    it('lanza redirect cuando no hay rol', () => {
      const ctx = makeContext('tok-123', null);
      expect(() => exigirSesion(ctx)).toThrow();
      expect(mockRedirect).toHaveBeenCalledWith({
        to: '/login',
        search: { aviso: 'sin-sesion' },
      });
    });

    it('no lanza nada cuando hay sesion valida', () => {
      const ctx = makeContext('tok-123', UserRole.Administrator);
      expect(() => exigirSesion(ctx)).not.toThrow();
      expect(mockRedirect).not.toHaveBeenCalled();
    });

    it('redirige a targetPath personalizado', () => {
      const ctx = makeContext(null, null);
      expect(() => exigirSesion(ctx, '/entrar')).toThrow();
      expect(mockRedirect).toHaveBeenCalledWith({
        to: '/entrar',
        search: { aviso: 'sin-sesion' },
      });
    });
  });

  describe('exigirRol', () => {
    it('lanza redirect cuando no hay sesion', () => {
      const ctx = makeContext(null, null);
      expect(() => exigirRol(ctx, UserRole.Administrator)).toThrow();
      expect(mockRedirect).toHaveBeenCalled();
    });

    it('lanza RolNoAutorizadoError cuando el rol no coincide', () => {
      const ctx = makeContext('tok-123', UserRole.Seller);
      expect(() => exigirRol(ctx, UserRole.Administrator)).toThrow(RolNoAutorizadoError);
      expect(mockRedirect).not.toHaveBeenCalled();
    });

    it('no lanza nada cuando el rol coincide', () => {
      const ctx = makeContext('tok-123', UserRole.Administrator);
      expect(() => exigirRol(ctx, UserRole.Administrator)).not.toThrow();
      expect(mockRedirect).not.toHaveBeenCalled();
    });
  });

  describe('exigirUnoDeRoles', () => {
    it('lanza redirect cuando no hay sesion', () => {
      const ctx = makeContext(null, null);
      expect(() =>
        exigirUnoDeRoles(ctx, [UserRole.Administrator, UserRole.Seller]),
      ).toThrow();
      expect(mockRedirect).toHaveBeenCalled();
    });

    it('lanza RolNoAutorizadoError cuando el rol no esta admitido', () => {
      const ctx = makeContext('tok-123', UserRole.Buyer);
      expect(() =>
        exigirUnoDeRoles(ctx, [UserRole.Administrator, UserRole.Seller]),
      ).toThrow(RolNoAutorizadoError);
    });

    it('no lanza nada cuando el rol esta admitido', () => {
      const ctx = makeContext('tok-123', UserRole.Seller);
      expect(() =>
        exigirUnoDeRoles(ctx, [UserRole.Administrator, UserRole.Seller]),
      ).not.toThrow();
    });
  });
});
