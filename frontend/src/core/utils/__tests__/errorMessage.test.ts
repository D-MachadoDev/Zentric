import { describe, expect, it } from 'vitest';
import { ApiError } from '../../types';
import { mensajeDeError } from '../errorMessage';

describe('mensajeDeError', () => {
  it('handles network failures and non-ApiError objects without leaking internals', () => {
    expect(mensajeDeError(new Error('Failed to fetch'))).toMatch(/conectar/i);
    expect(mensajeDeError({ message: 'network error' })).toMatch(/conectar/i);
    expect(mensajeDeError(new Error('internal stack'))).toMatch(/no se pudo completar/i);
    expect(mensajeDeError('unknown')).toMatch(/no se pudo completar/i);
  });

  it('handles login context (enAcceso) with credential clues and localized strings', () => {
    expect(mensajeDeError(new Error('Invalid credentials'), { enAcceso: true })).toMatch(
      /correo o la contraseña/i,
    );
    expect(mensajeDeError(new Error('Cuenta suspendida'), { enAcceso: true })).toBe(
      'Cuenta suspendida',
    );
    const api401 = new ApiError(401, 'Bad credentials');
    expect(mensajeDeError(api401, { enAcceso: true })).toMatch(/correo o la contraseña/i);
    expect(mensajeDeError(api401)).toMatch(/sesión ha caducado/i);
  });

  it('handles 403, 5xx with/without traceId, and default ApiError messages', () => {
    const api403 = new ApiError(403, 'No access');
    expect(mensajeDeError(api403)).toMatch(/permiso/i);

    const api500WithTrace = new ApiError(500, 'Boom', 'trace-123');
    expect(mensajeDeError(api500WithTrace)).toContain('trace-123');

    const api500NoTrace = new ApiError(502, 'Down');
    expect(mensajeDeError(api500NoTrace)).not.toContain('ref.');

    const api409 = new ApiError(409, 'Duplicado');
    expect(mensajeDeError(api409)).toBe(api409.userMessage);
  });
});
