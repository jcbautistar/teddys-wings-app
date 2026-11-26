import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';

import { MIN_PASSWORD, normalizePhone, parseIdentifier, validateRegistration, type RegistrationInput } from '@/core/validation';

import { usePersistedState } from './storage';

export type User = { id: string; name: string; email?: string; phone?: string };

type SessionContext = {
  user: User | null;
  ready: boolean;
  /** Regresa un mensaje de error en español, o null si todo salió bien. */
  signIn: (identifier: string, password: string) => string | null;
  signUp: (input: RegistrationInput) => string | null;
  signOut: () => void;
};

const Ctx = createContext<SessionContext | null>(null);

/**
 * MODO DE PRUEBA: las cuentas viven solo en este teléfono y no se guarda la
 * contraseña. Cuando conectemos el servidor (Supabase) esto se reemplaza por
 * un inicio de sesión real con correo, Google o celular.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [users, setUsers, usersReady] = usePersistedState<User[]>('tw:users', []);
  const [sessionId, setSessionId, sessionReady] = usePersistedState<string | null>('tw:session', null);

  const user = useMemo(() => users.find((u) => u.id === sessionId) ?? null, [users, sessionId]);

  const signIn = useCallback(
    (identifier: string, password: string) => {
      const id = parseIdentifier(identifier);
      if (!id) return 'Escribe un correo o un celular de 10 dígitos válido.';
      if (password.length < MIN_PASSWORD) return `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres.`;
      const found = users.find((u) => (id.kind === 'email' ? u.email === id.value : u.phone === id.value));
      if (!found) return 'No encontramos esa cuenta. Puedes crear una en "Crear cuenta".';
      setSessionId(found.id);
      return null;
    },
    [users, setSessionId],
  );

  const signUp = useCallback(
    (input: RegistrationInput) => {
      const errors = validateRegistration(input);
      const first = Object.values(errors)[0];
      if (first) return first;
      const email = input.email.trim().toLowerCase() || undefined;
      const phone = input.phone.trim() ? normalizePhone(input.phone) : undefined;
      if (users.some((u) => (email && u.email === email) || (phone && u.phone === phone))) {
        return 'Ya existe una cuenta con ese correo o celular. Prueba iniciando sesión.';
      }
      const created: User = {
        id: `u${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        name: input.name.trim(),
        email,
        phone,
      };
      setUsers((prev) => [...prev, created]);
      setSessionId(created.id);
      return null;
    },
    [users, setUsers, setSessionId],
  );

  const signOut = useCallback(() => setSessionId(null), [setSessionId]);

  const value = useMemo(
    () => ({ user, ready: usersReady && sessionReady, signIn, signUp, signOut }),
    [user, usersReady, sessionReady, signIn, signUp, signOut],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): SessionContext {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession debe usarse dentro de SessionProvider');
  return v;
}
