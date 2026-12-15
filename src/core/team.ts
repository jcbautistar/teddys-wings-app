import { ROLE_LABEL, type StaffRole } from './auth';
import { isEmail } from './validation';

/** Roles que el dueño puede dar desde la app. El dueño NO se agrega aquí (solo se cambia desde la base de datos). */
export type AssignableRole = Exclude<StaffRole, 'owner'>;
export const ASSIGNABLE_ROLES: AssignableRole[] = ['manager', 'kitchen', 'driver'];

export const ROLE_HELP: Record<AssignableRole, string> = {
  manager: 'Cocina, agotados, pedidos, puntos y venta en mesa. Todo menos el modo dueño.',
  kitchen: 'Cocina y agotados.',
  driver: 'Pedidos (entregas).',
};

export type TeamMember = { userId: string; email: string; name: string | null; role: StaffRole; branchId: string | null; active: boolean };
export type TeamInvite = { email: string; role: AssignableRole; branchId: string };

export const roleLabel = (r: StaffRole) => ROLE_LABEL[r];

/** Revisa el correo antes de mandarlo. Devuelve el mensaje de error o null si está bien. */
export function validateTeamEmail(raw: string): string | null {
  const e = raw.trim().toLowerCase();
  if (!e) return 'Escribe el correo de la persona.';
  if (!isEmail(e)) return 'Ese correo no parece correcto.';
  return null;
}

export const ADD_STAFF_TEXT: Record<string, string> = {
  ok: 'Listo: ya es parte del equipo. Al abrir la app verá Modo equipo.',
  invited: 'Listo. Todavía no tiene cuenta confirmada: en cuanto cree su cuenta y confirme su correo, entrará al equipo solo.',
  denied: 'Solo la cuenta de dueño puede hacer esto.',
  bad_email: 'Ese correo no parece correcto.',
  bad_role: 'Ese rol no existe.',
  bad_branch: 'Esa sucursal no existe.',
  is_owner: 'Esa cuenta es la del dueño; no se puede cambiar desde aquí.',
};

export function parseTeam(data: unknown): { members: TeamMember[]; invites: TeamInvite[] } | null {
  const d = data as { status?: string; members?: unknown; invites?: unknown } | null;
  if (!d || d.status !== 'ok' || !Array.isArray(d.members) || !Array.isArray(d.invites)) return null;
  return { members: d.members as TeamMember[], invites: d.invites as TeamInvite[] };
}
