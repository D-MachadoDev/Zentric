import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestPasswordReset, resetPassword, validateResetToken } from '../authApi';

describe('authApi', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('requestPasswordReset envía POST y retorna la respuesta exitosa', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ message: 'Correo enviado' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await requestPasswordReset(
      'buyer@zentric.co',
      'https://api.zentric.test///',
    );

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.zentric.test/api/auth/forgot-password',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(res).toEqual({ message: 'Correo enviado' });
  });

  it('requestPasswordReset propaga detail de ProblemDetails y fallback si el body no es JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce({
        ok: false,
        json: () => Promise.resolve({ detail: 'Demasiados intentos' }),
      }),
    );

    await expect(
      requestPasswordReset('a@b.co', 'https://api.zentric.test'),
    ).rejects.toThrow('Demasiados intentos');

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce({
        ok: false,
        json: () => Promise.reject('non-error body'),
      }),
    );

    await expect(
      requestPasswordReset('a@b.co', 'https://api.zentric.test'),
    ).rejects.toThrow('No se pudo procesar la solicitud en este momento.');
  });

  it('validateResetToken retorna respuesta del API o { valid: false } cuando falla HTTP', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve({ valid: true }),
        })
        .mockResolvedValueOnce({ ok: false }),
    );

    await expect(
      validateResetToken('tok-123', 'https://api.zentric.test/'),
    ).resolves.toEqual({
      valid: true,
    });
    await expect(
      validateResetToken('tok-bad', 'https://api.zentric.test/'),
    ).resolves.toEqual({
      valid: false,
    });
  });

  it('resetPassword exige token, envía payload válido y maneja errores JSON o inválidos', async () => {
    await expect(resetPassword({ password: 'Secret123!' })).rejects.toThrow(
      'El token de restablecimiento es requerido.',
    );

    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve({ message: 'Clave actualizada' }),
        })
        .mockResolvedValueOnce({
          ok: false,
          json: () => Promise.resolve({ title: 'Token expirado' }),
        })
        .mockResolvedValueOnce({
          ok: false,
          json: () =>
            Promise.reject(new SyntaxError('Unexpected token < is not valid JSON')),
        }),
    );

    await expect(
      resetPassword(
        { token: 'tok-ok', password: 'Secret123!' },
        'https://api.zentric.test',
      ),
    ).resolves.toEqual({ message: 'Clave actualizada' });

    await expect(
      resetPassword(
        { token: 'tok-old', password: 'Secret123!' },
        'https://api.zentric.test',
      ),
    ).rejects.toThrow('Token expirado');

    await expect(
      resetPassword(
        { token: 'tok-err', password: 'Secret123!' },
        'https://api.zentric.test',
      ),
    ).rejects.toThrow(
      'El enlace de recuperación es inválido o ha expirado. Solicita uno nuevo.',
    );
  });
});
