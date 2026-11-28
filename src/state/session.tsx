import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import {
  OTP_LENGTH,
  authErrorMessage,
  cleanEmail,
  cleanOtp,
  isStaffRole,
  needsProfile as userNeedsProfile,
  validateEmailInput,
  validateProfile,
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
  ready: boolean;
  /** Entró, pero todavía falta su nombre o celular. */
  needsProfile: boolean;
  /** Manda el código de 6 dígitos al correo. Regresa un mensaje de error en español, o null si salió bien. */
  requestCode: (email: string) => Promise<string | null>;
  /** Confirma el código. Regresa un mensaje de error en español, o null si entró. */
  verifyCode: (email: string, code: string) => Promise<string | null>;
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
 * Sesión real con Supabase: el cliente escribe su correo, le llega un código de 6 dígitos y entra
 * (sin contraseñas). Nombre y celular se guardan en su perfil del servidor.
 * En modo de prueba además existe "entrar sin cuenta" (demo local), útil para enseñar la app.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [staff, setStaff] = useState<StaffInfo | null>(null);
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
    if (authUser) {
      return { id: authUser.id, email: authUser.email, name: profile?.name ?? '', phone: profile?.phone || undefined };
    }
    return demo;
  }, [authUser, profile, demo]);

  const requestCode = useCallback(async (raw: string) => {
    const invalid = validateEmailInput(raw);
    if (invalid) return invalid;
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail(raw),
        options: { shouldCreateUser: true },
      });
      return error ? authErrorMessage(error) : null;
    } catch {
      return NETWORK_ERROR;
    }
  }, []);

  const verifyCode = useCallback(async (rawEmail: string, rawCode: string) => {
    const token = cleanOtp(rawCode);
    if (token.length !== OTP_LENGTH) return `Escribe los ${OTP_LENGTH} dígitos del código.`;
    try {
      const { data, error } = await supabase.auth.verifyOtp({ email: cleanEmail(rawEmail), token, type: 'email' });
      if (error) return authErrorMessage(error);
      if (data.session?.user) {
        setAuthUser(toAuthUser(data.session.user));
        setAuthReady(true);
      }
      return null;
    } catch {
      return NETWORK_ERROR;
    }
  }, []);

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
      ready: authReady && demoReady && (!authUser || profileLoaded),
      needsProfile: userNeedsProfile(user),
      requestCode,
      verifyCode,
      saveProfile,
      startDemo,
      signOut,
    }),
    [user, authUser, staff, authReady, demoReady, profileLoaded, requestCode, verifyCode, saveProfile, startDemo, signOut],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): SessionContext {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession debe usarse dentro de SessionProvider');
  return v;
}
