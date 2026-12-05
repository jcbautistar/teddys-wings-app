/**
 * Función de servidor `delete-account`: el cliente elimina su propia cuenta (la App Store lo exige a toda app que deja crear una).
 * Primero la base revisa que se pueda (`delete_account_prepare`: no es del equipo, no tiene un pedido en curso) y deja los pedidos
 * sin sus datos personales; después se borra la cuenta de Supabase Auth, y con ella su perfil y sus puntos.
 * Responde { ok: true } o { ok: false, code, message }.
 */
// @ts-nocheck — se ejecuta en Deno (Supabase), no en la app.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const fail = (status: number, code: string, message: string) => json(status, { ok: false, code, message });

const BLOCKED: Record<string, [number, string, string]> = {
  staff: [403, 'staff', 'Las cuentas del equipo las elimina el dueño. Pídeselo a él.'],
  active_orders: [409, 'active_orders', 'Tienes un pedido en curso. Cuando te lo entreguen (o lo canceles) podrás eliminar tu cuenta.'],
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return fail(405, 'bad_request', 'Método no permitido.');
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // 1) ¿Quién es? Solo se puede eliminar la cuenta con la que se inició sesión.
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
    const { data: who, error: whoErr } = token ? await admin.auth.getUser(token) : { data: null, error: true };
    if (whoErr || !who?.user) return fail(401, 'auth', 'Inicia sesión.');
    const userId = who.user.id;

    // 2) Tiene que confirmar explícitamente.
    let body: any = null;
    try {
      body = await req.json();
    } catch {
      // se valida abajo
    }
    if (body?.confirm !== true) return fail(400, 'bad_request', 'Falta confirmar que quieres eliminar tu cuenta.');

    // 3) La base decide si se puede y borra los datos personales de sus pedidos.
    const { data: res, error: rpcErr } = await admin.rpc('delete_account_prepare', { p_user: userId });
    if (rpcErr) {
      console.error('delete-account: preparar', rpcErr);
      return fail(500, 'server', 'No pudimos eliminar tu cuenta. Inténtalo de nuevo.');
    }
    if (res !== 'ok') {
      const [status, code, message] = BLOCKED[String(res)] ?? [500, 'server', 'No pudimos eliminar tu cuenta. Inténtalo de nuevo.'];
      return fail(status, code, message);
    }

    // 4) Borrar la cuenta (perfil y puntos se van con ella; los pedidos se quedan sin dueño).
    const { error: delErr } = await admin.auth.admin.deleteUser(userId);
    if (delErr) {
      console.error('delete-account: borrar', delErr);
      return fail(500, 'server', 'No pudimos eliminar tu cuenta. Inténtalo de nuevo.');
    }
    return json(200, { ok: true });
  } catch (e) {
    console.error('delete-account: error', e);
    return fail(500, 'server', 'Algo salió mal. Inténtalo de nuevo.');
  }
});
