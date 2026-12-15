import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { parseMemberCode, validateVisit } from '@/core/member';
import { formatPoints } from '@/core/rewards';
import { parseSaleOptions, parseSaleQuote, saleErrorText, saleSummaryLines, type SaleOptions, type SaleQuote } from '@/core/sale';
import { useBranch } from '@/state/branch';
import { useSession } from '@/state/session';
import { supabase } from '@/state/supabase';
import { Button, Chip, TextField } from '@/ui/components';
import { colors, font, radius, space } from '@/ui/theme';

/**
 * VENTA EN MESA. El equipo escanea el QR del cliente con la cámara del celular (abre esta pantalla con el código) o teclea
 * su código; captura el total y el ticket, y opcionalmente su cupón o una recompensa. El servidor calcula cuánto cobrar,
 * descuenta los puntos de la recompensa, marca el cupón como usado y suma los puntos de lo que pagó.
 */
export function MemberPoints({ initialCode = '' }: { initialCode?: string }) {
  const { staff } = useSession();
  const { branch } = useBranch();
  const branchId = staff?.branchId ?? branch.id;
  const [codeText, setCodeText] = useState(initialCode);
  const [member, setMember] = useState<SaleOptions | null>(null);
  const [amount, setAmount] = useState('');
  const [ticket, setTicket] = useState('');
  const [coupon, setCoupon] = useState('');
  const [rewardId, setRewardId] = useState<string | null>(null);
  const [choice, setChoice] = useState<string | null>(null);
  const [quote, setQuote] = useState<SaleQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const code = parseMemberCode(codeText);
  const reward = member?.rewards.find((r) => r.id === rewardId) ?? null;

  const reset = () => {
    setMember(null);
    setCodeText('');
    setAmount('');
    setTicket('');
    setCoupon('');
    setRewardId(null);
    setChoice(null);
    setQuote(null);
  };

  const find = async (c: string) => {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const { data, error: e } = await supabase.rpc('staff_sale_options', { p_branch: branchId, p_code: c });
      if (e || !data) throw new Error('network');
      const opts = parseSaleOptions(data);
      if (!opts) {
        setMember(null);
        setError(saleErrorText((data as { status?: string }).status ?? ''));
      } else {
        setMember(opts);
      }
    } catch {
      setMember(null);
      setError('No pudimos buscar la tarjeta. Revisa tu internet.');
    } finally {
      setBusy(false);
    }
  };

  // Si abrieron la pantalla escaneando el QR, busca solo al cliente.
  useEffect(() => {
    const c = parseMemberCode(initialCode);
    if (c) void find(c);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = async (commit: boolean) => {
    if (!code || !member) return;
    const problem = validateVisit({ amount, ticket });
    if (problem) {
      setError(problem);
      return;
    }
    if (reward?.choices?.length && !choice) {
      setError(`Elige: ${reward.choiceLabel ?? 'la opción de la recompensa'}.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { data, error: e } = await supabase.rpc('staff_sale', {
        p_branch: branchId,
        p_code: code,
        p_subtotal: Number(amount.replace(/\D/g, '')),
        p_ticket: ticket.trim(),
        p_coupon: coupon.trim() || null,
        p_reward: rewardId,
        p_reward_choice: choice,
        p_commit: commit,
      });
      if (e || !data) throw new Error('network');
      const q = parseSaleQuote(data);
      if (!q) {
        const d = data as { status?: string; min?: number; balance?: number; needed?: number };
        setQuote(null);
        setError(saleErrorText(d.status ?? '', d));
      } else if (commit) {
        setDone(
          `Listo. ${q.rewardName ? `Entrega: ${q.rewardName}. ` : ''}Se registró el cobro de ${q.toPay} pesos a ${q.name || 'el cliente'}; ` +
            `ganó ${formatPoints(q.pointsEarned)} puntos y ahora tiene ${formatPoints(q.balance)}.`,
        );
        reset();
      } else {
        setQuote(q);
      }
    } catch {
      setError(
        commit
          ? 'No pudimos registrar la venta. Revisa tu internet y vuelve a intentarlo (no se cobra doble: el ticket no se repite).'
          : 'No pudimos calcular. Revisa tu internet.',
      );
    } finally {
      setBusy(false);
    }
  };

  // Cualquier cambio en el formulario invalida el cálculo anterior.
  const edit = <T,>(setter: (v: T) => void) => (v: T) => {
    setter(v);
    setQuote(null);
    setError(null);
  };

  return (
    <View>
      <Text style={styles.help}>
        Para clientes que piden en la sucursal: escanea el QR de su tarjeta con la cámara del celular, o escribe su código. Después captura el
        total del ticket; si trae cupón o quiere canjear una recompensa, agrégalo aquí.
      </Text>
      {done ? <Text style={styles.ok}>{done}</Text> : null}
      <TextField
        label="Código de la tarjeta"
        value={codeText}
        onChangeText={(t) => {
          setCodeText(t);
          setMember(null);
          setQuote(null);
          setError(null);
        }}
        placeholder="Ej.: TW7K 4M2Q"
        autoCapitalize="characters"
        autoCorrect={false}
      />
      {!member ? <Button label="Buscar cliente" onPress={() => code && void find(code)} disabled={!code || busy} /> : null}
      {member ? (
        <View style={styles.box}>
          <Text style={styles.name}>{member.name || 'Cliente'}</Text>
          <Text style={styles.bal}>{formatPoints(member.balance)} puntos ahora</Text>
          <View style={{ height: space.md }} />
          <TextField label="Total de la cuenta ($)" value={amount} onChangeText={edit(setAmount)} keyboardType="number-pad" placeholder="Ej.: 350" />
          <TextField label="Número de ticket" value={ticket} onChangeText={edit(setTicket)} autoCorrect={false} placeholder="Ej.: A-1024" />
          <TextField
            label="Cupón del cliente (opcional)"
            value={coupon}
            onChangeText={edit(setCoupon)}
            autoCapitalize="characters"
            autoCorrect={false}
            placeholder="Ej.: BIENVENIDO"
          />
          {member.rewards.length > 0 ? (
            <View>
              <Text style={styles.label}>Canjear una recompensa con puntos (opcional)</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                <Chip label="Ninguna" selected={!rewardId} onPress={() => { setRewardId(null); setChoice(null); setQuote(null); setError(null); }} />
                {member.rewards.map((r) => (
                  <Chip
                    key={r.id}
                    label={`${r.name} · ${formatPoints(r.points)}`}
                    selected={rewardId === r.id}
                    onPress={() => { setRewardId(r.id); setChoice(null); setQuote(null); setError(null); }}
                  />
                ))}
              </View>
              {reward?.choices?.length ? (
                <View>
                  <Text style={styles.label}>{reward.choiceLabel ?? 'Elige una opción'}</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                    {reward.choices.map((c) => (
                      <Chip key={c} label={c} selected={choice === c} onPress={() => { setChoice(c); setQuote(null); setError(null); }} />
                    ))}
                  </View>
                </View>
              ) : null}
            </View>
          ) : null}
          {!quote ? (
            <Button label="Calcular" onPress={() => void run(false)} disabled={busy} />
          ) : (
            <View style={styles.quote}>
              {saleSummaryLines(quote, choice).map((l, i) => (
                <Text key={l} style={i === 0 ? styles.quoteMain : styles.quoteLine}>
                  {l}
                </Text>
              ))}
              <View style={{ height: space.sm }} />
              <Button label="Confirmar y registrar" onPress={() => void run(true)} disabled={busy} />
            </View>
          )}
          <View style={{ height: space.sm }} />
          <Button label="Cancelar" variant="ghost" onPress={reset} disabled={busy} />
        </View>
      ) : null}
      {error ? <Text style={styles.err}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  help: { color: colors.textSoft, fontSize: font.small, lineHeight: 21, marginBottom: space.md },
  ok: { color: colors.success, fontSize: font.body, fontWeight: '700', marginBottom: space.md },
  err: { color: colors.danger, fontSize: font.small, fontWeight: '600', marginTop: space.md },
  box: { backgroundColor: colors.white, borderRadius: radius.md, padding: space.lg, borderWidth: 1, borderColor: colors.cream },
  name: { fontSize: font.h3, fontWeight: '800', color: colors.brown },
  label: { fontSize: font.small, fontWeight: '700', color: colors.brown, marginTop: space.sm, marginBottom: space.xs },
  quote: { backgroundColor: '#FFF6E0', borderRadius: radius.md, padding: space.md, marginTop: space.sm },
  quoteMain: { fontSize: font.h3, fontWeight: '800', color: colors.brown },
  quoteLine: { fontSize: font.small + 1, color: colors.textSoft, marginTop: space.xs },
  bal: { fontSize: font.small, color: colors.textSoft, marginTop: space.xs },
});
