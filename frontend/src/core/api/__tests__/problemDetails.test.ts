import { describe, expect, it } from 'vitest';
import { toApiError } from '../problemDetails';
import { ProblemDetailsError } from '../../types';

describe('toApiError — traducción de ProblemDetails y ValidationProblemDetails', () => {
  it('prefiere `detail` del ProblemDetails del controlador', () => {
    const error = toApiError(
      404,
      JSON.stringify({ status: 404, detail: 'Order with ID x not found.' }),
    );

    expect(error).toBeInstanceOf(ProblemDetailsError);
    expect(error.status).toBe(404);
    expect(error.detail).toBe('Order with ID x not found.');
  });

  it('usa `title` cuando el middleware no envía `detail` y conserva `errors` y `traceId`', () => {
    const error = toApiError(
      400,
      JSON.stringify({
        type: 'https://tools.ietf.org/html/rfc9110#section-15.5.1',
        title: 'One or more validation errors occurred.',
        status: 400,
        errors: { role: ['The JSON value could not be converted…'] },
        traceId: '00-979ade00',
        instance: '/api/Users',
        code: 'INVALID_ENUM',
      }),
    );

    expect(error.detail).toBe('One or more validation errors occurred.');
    expect(error.title).toBe('One or more validation errors occurred.');
    expect(error.traceId).toBe('00-979ade00');
    expect(error.type).toBe('https://tools.ietf.org/html/rfc9110#section-15.5.1');
    expect(error.instance).toBe('/api/Users');
    expect(error.code).toBe('INVALID_ENUM');
    expect(error.errors).toEqual({ role: ['The JSON value could not be converted…'] });
  });

  it('aplana `errors` conservando el campo cuando no hay ni detail ni title', () => {
    const error = toApiError(
      400,
      JSON.stringify({
        status: 400,
        errors: { role: ['Rol no válido'], email: ['Requerido'] },
      }),
    );

    expect(error.detail).toBe('role: Rol no válido email: Requerido');
    expect(error.title).toBe('Error de solicitud');
  });

  it('conserva el traceId para soporte y prioriza detail sobre title y errors cuando todos están presentes', () => {
    const error = toApiError(
      500,
      JSON.stringify({
        status: 500,
        title: 'Internal Server Error',
        detail: 'Fallo específico de dominio.',
        errors: { general: ['Otro error'] },
        traceId: '00-abc',
      }),
    );

    expect(error.detail).toBe('Fallo específico de dominio.');
    expect(error.title).toBe('Internal Server Error');
    expect(error.traceId).toBe('00-abc');
  });

  it('degrada a un mensaje genérico con el estado si el cuerpo es HTML o no es JSON', () => {
    const error = toApiError(502, '<html>Bad Gateway</html>');

    expect(error.title).toBe('Error del servidor');
    expect(error.detail).toBe('El servidor devolvió un error (502).');
    expect(error.traceId).toBeUndefined();
    expect(error.errors).toBeUndefined();
  });

  it('tolera un cuerpo vacío y códigos 4xx no-JSON o arreglos JSON', () => {
    const error500 = toApiError(500, '');
    expect(error500.detail).toBe('El servidor devolvió un error (500).');
    expect(error500.title).toBe('Error del servidor');

    const error400 = toApiError(400, 'Bad Request Text');
    expect(error400.title).toBe('Error de solicitud');

    const errorArray = toApiError(422, JSON.stringify(['no-es-record']));
    expect(errorArray.title).toBe('Error de solicitud');
    expect(errorArray.detail).toBe('El servidor devolvió un error (422).');
  });

  it('soporta errores de validación como string directo, cadenas vacías en detail/title y objetos errors vacíos en 503', () => {
    const withStringError = toApiError(
      400,
      JSON.stringify({
        detail: '',
        title: '',
        errors: {
          email: 'Formato inválido',
          tags: [123, 'Etiqueta vacía'],
          ignored: 42,
        },
      }),
    );
    expect(withStringError.detail).toBe('email: Formato inválido tags: Etiqueta vacía');
    expect(withStringError.title).toBe('Error de solicitud');

    const withEmptyErrors = toApiError(503, JSON.stringify({ errors: {} }));
    expect(withEmptyErrors.title).toBe('Error del servidor');
    expect(withEmptyErrors.detail).toBe('El servidor devolvió un error (503).');
  });
});
