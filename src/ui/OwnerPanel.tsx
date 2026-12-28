import { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';

import { CANCEL_CODE_MINUTES, codeMinutesLeft, type CancelCode } from '@/core/cancel';
import { DEMAND_MODES, DEFAULT_EXTRA_MINUTES, parseDemandMode, type DemandMode } from '@/core/demand';
import { CLOSE_OPTIONS, closureMessage } from '@/core/closure';
import { setClosed, useClosure } from '@/state/closure';
import { supabase } from '@/state/supabase';
import { formatMXN } from '@/core/money';
import { isKitchenOrder, statusLabel } from '@/core/orders';
import { isCash } from '@/core/payment';
import { couponSummary, couponToForm, newRewardId, pointsExample, rewardToForm, validateCouponForm, validatePointsPer10, validateRewardForm, type CouponErrors, type CouponForm, type RewardErrors, type RewardForm } from '@/core/owner-admin';
import { average } from '@/core/rating';
import { ADD_STAFF_TEXT, ASSIGNABLE_ROLES, ROLE_HELP, parseTeam, roleLabel, validateTeamEmail, type AssignableRole, type TeamInvite, type TeamMember } from '@/core/team';
import { BRANCHES, getBranch } from '@/core/config';
import { useWorkBranch } from '@/state/work-branch';
import { formatPoints } from '@/core/rewards';
import {
  createCancelCode,
  createCoupon,
  createReward,
  deleteCoupon,
  deleteReward,
  listCoupons,
  listRewards,
  pickAndUploadRewardImage,
  removeRewardImage,
  setCouponActive,
  setPointsPer10,
  setRewardActive,
  updateCoupon,
  updateReward,
  type OwnerCoupon,
  type OwnerReward,
  type OwnerResult,
} from '@/state/owner-admin';
import { useOrders } from '@/state/orders';
import { useRewards } from '@/state/rewards';
import { useNow } from '@/state/use-now';
import { Button, Card, Chip, Notice, TextField } from '@/ui/components';
import { DriversSection } from '@/ui/DriversSection';
import { HistorySection } from '@/ui/HistorySection';
import { Icon } from '@/ui/Icon';
import { MenuEditor } from '@/ui/MenuEditor';
import { TableSalesSection } from '@/ui/TableSalesSection';
import { TileNav, type Tile } from '@/ui/TileNav';
import { rewardImage } from '@/ui/reward-images';
import { colors, font, ink, radius, space, StyleSheet } from '@/ui/theme';

/**
 * PANEL DEL DUEÑO (Modo equipo → Dueño). Solo aparece con la cuenta de dueño, y aunque alguien lo abriera de alguna
 * forma, la base de datos rechaza cualquier cambio que no venga de esa cuenta.
 */
type OwnerSection = 'store' | 'history' | 'menu' | 'rewards' | 'points' | 'coupons' | 'demand' | 'cancel' | 'refunds' | 'feedback' | 'drivers' | 'team' | 'table';
const SECTIONS: Tile<OwnerSection>[] = [
  { id: 'store', label: 'Abrir / cerrar', icon: 'store' },
  { id: 'history', label: 'Historial de clientes', icon: 'history' },
  { id: 'menu', label: 'Menú', icon: 'menu' },
  { id: 'rewards', label: 'Recompensas', icon: 'gift' },
  { id: 'points', label: 'Puntos', icon: 'coins' },
  { id: 'table', label: 'Puntos en mesa', icon: 'qr' },
  { id: 'coupons', label: 'Cupones', icon: 'coupon' },
  { id: 'demand', label: 'Alta demanda', icon: 'flame' },
  { id: 'cancel', label: 'Cancelar pedidos', icon: 'cancel' },
  { id: 'refunds', label: 'Reembolsos', icon: 'refund' },
  { id: 'feedback', label: 'Opiniones', icon: 'star' },
  { id: 'drivers', label: 'Repartidores', icon: 'bike' },
  { id: 'team', label: 'Equipo', icon: 'team' },
];

export function OwnerPanel() {
  const [section, setSection] = useState<OwnerSection | null>(null);
  if (!section) {
    return (
      <View>
        <Text style={styles.panelTitle}>¿Qué quieres hacer?</Text>
        <TileNav tiles={SECTIONS} onSelect={setSection} />
        <View style={{ height: space.lg }} />
        <Notice>Solo tu cuenta de dueño puede cambiar esto. Los cambios los ven los clientes al momento.</Notice>
      </View>
    );
  }
  return (
    <View>
      <Pressable onPress={() => setSection(null)} accessibilityRole="button" accessibilityLabel="Regresar a las opciones de dueño" style={styles.panelBack}>
        <Icon name="back" size={22} color={ink.brown} />
        <Text style={styles.panelBackText}>Opciones de dueño</Text>
      </Pressable>
      <Text style={styles.panelTitle}>{SECTIONS.find((x) => x.id === section)?.label}</Text>
      {section === 'store' ? <StoreSection /> : section === 'table' ? <TableSalesSection /> : section === 'history' ? <HistorySection /> : section === 'rewards' ? <RewardsSection /> : section === 'points' ? <PointsSection /> : section === 'coupons' ? <CouponsSection /> : section === 'demand' ? <DemandSection /> : section === 'feedback' ? <FeedbackSection /> : section === 'refunds' ? <RefundsSection /> : section === 'team' ? <TeamSection /> : section === 'menu' ? <MenuEditor /> : section === 'drivers' ? <DriversSection /> : <CancelSection />}
    </View>
  );
}

/** Cerrar la tienda en un día que normalmente abre (festivo, imprevisto) y volver a abrirla. */
function StoreSection() {
  const { branchId } = useWorkBranch();
  const branch = getBranch(branchId);
  const { closure, reload } = useClosure(branchId);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const change = async (closed: boolean, days: number | null) => {
    if (busy) return;
    setBusy(true);
    const ok = await setClosed(branchId, closed, days);
    await reload();
    setBusy(false);
    setMsg(ok ? { ok: true, text: closed ? 'Tienda cerrada. Ya nadie puede hacer pedidos.' : 'Tienda abierta de nuevo.' } : { ok: false, text: 'No se pudo guardar. Inténtalo de nuevo.' });
  };
  return (
    <View>
      <Card>
        <Text style={{ fontSize: font.h3, fontWeight: '900', color: closure ? ink.danger : ink.success }}>
          {branch.name}: {closure ? 'CERRADA' : 'abierta en su horario normal'}
        </Text>
        <Text style={styles.msg}>
          {closure
            ? `Los clientes ven: “${closureMessage(closure, Date.now(), branch.schedule)}”${closure.until === null ? '' : ' Se vuelve a abrir sola.'}`
            : 'Si hoy no vas a abrir, ciérrala aquí. No entran pedidos y los clientes ven el aviso. Los pedidos que ya entraron siguen su curso.'}
        </Text>
      </Card>
      <View style={{ height: space.md }} />
      {closure ? (
        <Button label={busy ? 'Guardando…' : 'Abrir la tienda'} variant="honey" onPress={() => void change(false, null)} disabled={busy} />
      ) : (
        CLOSE_OPTIONS.map((o) => (
          <View key={o.label} style={{ marginBottom: space.sm }}>
            <Button label={`Cerrar: ${o.label.toLowerCase()}`} variant={o.days === 1 ? 'danger' : 'ghost'} onPress={() => void change(true, o.days)} disabled={busy} />
          </View>
        ))
      )}
      <Msg msg={msg} />
    </View>
  );
}

/** Alta demanda: aviso a los clientes de que hoy tardamos más (automático, siempre o apagado). */
function DemandSection() {
  const { branchId: workBranch } = useWorkBranch();
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    void supabase.from('branches').select('delivery_paused').eq('id', workBranch).maybeSingle().then(({ data }) => setPaused(data?.delivery_paused === true));
  }, [workBranch]);
  const togglePause = async () => {
    setBusy(true);
    const next = !paused;
    const { data, error } = await supabase.rpc('owner_set_delivery_paused', { p_branch: workBranch, p_paused: next });
    setBusy(false);
    if (error || data !== 'ok') return setMsg({ ok: false, text: 'No se pudo guardar. Inténtalo de nuevo.' });
    setPaused(next);
    setMsg({ ok: true, text: next ? 'Domicilio pausado: los clientes solo pueden recoger.' : 'Domicilio activado de nuevo.' });
  };
  const [mode, setMode] = useState<DemandMode>('auto');
  const [extra, setExtra] = useState(String(DEFAULT_EXTRA_MINUTES));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void supabase
      .from('app_settings')
      .select('value')
      .eq('key', 'demand_mode')
      .maybeSingle()
      .then(({ data }) => setMode(parseDemandMode(data?.value)));
  }, []);

  const save = async (next: DemandMode) => {
    const minutes = Number(extra.replace(/[^\d]/g, ''));
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 120) {
      setMsg({ ok: false, text: 'Los minutos extra deben ser entre 5 y 120.' });
      return;
    }
    setBusy(true);
    const { data, error } = await supabase.rpc('owner_set_demand', { p_mode: next, p_extra_minutes: minutes });
    setBusy(false);
    if (error || data !== 'ok') {
      setMsg({ ok: false, text: 'No se pudo guardar. Inténtalo de nuevo.' });
      return;
    }
    setMode(next);
    setMsg({ ok: true, text: 'Listo, ya lo ven los clientes.' });
  };

  return (
    <View>
      <Text style={styles.msg}>Avisa a los clientes que hoy tardamos un poco más.</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: space.md }}>
        {DEMAND_MODES.map((m) => (
          <Chip key={m.id} label={m.label} selected={mode === m.id} onPress={() => !busy && void save(m.id)} />
        ))}
      </View>
      <Text style={styles.msg}>{DEMAND_MODES.find((m) => m.id === mode)?.help}</Text>
      <TextField label="Minutos extra que se avisan" value={extra} onChangeText={setExtra} keyboardType="number-pad" />
      <Text style={[styles.msg, { fontWeight: '800', marginTop: space.md }]}>Entregas a domicilio · {getBranch(workBranch).name}</Text>
      <Text style={styles.msg}>
        {paused ? 'Están PAUSADAS: los clientes de esta sucursal solo pueden recoger en sucursal.' : 'Activas. Si hay demasiado trabajo, páusalas y los clientes solo podrán recoger.'}
      </Text>
      <Button label={paused ? 'Activar entregas a domicilio' : 'Pausar entregas a domicilio'} variant={paused ? 'honey' : 'ghost'} onPress={() => void togglePause()} disabled={busy} />
      <Msg msg={msg} />
    </View>
  );
}

type RefundRow = { id: string; refund_due: number | string; missing: string[]; status: string; orders: { number: string } | null };

/** Reembolsos de tarjeta pendientes por producto agotado: se devuelven a mano en Mercado Pago y aquí se marcan como hechos. */
function RefundsSection() {
  const [rows, setRows] = useState<RefundRow[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(() => {
    void supabase
      .from('order_issues')
      .select('id, refund_due, missing, status, orders(number)')
      .gt('refund_due', 0)
      .eq('refund_done', false)
      .order('created_at', { ascending: false })
      .then(({ data, error }) => (error ? setMsg('No pudimos cargar los reembolsos.') : setRows((data ?? []) as unknown as RefundRow[])));
  }, []);
  useEffect(load, [load]);
  const done = async (id: string) => {
    const { error } = await supabase.rpc('owner_mark_refunded', { p_issue: id });
    if (error) setMsg('No se pudo marcar. Inténtalo de nuevo.');
    else load();
  };
  if (!rows) return <Text style={styles.msg}>{msg ?? 'Cargando…'}</Text>;
  if (rows.length === 0) return <Text style={styles.msg}>No tienes reembolsos pendientes. 🎉</Text>;
  return (
    <View>
      <Text style={styles.msg}>Devuélvelos en Mercado Pago y luego toca "Ya lo devolví".</Text>
      {rows.map((r) => (
        <View key={r.id} style={{ marginTop: space.md }}>
          <Text style={styles.msg}>
            {r.orders?.number ?? 'Pedido'}: devolver {formatMXN(Number(r.refund_due))} ({r.status === 'cancelled' ? 'canceló todo' : `sin ${r.missing.join(', ')}`})
          </Text>
          <Button label="Ya lo devolví" variant="honey" onPress={() => void done(r.id)} />
        </View>
      ))}
      {msg ? <Text style={styles.msg}>{msg}</Text> : null}
    </View>
  );
}

type FeedbackRow = {
  order_id: string;
  order_rating: number;
  driver_rating: number | null;
  comment: string | null;
  items: Array<{ name: string; up: boolean }>;
  created_at: string;
};

/** Opiniones de los clientes: promedios y comentarios recientes (solo dueño y encargado). */
function FeedbackSection() {
  const [rows, setRows] = useState<FeedbackRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    void supabase
      .from('order_feedback')
      .select('order_id, order_rating, driver_rating, comment, items, created_at')
      .order('created_at', { ascending: false })
      .limit(100)
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) setFailed(true);
        else setRows((data ?? []) as FeedbackRow[]);
      });
    return () => {
      alive = false;
    };
  }, []);

  if (failed) return <Text style={styles.msg}>No pudimos cargar las opiniones.</Text>;
  if (!rows) return <Text style={styles.msg}>Cargando…</Text>;
  if (rows.length === 0) return <Text style={styles.msg}>Todavía no hay opiniones. Aparecerán cuando tus clientes califiquen un pedido entregado.</Text>;

  const avgOrder = average(rows.map((r) => r.order_rating));
  const avgDriver = average(rows.map((r) => r.driver_rating));
  const votes = new Map<string, { up: number; down: number }>();
  for (const r of rows) for (const i of r.items ?? []) {
    const v = votes.get(i.name) ?? { up: 0, down: 0 };
    if (i.up) v.up += 1;
    else v.down += 1;
    votes.set(i.name, v);
  }
  const products = [...votes.entries()].sort((a, b) => b[1].up + b[1].down - (a[1].up + a[1].down));
  return (
    <View>
      <Text style={styles.msg}>Últimas {rows.length} opiniones</Text>
      <Text style={styles.msg}>⭐ Pedidos: {avgOrder ?? '—'} / 5</Text>
      <Text style={styles.msg}>🛵 Repartidores: {avgDriver ?? '—'} / 5</Text>
      {products.length > 0 ? <Text style={[styles.msg, { fontWeight: '800' }]}>Productos</Text> : null}
      {products.map(([name, v]) => (
        <Text key={name} style={styles.msg}>
          {name}: 👍 {v.up} · 👎 {v.down}
        </Text>
      ))}
      <Text style={[styles.msg, { fontWeight: '800' }]}>Comentarios</Text>
      {rows
        .filter((r) => r.comment)
        .slice(0, 20)
        .map((r) => (
          <Text key={r.order_id} style={styles.msg}>
            {'★'.repeat(r.order_rating)} {r.comment}
          </Text>
        ))}
    </View>
  );
}


/** Equipo: el dueño agrega o quita correos y elige qué rol tiene cada quien. Dar o quitar el rol de dueño solo lo hace el dueño principal. */
function TeamSection() {
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [invites, setInvites] = useState<TeamInvite[]>([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<AssignableRole>('kitchen');
  const [branchId, setBranchId] = useState(BRANCHES[0].id);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('owner_list_staff');
    const t = error ? null : parseTeam(data);
    if (!t) {
      setMsg({ ok: false, text: 'No pudimos cargar el equipo. Revisa tu internet.' });
    } else {
      setMembers(t.members);
      setInvites(t.invites);
    }
    setLoaded(true);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const add = async () => {
    const problem = validateTeamEmail(email);
    if (problem) {
      setMsg({ ok: false, text: problem });
      return;
    }
    setBusy(true);
    const { data, error } = await supabase.rpc('owner_add_staff', { p_email: email.trim().toLowerCase(), p_role: role, p_branch: branchId });
    setBusy(false);
    const status = typeof data === 'string' ? data : '';
    if (error || !(status in ADD_STAFF_TEXT)) {
      setMsg({ ok: false, text: 'No se pudo guardar. Inténtalo de nuevo.' });
      return;
    }
    const good = status === 'ok' || status === 'invited';
    setMsg({ ok: good, text: ADD_STAFF_TEXT[status] });
    if (good) {
      setEmail('');
      await load();
    }
  };

  const remove = async (m: TeamMember) => {
    setBusy(true);
    const { data, error } = await supabase.rpc('owner_remove_staff', { p_user: m.userId });
    setBusy(false);
    if (error || data !== 'ok') {
      setMsg({ ok: false, text: typeof data === 'string' && data in ADD_STAFF_TEXT ? ADD_STAFF_TEXT[data] : 'No se pudo quitar. Inténtalo de nuevo.' });
      return;
    }
    setMsg({ ok: true, text: 'Listo: ya no tiene acceso a Modo equipo.' });
    await load();
  };

  const cancelInvite = async (i: TeamInvite) => {
    setBusy(true);
    const { data, error } = await supabase.rpc('owner_cancel_invite', { p_email: i.email });
    setBusy(false);
    if (error || data !== 'ok') {
      setMsg({ ok: false, text: typeof data === 'string' && data in ADD_STAFF_TEXT ? ADD_STAFF_TEXT[data] : 'No se pudo cancelar. Inténtalo de nuevo.' });
      return;
    }
    setMsg({ ok: true, text: 'Invitación cancelada.' });
    await load();
  };

  const branchName = (id: string | null) => BRANCHES.find((b) => b.id === id)?.name ?? id ?? 'Todas';

  return (
    <View>
      <Text style={styles.msg}>
        Agrega el correo de la persona y elige su rol. Debe usar ese mismo correo en la app. El rol de dueño da acceso total.
      </Text>
      <TextField label="Correo de la persona" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} placeholder="nombre@correo.com" />
      <Text style={styles.msg}>Rol</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {ASSIGNABLE_ROLES.map((r) => (
          <Chip key={r} label={roleLabel(r)} selected={role === r} onPress={() => setRole(r)} />
        ))}
      </View>
      <Text style={styles.msg}>{ROLE_HELP[role]}</Text>
      {BRANCHES.length > 1 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          <Text style={[styles.msg, { width: '100%' }]}>
            {role === 'owner' ? 'Los dueños ven todas las sucursales.' : `¿En qué sucursal trabajará? Solo verá los pedidos de ${BRANCHES.find((b) => b.id === branchId)?.name ?? 'esa sucursal'}.`}
          </Text>
          {BRANCHES.map((b) => (
            <Chip key={b.id} label={b.name} selected={branchId === b.id} onPress={() => setBranchId(b.id)} />
          ))}
        </View>
      ) : null}
      <Button label={busy ? 'Guardando…' : 'Agregar al equipo'} onPress={add} disabled={busy} />
      <Msg msg={msg} />

      <Text style={[styles.msg, { fontWeight: '800', marginTop: space.lg }]}>Equipo actual</Text>
      {!loaded ? <Text style={styles.msg}>Cargando…</Text> : null}
      {members.map((m) => (
        <Card key={m.userId}>
          <Text style={{ fontSize: font.body, fontWeight: '800', color: ink.brown }}>{m.name || m.email}</Text>
          <Text style={styles.msg}>
            {m.email} · {roleLabel(m.role)} · {branchName(m.branchId)}
          </Text>
          <Button label={m.role === 'owner' ? 'Quitar como dueño' : 'Quitar del equipo'} variant="ghost" onPress={() => void remove(m)} disabled={busy} />
        </Card>
      ))}
      {invites.length > 0 ? <Text style={[styles.msg, { fontWeight: '800' }]}>Invitaciones pendientes</Text> : null}
      {invites.map((i) => (
        <Card key={i.email}>
          <Text style={{ fontSize: font.body, fontWeight: '800', color: ink.brown }}>{i.email}</Text>
          <Text style={styles.msg}>
            {roleLabel(i.role)} · {branchName(i.branchId)} · espera a que cree su cuenta y confirme su correo
          </Text>
          <Button label="Cancelar invitación" variant="ghost" onPress={() => void cancelInvite(i)} disabled={busy} />
        </Card>
      ))}
    </View>
  );
}

/** Mensaje de resultado (verde si salió bien, rojo si no). */
function Msg({ msg }: { msg: { ok: boolean; text: string } | null }) {
  if (!msg) return null;
  return <Text style={[styles.msg, { color: msg.ok ? ink.success : ink.danger }]}>{msg.text}</Text>;
}

// ───────────────────────── Recompensas

const EMPTY_REWARD: RewardForm = { name: '', points: '', value: '', choiceLabel: '', choicesText: '' };

function RewardsSection() {
  const { reloadCatalog } = useRewards();
  const [rewards, setRewards] = useState<OwnerReward[] | null>(null);
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [form, setForm] = useState<RewardForm>(EMPTY_REWARD);
  const [errors, setErrors] = useState<RewardErrors>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await listRewards();
    if (r.ok) setRewards(r.rewards);
    else setMsg({ ok: false, text: r.error });
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const refreshAll = async () => {
    await load();
    await reloadCatalog();
  };
  const done = async (r: OwnerResult, okText: string) => {
    setMsg(r.ok ? { ok: true, text: okText } : { ok: false, text: r.error });
    if (r.ok) await refreshAll();
    return r.ok;
  };

  const startEdit = (r: OwnerReward | 'new') => {
    setMsg(null);
    setErrors({});
    setConfirmDelete(null);
    if (r === 'new') {
      setForm(EMPTY_REWARD);
      setEditing('new');
    } else {
      setForm(rewardToForm(r));
      setEditing(r.id);
    }
  };

  const save = async () => {
    const v = validateRewardForm(form);
    if (!v.ok) {
      setErrors(v.errors);
      return;
    }
    setErrors({});
    setBusy(true);
    if (editing === 'new') {
      const id = newRewardId(v.fields.name, (rewards ?? []).map((r) => r.id));
      const sort = Math.max(0, ...(rewards ?? []).map((r) => r.sort)) + 10;
      const ok = await done(await createReward(id, v.fields, sort), 'Recompensa creada. Ya puedes agregarle una foto.');
      if (ok) setEditing(id); // se queda abierta para poder subir la foto
    } else if (editing) {
      const ok = await done(await updateReward(editing, v.fields), 'Cambios guardados.');
      if (ok) setEditing(null);
    }
    setBusy(false);
  };

  const photo = async (r: OwnerReward) => {
    setBusy(true);
    const res = await pickAndUploadRewardImage(r.id, r.imagePath);
    if (!('cancelled' in res && res.cancelled)) await done(res, 'Foto guardada.');
    setBusy(false);
  };

  const current = editing && editing !== 'new' ? rewards?.find((r) => r.id === editing) : undefined;

  return (
    <View>
      <Msg msg={msg} />
      {rewards === null ? <Text style={styles.empty}>Cargando…</Text> : null}
      {rewards?.map((r) => (
        <View key={r.id} style={{ marginBottom: space.md }}>
          <Card>
            <View style={styles.row}>
              {rewardImage(r) ? (
                <Image source={rewardImage(r)} style={styles.thumb} accessibilityLabel={r.name} />
              ) : (
                <View style={[styles.thumb, styles.thumbEmpty]}>
                  <Text style={{ fontSize: 26 }}>🎁</Text>
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{r.name}</Text>
                <Text style={styles.sub}>
                  {formatPoints(r.points)} pts{r.choices ? ` · ${r.choices.length} opciones` : ''}
                  {r.active ? '' : ' · PAUSADA (los clientes no la ven)'}
                </Text>
              </View>
            </View>
            <View style={styles.actions}>
              <Chip label="Editar" onPress={() => startEdit(r)} />
              <Chip label={r.active ? 'Pausar' : 'Activar'} onPress={async () => void (await done(await setRewardActive(r.id, !r.active), r.active ? 'Recompensa pausada.' : 'Recompensa activada.'))} />
              <Chip
                label={confirmDelete === r.id ? 'Toca otra vez para eliminar' : 'Eliminar'}
                onPress={async () => {
                  if (confirmDelete !== r.id) return setConfirmDelete(r.id);
                  setConfirmDelete(null);
                  if (editing === r.id) setEditing(null);
                  await done(await deleteReward(r.id, r.imagePath), 'Recompensa eliminada.');
                }}
              />
            </View>
          </Card>
        </View>
      ))}

      {editing ? (
        <Card>
          <Text style={styles.formTitle}>{editing === 'new' ? 'Nueva recompensa' : `Editar: ${current?.name ?? ''}`}</Text>
          <TextField label="Nombre" value={form.name} onChangeText={(name) => setForm({ ...form, name })} error={errors.name} placeholder="Ej. Combo VIP" />
          <TextField
            label="Puntos que cuesta"
            value={form.points}
            onChangeText={(points) => setForm({ ...form, points })}
            error={errors.points}
            keyboardType="number-pad"
            placeholder="Ej. 1200"
          />
          <TextField
            label="Valor en pesos (opcional)"
            value={form.value}
            onChangeText={(value) => setForm({ ...form, value })}
            error={errors.value}
            keyboardType="number-pad"
            hint="Solo es de referencia."
          />
          <TextField
            label="Opciones a elegir (opcional)"
            value={form.choicesText}
            onChangeText={(choicesText) => setForm({ ...form, choicesText })}
            multiline
            style={{ minHeight: 90, textAlignVertical: 'top' }}
            hint="Una por renglón (por ejemplo, los sabores). Si lo dejas vacío, no se elige nada."
          />
          {form.choicesText.trim() ? (
            <TextField label="Pregunta de las opciones" value={form.choiceLabel} onChangeText={(choiceLabel) => setForm({ ...form, choiceLabel })} placeholder="Elige tu sabor" />
          ) : null}

          {current ? (
            <View style={{ marginBottom: space.lg }}>
              <Text style={styles.label}>Foto</Text>
              {rewardImage(current) ? <Image source={rewardImage(current)} style={styles.photoPreview} /> : <Text style={styles.sub}>Sin foto propia todavía.</Text>}
              <View style={styles.actions}>
                <Button label={current.imagePath ? 'Cambiar foto' : 'Subir foto'} variant="honey" disabled={busy} onPress={() => void photo(current)} />
              </View>
              {current.imagePath ? (
                <View style={{ marginTop: space.sm }}>
                  <Button label="Quitar mi foto" variant="ghost" disabled={busy} onPress={async () => void (await done(await removeRewardImage(current.id, current.imagePath!), 'Foto quitada.'))} />
                </View>
              ) : null}
            </View>
          ) : (
            <Text style={[styles.sub, { marginBottom: space.lg }]}>Guarda la recompensa y enseguida podrás agregarle su foto.</Text>
          )}

          <Button label={busy ? 'Guardando…' : editing === 'new' ? 'Crear recompensa' : 'Guardar cambios'} disabled={busy} onPress={() => void save()} />
          <View style={{ height: space.sm }} />
          <Button label="Cerrar" variant="ghost" onPress={() => setEditing(null)} />
        </Card>
      ) : (
        <Button label="+ Nueva recompensa" variant="honey" onPress={() => startEdit('new')} />
      )}
    </View>
  );
}

// ───────────────────────── Puntos por compra

function PointsSection() {
  const { pointsPer10, reloadCatalog } = useRewards();
  const [text, setText] = useState(String(pointsPer10));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const v = validatePointsPer10(text);

  const save = async () => {
    if (!v.ok) return setMsg({ ok: false, text: v.error });
    setBusy(true);
    const r = await setPointsPer10(v.value);
    setMsg(r.ok ? { ok: true, text: 'Listo: los pedidos nuevos ya ganan puntos con esta regla.' } : { ok: false, text: r.error });
    if (r.ok) await reloadCatalog();
    setBusy(false);
  };

  return (
    <Card>
      <Text style={styles.formTitle}>Puntos que ganan los clientes</Text>
      <Text style={[styles.sub, { marginBottom: space.md }]}>Hoy se ganan {formatPoints(pointsPer10)} puntos por cada $10 de comida (sin envío). {pointsExample(pointsPer10)}</Text>
      <TextField
        label="Puntos por cada $10"
        value={text}
        onChangeText={setText}
        keyboardType="number-pad"
        error={v.ok ? undefined : v.error}
        hint={v.ok ? pointsExample(v.value) : undefined}
      />
      <Msg msg={msg} />
      <Button label={busy ? 'Guardando…' : 'Guardar'} disabled={busy || !v.ok || v.value === pointsPer10} onPress={() => void save()} />
      <Text style={[styles.sub, { marginTop: space.md }]}>No cambia los puntos que los clientes ya tienen; solo los de los pedidos nuevos. El costo de cada recompensa se ajusta en «Recompensas».</Text>
    </Card>
  );
}

// ───────────────────────── Cupones

const EMPTY_COUPON: CouponForm = { code: '', description: '', type: 'percent', value: '', minSubtotal: '', expires: '', maxUses: '', maxUsesPerUser: '' };

function CouponsSection() {
  const [coupons, setCoupons] = useState<OwnerCoupon[] | null>(null);
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [form, setForm] = useState<CouponForm>(EMPTY_COUPON);
  const [errors, setErrors] = useState<CouponErrors>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await listCoupons();
    if (r.ok) setCoupons(r.coupons);
    else setMsg({ ok: false, text: r.error });
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const done = async (r: OwnerResult, okText: string) => {
    setMsg(r.ok ? { ok: true, text: okText } : { ok: false, text: r.error });
    if (r.ok) await load();
    return r.ok;
  };

  const startEdit = (c: OwnerCoupon | 'new') => {
    setMsg(null);
    setErrors({});
    setConfirmDelete(null);
    if (c === 'new') {
      setForm(EMPTY_COUPON);
      setEditing('new');
    } else {
      setForm(couponToForm(c));
      setEditing(c.code);
    }
  };

  const save = async () => {
    const v = validateCouponForm(form);
    if (!v.ok) {
      setErrors(v.errors);
      return;
    }
    setErrors({});
    setBusy(true);
    if (editing === 'new') {
      if (await done(await createCoupon(v.fields), `Cupón ${v.fields.code} creado.`)) setEditing(null);
    } else if (editing) {
      const { code: _code, ...rest } = v.fields;
      if (await done(await updateCoupon(editing, rest), 'Cambios guardados.')) setEditing(null);
    }
    setBusy(false);
  };

  return (
    <View>
      <Msg msg={msg} />
      {coupons === null ? <Text style={styles.empty}>Cargando…</Text> : null}
      {coupons && coupons.length === 0 ? <Text style={styles.empty}>Todavía no hay cupones. Crea el primero.</Text> : null}
      {coupons?.map((c) => (
        <View key={c.code} style={{ marginBottom: space.md }}>
          <Card>
            <Text style={styles.name}>
              {c.code}
              {c.active ? '' : '  · PAUSADO'}
            </Text>
            {c.description ? <Text style={styles.sub}>{c.description}</Text> : null}
            <Text style={styles.sub}>{couponSummary(c)}</Text>
            <Text style={styles.sub}>
              Usos: {c.usedTotal}
              {c.maxUses ? ` de ${c.maxUses}` : ''}
            </Text>
            <View style={styles.actions}>
              <Chip label="Editar" onPress={() => startEdit(c)} />
              <Chip label={c.active ? 'Pausar' : 'Activar'} onPress={async () => void (await done(await setCouponActive(c.code, !c.active), c.active ? 'Cupón pausado.' : 'Cupón activado.'))} />
              <Chip
                label={confirmDelete === c.code ? 'Toca otra vez para eliminar' : 'Eliminar'}
                onPress={async () => {
                  if (confirmDelete !== c.code) return setConfirmDelete(c.code);
                  setConfirmDelete(null);
                  if (editing === c.code) setEditing(null);
                  await done(await deleteCoupon(c.code), 'Cupón eliminado.');
                }}
              />
            </View>
          </Card>
        </View>
      ))}

      {editing ? (
        <Card>
          <Text style={styles.formTitle}>{editing === 'new' ? 'Nuevo cupón' : `Editar ${editing}`}</Text>
          <TextField
            label="Código"
            value={form.code}
            onChangeText={(code) => setForm({ ...form, code })}
            error={errors.code}
            editable={editing === 'new'}
            autoCapitalize="characters"
            autoCorrect={false}
            placeholder="Ej. BIENVENIDA10"
            hint={editing === 'new' ? 'Lo escriben los clientes. Sin espacios ni acentos.' : 'El código no se puede cambiar: crea otro cupón si lo necesitas.'}
          />
          <TextField label="Descripción (opcional)" value={form.description} onChangeText={(description) => setForm({ ...form, description })} error={errors.description} placeholder="Ej. 10% en tu primer pedido" />
          <Text style={styles.label}>Tipo de descuento</Text>
          <View style={{ flexDirection: 'row', marginBottom: space.lg }}>
            <Chip label="Porcentaje (%)" selected={form.type === 'percent'} onPress={() => setForm({ ...form, type: 'percent' })} />
            <Chip label="Monto fijo ($)" selected={form.type === 'fixed'} onPress={() => setForm({ ...form, type: 'fixed' })} />
          </View>
          <TextField
            label={form.type === 'percent' ? 'Porcentaje de descuento' : 'Descuento en pesos'}
            value={form.value}
            onChangeText={(value) => setForm({ ...form, value })}
            error={errors.value}
            keyboardType="number-pad"
            placeholder={form.type === 'percent' ? 'Ej. 10' : 'Ej. 30'}
          />
          <Text style={[styles.label, { marginBottom: space.sm }]}>Límites (todos opcionales)</Text>
          <TextField label="Pedido mínimo en pesos" value={form.minSubtotal} onChangeText={(minSubtotal) => setForm({ ...form, minSubtotal })} error={errors.minSubtotal} keyboardType="number-pad" placeholder="Ej. 150" />
          <TextField label="Vence el (último día que sirve)" value={form.expires} onChangeText={(expires) => setForm({ ...form, expires })} error={errors.expires} placeholder="AAAA-MM-DD, ej. 2026-12-31" autoCorrect={false} />
          <TextField label="Usos en total" value={form.maxUses} onChangeText={(maxUses) => setForm({ ...form, maxUses })} error={errors.maxUses} keyboardType="number-pad" hint="Cuando se gasten todos, el cupón deja de servir." />
          <TextField label="Usos por cliente" value={form.maxUsesPerUser} onChangeText={(maxUsesPerUser) => setForm({ ...form, maxUsesPerUser })} error={errors.maxUsesPerUser} keyboardType="number-pad" hint="Pon 1 si cada cliente solo puede usarlo una vez." />
          <Button label={busy ? 'Guardando…' : editing === 'new' ? 'Crear cupón' : 'Guardar cambios'} disabled={busy} onPress={() => void save()} />
          <View style={{ height: space.sm }} />
          <Button label="Cerrar" variant="ghost" onPress={() => setEditing(null)} />
        </Card>
      ) : (
        <Button label="+ Nuevo cupón" variant="honey" onPress={() => startEdit('new')} />
      )}
    </View>
  );
}

// ───────────────────────── Cancelaciones

/**
 * Tu equipo no puede cancelar pedidos por su cuenta: te piden un código. Aquí lo generas para UN pedido (6 dígitos, una sola
 * vez, vence en 15 minutos) y se lo dictas. Tú cancelas directo desde Cocina o Pedidos, sin código.
 */
function CancelSection() {
  const { staffOrders, server } = useOrders();
  const now = useNow(15_000);
  const [codes, setCodes] = useState<Record<string, CancelCode>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const active = staffOrders.filter(isKitchenOrder);

  if (!server) {
    return (
      <Notice>
        En «Probar sin cuenta» cancelas pedidos directo desde Pedidos o Cocina. Con tu cuenta de dueño aquí generas los códigos que tu equipo te pide.
      </Notice>
    );
  }

  const generate = async (orderId: string) => {
    if (busy) return;
    setBusy(orderId);
    const r = await createCancelCode(orderId);
    setBusy(null);
    if (r.ok) {
      setCodes((c) => ({ ...c, [orderId]: { code: r.code, expiresAt: r.expiresAt, cardPaid: r.cardPaid } }));
      setErrors((e) => ({ ...e, [orderId]: '' }));
    } else {
      setErrors((e) => ({ ...e, [orderId]: r.error }));
    }
  };

  return (
    <View>
      <Text style={styles.sub}>
        Si tu equipo necesita cancelar un pedido, te pide el código. Genéralo aquí y díctaselo junto con el número del pedido: sirve solo para ese pedido,
        una vez, y vence en {CANCEL_CODE_MINUTES} minutos. Cada cancelación guarda quién la hizo y por qué.
      </Text>
      <View style={{ height: space.md }} />
      {active.length === 0 ? <Text style={styles.empty}>No hay pedidos en curso.</Text> : null}
      {active.map((o) => {
        const c = codes[o.id];
        const left = c ? codeMinutesLeft(c.expiresAt, now) : 0;
        return (
          <View key={o.id} style={{ marginBottom: space.md }}>
            <Card>
              <Text style={styles.name}>
                {o.number} · {o.contact.name}
              </Text>
              <Text style={styles.sub}>
                {o.mode === 'delivery' ? 'A domicilio' : 'Recoger en sucursal'} · {statusLabel(o.status, o.mode)} · {isCash(o) ? 'Efectivo' : 'Tarjeta (pagada)'} · {formatMXN(o.total)}
              </Text>
              {c && left > 0 ? (
                <View style={styles.codeBox} testID={`cancel-code-${o.number}`}>
                  <Text style={styles.codeLabel}>Código para cancelar {o.number}</Text>
                  <Text style={styles.codeValue} accessibilityLabel={`Código ${c.code.split('').join(' ')}`}>
                    {c.code}
                  </Text>
                  <Text style={styles.codeHelp}>
                    Vale {left} min y una sola vez.
                    {c.cardPaid ? ' Este pedido ya se pagó con tarjeta: si se cancela, reembólsalo en Mercado Pago.' : ''}
                  </Text>
                </View>
              ) : c ? (
                <Text style={[styles.sub, { marginTop: space.sm }]}>El código ya venció. Genera otro si lo necesitas.</Text>
              ) : null}
              {errors[o.id] ? <Text style={[styles.msg, { color: ink.danger, marginTop: space.sm }]}>{errors[o.id]}</Text> : null}
              <View style={styles.actions}>
                <Chip
                  label={busy === o.id ? 'Generando…' : c && left > 0 ? 'Generar otro código' : 'Generar código'}
                  onPress={() => void generate(o.id)}
                />
              </View>
            </Card>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  panelTitle: { fontSize: font.h2, fontWeight: '900', color: colors.brown, marginBottom: space.md },
  panelBack: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, marginBottom: space.sm },
  panelBackText: { fontSize: font.body, fontWeight: '800', color: colors.brown },
  row: { flexDirection: 'row', alignItems: 'center' },
  thumb: { width: 56, height: 56, borderRadius: radius.md, marginRight: space.md, backgroundColor: colors.cream },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: font.h3, fontWeight: '800', color: colors.brown },
  sub: { fontSize: font.small + 1, color: colors.textSoft, marginTop: 2, lineHeight: 20 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', marginTop: space.md },
  formTitle: { fontSize: font.h3, fontWeight: '800', color: colors.brown, marginBottom: space.md },
  label: { fontSize: font.small + 1, fontWeight: '700', color: colors.brown, marginBottom: space.xs },
  photoPreview: { width: 140, height: 140, borderRadius: radius.md, backgroundColor: colors.cream, marginVertical: space.sm },
  msg: { fontSize: font.body - 1, fontWeight: '700', marginBottom: space.md },
  empty: { fontSize: font.body - 1, color: colors.textSoft, textAlign: 'center', paddingVertical: space.lg },
  codeBox: { backgroundColor: colors.brown, borderRadius: radius.md, padding: space.md, alignItems: 'center', marginTop: space.md },
  codeLabel: { color: colors.cream, fontSize: font.small + 1, fontWeight: '700' },
  codeValue: { color: colors.honey, fontSize: 44, fontWeight: '800', letterSpacing: 8, marginVertical: space.xs },
  codeHelp: { color: colors.cream, fontSize: font.small, textAlign: 'center', lineHeight: 20 },
});
