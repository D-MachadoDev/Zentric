import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestPasswordReset, resetPassword, validateResetToken } from '../authApi';

describe('authApi — recuperación y restablecimiento de contraseña', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('requestPasswordReset envía POST con cabeceras JSON y retorna la respuesta exitosa', async () => {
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
      expect.objectContaining({
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ email: 'buyer@zentric.co' }),
      }),
    );
    expect(res).toEqual({ message: 'Correo enviado' });
  });

  it('requestPasswordReset propaga detail, title y el fallback genérico si el JSON carece de campos o es inválido', async () => {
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
        json: () => Promise.resolve({ title: 'Solicitud inválida' }),
      }),
    );

    await expect(
      requestPasswordReset('a@b.co', 'https://api.zentric.test'),
    ).rejects.toThrow('Solicitud inválida');

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce({
        ok: false,
        json: () => Promise.resolve({}),
      }),
    );

    await expect(
      requestPasswordReset('a@b.co', 'https://api.zentric.test'),
    ).rejects.toThrow('No se pudo procesar la solicitud en este momento.');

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

  it('validateResetToken codifica el token en la URL y retorna { valid: false } cuando HTTP falla', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ valid: true }),
      })
      .mockResolvedValueOnce({ ok: false });
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      validateResetToken('tok+123/abc=', 'https://api.zentric.test/'),
    ).resolves.toEqual({
      valid: true,
    });
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'https://api.zentric.test/api/auth/validate-reset-token?token=tok%2B123%2Fabc%3D',
      expect.objectContaining({ method: 'GET' }),
    );

    await expect(
      validateResetToken('tok-bad', 'https://api.zentric.test/'),
    ).resolves.toEqual({
      valid: false,
    });
  });

  it('resetPassword exige token no vacío, envía { token, newPassword } y maneja errores detail/title/JSON', async () => {
    await expect(resetPassword({ password: 'Secret123!' })).rejects.toThrow(
      'El token de restablecimiento es requerido.',
    );
    await expect(resetPassword({ token: '', password: 'Secret123!' })).rejects.toThrow(
      'El token de restablecimiento es requerido.',
    );

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ message: 'Clave actualizada' }),
      })
      .mockResolvedValueOnce({
        ok: false,
        json: () => Promise.resolve({ detail: 'El token ya fue consumido' }),
      })
      .mockResolvedValueOnce({
        ok: false,
        json: () => Promise.resolve({ title: 'Token expirado' }),
      })
      .mockResolvedValueOnce({
        ok: false,
        json: () => Promise.resolve({}),
      })
      .mockResolvedValueOnce({
        ok: false,
        json: () =>
          Promise.reject(new SyntaxError('Unexpected token < is not valid JSON')),
      });
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      resetPassword(
        { token: 'tok-ok', password: 'Secret123!' },
        'https://api.zentric.test',
      ),
    ).resolves.toEqual({ message: 'Clave actualizada' });

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'https://api.zentric.test/api/auth/reset-password',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ token: 'tok-ok', newPassword: 'Secret123!' }),
      }),
    );

    await expect(
      resetPassword(
        { token: 'tok-used', password: 'Secret123!' },
        'https://api.zentric.test',
      ),
    ).rejects.toThrow('El token ya fue consumido');

    await expect(
      resetPassword(
        { token: 'tok-old', password: 'Secret123!' },
        'https://api.zentric.test',
      ),
    ).rejects.toThrow('Token expirado');

    await expect(
      resetPassword(
        { token: 'tok-empty', password: 'Secret123!' },
        'https://api.zentric.test',
      ),
    ).rejects.toThrow('El enlace de recuperación es inválido o ha expirado.');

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
