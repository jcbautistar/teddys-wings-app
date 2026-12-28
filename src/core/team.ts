import { ROLE_LABEL, type StaffRole } from './auth';
import { isEmail } from './validation';

/** Roles que el dueño puede dar desde la app. Dar o quitar el rol de dueño solo lo puede hacer el dueño principal (la cuenta de dueño más antigua). */
export type AssignableRole = StaffRole;
export const ASSIGNABLE_ROLES: AssignableRole[] = ['manager', 'kitchen', 'driver', 'owner'];

export const ROLE_HELP: Record<AssignableRole, string> = {
  manager: 'Cocina, agotados, pedidos, lista de compras, puntos y venta en mesa. Todo menos el modo dueño.',
  kitchen: 'Cocina, pedidos, agotados y mandar lo que falta comprar.',
  driver: 'Solo las entregas a domicilio de su sucursal.',
  owner: 'Dueño: acceso total, incluido el modo dueño, el menú y el equipo. Solo el dueño principal puede dar o quitar este rol.',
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
  is_owner: 'Esa cuenta ya es de dueño.',
  main_owner_only: 'Solo el dueño principal puede agregar o quitar dueños.',
  is_main_owner: 'La cuenta del dueño principal no se puede quitar desde la app.',
};

export function parseTeam(data: unknown): { members: TeamMember[]; invites: TeamInvite[] } | null {
  const d = data as { status?: string; members?: unknown; invites?: unknown } | null;
  if (!d || d.status !== 'ok' || !Array.isArray(d.members) || !Array.isArray(d.invites)) return null;
  return { members: d.members as TeamMember[], invites: d.invites as TeamInvite[] };
}
