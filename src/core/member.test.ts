import { describe, expect, it } from 'vitest';

import { formatMemberCode, memberUrl, parseMemberCode, validateVisit } from './member';

describe('tarjeta digital', () => {
  it('lee el código del enlace del QR', () => {
    expect(parseMemberCode(memberUrl('TW7K4M2Q'))).toBe('TW7K4M2Q');
  });
  it('acepta el código escrito con espacios y minúsculas', () => {
    expect(parseMemberCode(' tw7k 4m2q ')).toBe('TW7K4M2Q');
    expect(parseMemberCode('TW7K-4M2Q')).toBe('TW7K4M2Q');
  });
  it('rechaza lo que no es un código (letras confusas 0/O/1/I/L)', () => {
    expect(parseMemberCode('')).toBeNull();
    expect(parseMemberCode('hola')).toBeNull();
    expect(parseMemberCode('TW0O1ILL')).toBeNull();
  });
  it('lo muestra en dos partes', () => {
    expect(formatMemberCode('TW7K4M2Q')).toBe('TW7K 4M2Q');
  });
  it('valida el monto y el ticket', () => {
    expect(validateVisit({ amount: '350', ticket: '1-1024' })).toBeNull();
    expect(validateVisit({ amount: '350', ticket: '# 1 – 1024' })).toBeNull();
    expect(validateVisit({ amount: '350', ticket: '1024' })).not.toBeNull(); // incompleto: serviría para repetir un recibo
    expect(validateVisit({ amount: '', ticket: '1-1' })).not.toBeNull();
    expect(validateVisit({ amount: '0', ticket: '1-1' })).not.toBeNull();
    expect(validateVisit({ amount: '350', ticket: ' ' })).not.toBeNull();
    expect(validateVisit({ amount: '99999', ticket: '1-1' })).not.toBeNull();
  });
});
