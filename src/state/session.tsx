import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import {
  OTP_LENGTH,
  authErrorMessage,
  cleanEmail,
  cleanOtp,
  isStaffRole,
  isUnconfirmedError,
  needsProfile as userNeedsProfile,
  validateEmailInput,
  validatePassword,
  validateProfile,
  validateRegistration,
  type RegistrationInput,
  type StaffRole,
} from '@/core/auth';
import { TEST_MODE } from '@/core/config';
import { normalizePhone } from '@/core/validation';

import { loadJSON, saveJSON, usePersistedState } from './storage';
import { supabase } from './supabase';

export type User = { id: string; name: string; email?: string; phone?: string };
export type StaffInfo = { role: StaffRole; branchId: string | null };

type SessionContext = {
  user: User | null;
  /** Rol de equipo (encargado, cocina, repartidor, dueño), si la cuenta lo tiene en el servidor. */
  staff: StaffInfo | null;
  /** "Probar sin cuenta": datos solo en este teléfono, sin servidor. false = cuenta real (pedidos, puntos y agotados en el servidor). */
  isDemo: boolean;
  ready: boolean;
  /** Entró, pero todavía falta su nombre o celular. */
  needsProfile: boolean;
  /**
   * Crea la cuenta (nombre, celular, correo, contraseña). Con "Confirmar correo" activo en Supabase,
   * manda un código de 6 dígitos al correo y `needsCode` es true. Los errores vienen ya en español.
   */
  signUp: (input: RegistrationInput) => Promise<{ error: string | null; needsCode: boolean }>;
  /** Confirma que el correo es suyo con el código del correo. Si sale bien, entra a la app. */
  confirmEmail: (email: string, code: string) => Promise<string | null>;
  /** Manda otro código de confirmación al correo. */
  resendConfirmation: (email: string) => Promise<string | null>;
  /** Entra con correo y contraseña. `unconfirmed` = la cuenta existe pero falta confirmar el correo. */
  signIn: (email: string, password: string) => Promise<{ error: string | null; unconfirmed: boolean }>;
  /** "Olvidé mi contraseña": manda un código de 6 dígitos al correo. */
  requestPasswordReset: (email: string) => Promise<string | null>;
  /** Cambia la contraseña con el código del correo; si sale bien, entra a la app. */
  resetPassword: (email: string, code: string, newPassword: string) => Promise<string | null>;
  saveProfile: (name: string, phone: string) => Promise<string | null>;
  /** Solo en modo de prueba: entrar sin cuenta (los datos quedan en este teléfono). */
  startDemo: () => void;
  signOut: () => Promise<void>;
};

const Ctx = createContext<SessionContext | null>(null);

type AuthUser = { id: string; email?: string };
type Profile = { name: string; phone: string };

const toAuthUser = (u: { id: string; email?: string | null } | null | undefined): AuthUser | null =>
  u ? { id: u.id, email: u.email ?? undefined } : null;

const NETWORK_ERROR = 'No hay conexión con el servidor. Revisa tu internet e inténtalo otra vez.';

/**
 * Sesión real con Supabase: crear cuenta con correo y contraseña, confirmar que el correo es suyo con un
 * código de 6 dígitos, y entrar con correo y contraseña. Nombre y celular se guardan en su perfil del servidor.
 * En modo de prueba además existe "entrar sin cuenta" (demo local), útil para enseñar la app.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [staff, setStaff] = useState<StaffInfo | null>(null);
  // Cambiando la contraseña: el código ya abrió una sesión, pero no se entra a la app hasta terminar.
  const [recovering, setRecovering] = useState(false);
  const [demo, setDemo, demoReady] = usePersistedState<User | null>('tw:demo', null);

  // 1) Sesión guardada + cambios (entrar, salir, renovar).
  useEffect(() => {
    let alive = true;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!alive) return;
        setAuthUser(toAuthUser(data.session?.user));
      })
      .catch(() => undefined)
      .finally(() => alive && setAuthReady(true));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setAuthUser(toAuthUser(session?.user));
      setAuthReady(true);
    });
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, []);

  // 2) Perfil y rol de equipo de quien tiene sesión (se piden fuera del listener, como recomienda Supabase).
  const authId = authUser?.id;
  useEffect(() => {
    setProfileLoaded(false);
    if (!authId) {
      setProfile(null);
      setStaff(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const cacheKey = `tw:profile:${authId}`;
      const [p, s] = await Promise.all([
        supabase.from('profiles').select('name, phone').eq('id', authId).maybeSingle(),
        supabase.from('staff').select('role, branch_id, active').eq('user_id', authId).maybeSingle(),
      ]);
      if (cancelled) return;
      if (p.error) {
        // Sin internet: usa lo último que se guardó en el teléfono.
        setProfile(await loadJSON<Profile | null>(cacheKey, null));
      } else {
        const next = { name: p.data?.name ?? '', phone: p.data?.phone ?? '' };
        setProfile(next);
        void saveJSON(cacheKey, next);
      }
      const row = s.data;
      setStaff(!s.error && row?.active && isStaffRole(row.role) ? { role: row.role, branchId: row.branch_id ?? null } : null);
      setProfileLoaded(true);
    })().catch(() => {
      if (!cancelled) setProfileLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [authId]);

  const user = useMemo<User | null>(() => {
    if (recovering) return null;
    if (authUser) {
      return { id: authUser.id, email: authUser.email, name: profile?.name ?? '', phone: profile?.phone || undefined };
    }
    return demo;
  }, [authUser, profile, demo, recovering]);

  const enter = useCallback((u: { id: string; email?: string | null } | null | undefined) => {
    if (!u) return;
    setAuthUser(toAuthUser(u));
    setAuthReady(true);
  }, []);

  const signUp = useCallback(async (input: RegistrationInput) => {
    const problem = Object.values(validateRegistration(input))[0];
    if (problem) return { error: problem, needsCode: false };
    try {
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail(input.email),
        password: input.password,
        // El servidor copia estos datos al perfil (ver supabase/migrations).
        options: { data: { name: input.name.trim(), phone: normalizePhone(input.phone) } },
      });
      if (error) return { error: authErrorMessage(error), needsCode: false };
      // Correo que ya tenía cuenta confirmada: Supabase no avisa con error (para no revelar quién está registrado).
      if (data.user && (data.user.identities?.length ?? 1) === 0) {
        return { error: authErrorMessage({ code: 'user_already_exists' }), needsCode: false };
      }
      if (data.session?.user) {
        enter(data.session.user); // "Confirmar correo" apagado: entra directo.
        return { error: null, needsCode: false };
      }
      return { error: null, needsCode: true };
    } catch {
      return { error: NETWORK_ERROR, needsCode: false };
    }
  }, [enter]);

  const confirmEmail = useCallback(
    async (rawEmail: string, rawCode: string) => {
      const token = cleanOtp(rawCode);
      if (token.length !== OTP_LENGTH) return `Escribe los ${OTP_LENGTH} dígitos del código.`;
      try {
        const { data, error } = await supabase.auth.verifyOtp({ email: cleanEmail(rawEmail), token, type: 'signup' });
        if (error) return authErrorMessage(error);
        enter(data.session?.user);
        return null;
      } catch {
        return NETWORK_ERROR;
      }
    },
    [enter],
  );

  const resendConfirmation = useCallback(async (rawEmail: string) => {
    const invalid = validateEmailInput(rawEmail);
    if (invalid) return invalid;
    try {
      const { error } = await supabase.auth.resend({ type: 'signup', email: cleanEmail(rawEmail) });
      return error ? authErrorMessage(error) : null;
    } catch {
      return NETWORK_ERROR;
    }
  }, []);

  const signIn = useCallback(
    async (rawEmail: string, password: string) => {
      const invalid = validateEmailInput(rawEmail);
      if (invalid) return { error: invalid, unconfirmed: false };
      if (!password) return { error: 'Escribe tu contraseña.', unconfirmed: false };
      try {
        const { data, error } = await supabase.auth.signInWithPassword({ email: cleanEmail(rawEmail), password });
        if (error) return { error: authErrorMessage(error), unconfirmed: isUnconfirmedError(error) };
        enter(data.session?.user);
        return { error: null, unconfirmed: false };
      } catch {
        return { error: NETWORK_ERROR, unconfirmed: false };
      }
    },
    [enter],
  );

  const requestPasswordReset = useCallback(async (rawEmail: string) => {
    const invalid = validateEmailInput(rawEmail);
    if (invalid) return invalid;
    try {
      // Por seguridad Supabase responde igual exista o no la cuenta.
      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail(rawEmail));
      return error ? authErrorMessage(error) : null;
    } catch {
      return NETWORK_ERROR;
    }
  }, []);

  const resetPassword = useCallback(
    async (rawEmail: string, rawCode: string, newPassword: string) => {
      const token = cleanOtp(rawCode);
      if (token.length !== OTP_LENGTH) return `Escribe los ${OTP_LENGTH} dígitos del código.`;
      const weak = validatePassword(newPassword);
      if (weak) return weak;
      // Mientras tanto no se muestra la app: el código abre una sesión, pero primero hay que cambiar la contraseña.
      setRecovering(true);
      try {
        const { data, error } = await supabase.auth.verifyOtp({ email: cleanEmail(rawEmail), token, type: 'recovery' });
        if (error || !data.session?.user) {
          setRecovering(false);
          return error ? authErrorMessage(error) : authErrorMessage({});
        }
        const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
        if (updateError) {
          await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
          setAuthUser(null);
          setRecovering(false);
          return `${authErrorMessage(updateError)} Pide un código nuevo para intentarlo otra vez.`;
        }
        enter(data.session.user);
        setRecovering(false); // contraseña cambiada: entra a la app
        return null;
      } catch {
        await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
        setAuthUser(null);
        setRecovering(false);
        return NETWORK_ERROR;
      }
    },
    [enter],
  );

  const saveProfile = useCallback(
    async (rawName: string, rawPhone: string) => {
      const first = Object.values(validateProfile(rawName, rawPhone))[0];
      if (first) return first;
      const name = rawName.trim();
      const phone = normalizePhone(rawPhone);
      if (authUser) {
        try {
          const { data, error } = await supabase
            .from('profiles')
            .update({ name, phone })
            .eq('id', authUser.id)
            .select('name, phone')
            .maybeSingle();
          if (error || !data) return 'No pudimos guardar tus datos. Revisa tu internet e inténtalo de nuevo.';
          const next = { name: data.name ?? name, phone: data.phone ?? phone };
          setProfile(next);
          void saveJSON(`tw:profile:${authUser.id}`, next);
          return null;
        } catch {
          return NETWORK_ERROR;
        }
      }
      if (demo) {
        setDemo({ ...demo, name, phone });
        return null;
      }
      return 'Primero inicia sesión.';
    },
    [authUser, demo, setDemo],
  );

  const startDemo = useCallback(() => {
    if (TEST_MODE) setDemo({ id: 'demo', name: '' });
  }, [setDemo]);

  const signOut = useCallback(async () => {
    setDemo(null);
    if (authUser) {
      try {
        await supabase.auth.signOut();
      } catch {
        // Sin internet: igual se cierra la sesión en este teléfono.
      }
      setAuthUser(null);
    }
  }, [authUser, setDemo]);

  const value = useMemo<SessionContext>(
    () => ({
      user,
      staff: authUser ? staff : null,
      isDemo: !authUser && !!demo,
      ready: authReady && demoReady && (!authUser || recovering || profileLoaded),
      needsProfile: userNeedsProfile(user),
      signUp,
      confirmEmail,
      resendConfirmation,
      signIn,
      requestPasswordReset,
      resetPassword,
      saveProfile,
      startDemo,
      signOut,
    }),
    [
      user,
      authUser,
      staff,
      demo,
      authReady,
      demoReady,
      profileLoaded,
      recovering,
      signUp,
      confirmEmail,
      resendConfirmation,
      signIn,
      requestPasswordReset,
      resetPassword,
      saveProfile,
      startDemo,
      signOut,
    ],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): SessionContext {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession debe usarse dentro de SessionProvider');
  return v;
}
