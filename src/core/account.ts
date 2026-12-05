/**
 * Eliminar la cuenta (la App Store lo exige a toda app que permite crear una): el cliente tiene que escribir la palabra
 * ELIMINAR para confirmar. Se acepta sin importar mayúsculas, acentos ni espacios de más.
 */
export const DELETE_WORD = 'ELIMINAR';

const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, '')
    .toUpperCase();

export function isDeleteConfirmed(text: string): boolean {
  return plain(text) === DELETE_WORD;
}
