import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as authApi from '../../../core/api/authApi';
import { ResetPasswordPage } from '../ResetPasswordPage';

const CLAVE_NUEVA_DE_PRUEBA = 'ClaveSegura123';
const mockNavigate = vi.fn().mockResolvedValue(undefined);
let mockSearch: { token?: string; email?: string } = {};

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => mockNavigate,
  useSearch: () => mockSearch,
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
}));

describe('ResetPasswordPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSearch = { token: 'reset-tok-1', email: 'buyer@zentric.co' };
  });

  it('valida longitud mínima y coincidencia de contraseñas antes de enviar', async () => {
    const onSubmitReset = vi.fn();
    render(<ResetPasswordPage onSubmitReset={onSubmitReset} />);

    expect(screen.getByText(/buyer@zentric\.co/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Nueva contraseña$/i), {
      target: { value: '123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Guardar nueva contraseña/i }));

    expect(
      await screen.findByText(/La contraseña debe tener al menos 6 caracteres/i),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Nueva contraseña$/i), {
      target: { value: CLAVE_NUEVA_DE_PRUEBA },
    });
    fireEvent.change(screen.getByLabelText(/Confirmar nueva contraseña/i), {
      target: { value: 'OtraClave123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Guardar nueva contraseña/i }));

    expect(await screen.findByText(/Las contraseñas no coinciden/i)).toBeInTheDocument();
    expect(onSubmitReset).not.toHaveBeenCalled();
  });

  it('invoca resetPassword por defecto y navega a /login con aviso al completar', async () => {
    const resetSpy = vi
      .spyOn(authApi, 'resetPassword')
      .mockResolvedValue({ message: 'Contraseña actualizada' });

    render(<ResetPasswordPage />);

    fireEvent.change(screen.getByLabelText(/^Nueva contraseña$/i), {
      target: { value: CLAVE_NUEVA_DE_PRUEBA },
    });
    fireEvent.change(screen.getByLabelText(/Confirmar nueva contraseña/i), {
      target: { value: CLAVE_NUEVA_DE_PRUEBA },
    });
    fireEvent.click(screen.getByRole('button', { name: /Guardar nueva contraseña/i }));

    await waitFor(() => {
      expect(resetSpy).toHaveBeenCalledWith({
        token: 'reset-tok-1',
        password: CLAVE_NUEVA_DE_PRUEBA,
      });
      expect(mockNavigate).toHaveBeenCalledWith({
        to: '/login',
        search: { aviso: 'clave-actualizada' },
      });
    });
  });

  it('muestra alerta de error si falla onSubmitReset y permite alternar visibilidad', async () => {
    const onSubmitReset = vi.fn().mockRejectedValue(new Error('Token inválido'));
    render(<ResetPasswordPage onSubmitReset={onSubmitReset} />);

    const [togglePwd, toggleConfirm] = screen.getAllByRole('button', {
      name: /Mostrar contraseña/i,
    });
    fireEvent.click(togglePwd!);
    fireEvent.click(toggleConfirm!);
    expect(screen.getByLabelText(/^Nueva contraseña$/i)).toHaveAttribute('type', 'text');

    fireEvent.change(screen.getByLabelText(/^Nueva contraseña$/i), {
      target: { value: CLAVE_NUEVA_DE_PRUEBA },
    });
    fireEvent.change(screen.getByLabelText(/Confirmar nueva contraseña/i), {
      target: { value: CLAVE_NUEVA_DE_PRUEBA },
    });
    fireEvent.click(screen.getByRole('button', { name: /Guardar nueva contraseña/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Token inválido');
  });
});
