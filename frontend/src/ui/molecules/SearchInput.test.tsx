import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SearchInput } from './SearchInput';

function ControlledSearch({
  initialValue = '',
  onSearch = vi.fn(),
  recentSearches = ['Monitor 4K'],
}: {
  initialValue?: string;
  onSearch?: (v: string) => void;
  recentSearches?: string[];
}) {
  const [value, setValue] = useState(initialValue);
  return (
    <SearchInput
      value={value}
      onChange={setValue}
      onSearch={onSearch}
      recentSearches={recentSearches}
      suggestions={[
        { id: 's-1', label: 'Teclado Mecánico', type: 'suggestion', count: 4 },
        { id: 's-2', label: 'Mouse Pro', type: 'suggestion', count: 2 },
      ]}
    />
  );
}

describe('SearchInput', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('abre sugerencias al enfocar, selecciona una opción y dispara onSearch', () => {
    const onSearch = vi.fn();
    render(<ControlledSearch onSearch={onSearch} />);

    const input = screen.getByRole('combobox', { name: /Buscar productos/i });
    fireEvent.focus(input);

    expect(screen.getByRole('listbox')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('option', { name: /Teclado Mecánico/i }));

    expect(onSearch).toHaveBeenCalledWith('Teclado Mecánico');
    expect(input).toHaveValue('Teclado Mecánico');
  });

  it('navega con teclado (ArrowDown, Enter, Escape) y limpia con el botón Limpiar búsqueda', () => {
    const onSearch = vi.fn();
    render(
      <ControlledSearch initialValue="teclado" onSearch={onSearch} recentSearches={[]} />,
    );

    const input = screen.getByRole('combobox', { name: /Buscar productos/i });
    fireEvent.focus(input);

    // ArrowDown salta el separador hasta la primera sugerencia o la segunda opción y Enter selecciona
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onSearch).toHaveBeenCalled();

    const clearBtn = screen.getByRole('button', { name: /Limpiar búsqueda/i });
    fireEvent.click(clearBtn);
    expect(input).toHaveValue('');

    fireEvent.change(input, { target: { value: 'laptop' } });
    fireEvent.click(screen.getByRole('button', { name: /^Buscar$/i }));
    expect(onSearch).toHaveBeenCalledWith('laptop');

    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('permite limpiar el historial reciente desde el dropdown', () => {
    localStorage.setItem('zentric_buyer_search_history', JSON.stringify(['Audífonos']));
    render(<ControlledSearch recentSearches={[]} />);

    const input = screen.getByRole('combobox', { name: /Buscar productos/i });
    fireEvent.focus(input);

    const clearHistoryBtn = screen.getByRole('button', { name: /Limpiar historial/i });
    fireEvent.click(clearHistoryBtn);

    expect(localStorage.getItem('zentric_buyer_search_history')).toBeNull();
  });
});
