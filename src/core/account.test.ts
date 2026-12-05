import { describe, expect, it } from 'vitest';

import { DELETE_WORD, isDeleteConfirmed } from './account';

describe('confirmar la eliminación de la cuenta', () => {
  it('acepta la palabra sin importar mayúsculas ni espacios', () => {
    expect(isDeleteConfirmed(DELETE_WORD)).toBe(true);
    expect(isDeleteConfirmed('eliminar')).toBe(true);
    expect(isDeleteConfirmed('  Eliminar  ')).toBe(true);
    expect(isDeleteConfirmed('ELI MINAR')).toBe(true);
  });

  it('no acepta otra cosa', () => {
    expect(isDeleteConfirmed('')).toBe(false);
    expect(isDeleteConfirmed('eliminar cuenta')).toBe(false);
    expect(isDeleteConfirmed('borrar')).toBe(false);
    expect(isDeleteConfirmed('si')).toBe(false);
  });
});
