import { describe, expect, it } from 'vitest';

import { ASSIGNABLE_ROLES, parseTeam, validateTeamEmail } from './team';

describe('equipo por correo', () => {
  it('no deja asignar el rol de dueño', () => {
    expect(ASSIGNABLE_ROLES).not.toContain('owner');
    expect(ASSIGNABLE_ROLES).toEqual(['manager', 'kitchen', 'driver']);
  });
  it('valida el correo', () => {
    expect(validateTeamEmail('')).toMatch(/Escribe/);
    expect(validateTeamEmail('algo')).toMatch(/correo/);
    expect(validateTeamEmail(' Ana@Correo.com ')).toBeNull();
  });
  it('lee la respuesta del servidor', () => {
    expect(parseTeam({ status: 'denied' })).toBeNull();
    expect(parseTeam(null)).toBeNull();
    expect(parseTeam({ status: 'ok', members: [], invites: [] })).toEqual({ members: [], invites: [] });
  });
});
