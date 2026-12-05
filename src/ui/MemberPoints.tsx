import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { parseMemberCode, validateVisit, VISIT_RESULT_TEXT } from '@/core/member';
import { formatPoints } from '@/core/rewards';
import { useBranch } from '@/state/branch';
import { useSession } from '@/state/session';
import { supabase } from '@/state/supabase';
import { Button, TextField } from '@/ui/components';
import { colors, font, radius, space } from '@/ui/theme';

type Member = { name: string; balance: number };

/**
 * Sumar puntos por una compra en la sucursal. El equipo escanea el QR del cliente con la cámara del celular (abre esta pantalla
 * con el código) o teclea el código de su tarjeta; captura el total y el número del ticket.
 */
export function MemberPoints({ initialCode = '' }: { initialCode?: string }) {
  const { staff } = useSession();
  const { branch } = useBranch();
  const branchId = staff?.branchId ?? branch.id;
  const [codeText, setCodeText] = useState(initialCode);
  const [member, setMember] = useState<Member | null>(null);
  const [amount, setAmount] = useState('');
  const [ticket, setTicket] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const code = parseMemberCode(codeText);

  const find = async (c: string) => {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const { data, error: e } = await supabase.rpc('staff_find_member', { p_branch: branchId, p_code: c });
      if (e || !data) throw new Error('network');
      if (data.status !== 'ok') {
        setMember(null);
        setError(VISIT_RESULT_TEXT[data.status] ?? 'No pudimos buscar esa tarjeta.');
      } else {
        setMember({ name: data.name ?? '', balance: data.balance ?? 0 });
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

  const add = async () => {
    if (!code || !member) return;
    const problem = validateVisit({ amount, ticket });
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { data, error: e } = await supabase.rpc('staff_add_visit_points', {
        p_branch: branchId,
        p_code: code,
        p_amount: Number(amount.replace(/\D/g, '')),
        p_ticket: ticket.trim(),
      });
      if (e || !data) throw new Error('network');
      if (data.status !== 'ok') {
        setError(VISIT_RESULT_TEXT[data.status] ?? 'No pudimos sumar los puntos.');
      } else {
        setDone(`Listo: se sumaron ${formatPoints(data.points)} puntos a ${data.name || 'el cliente'}. Ahora tiene ${formatPoints(data.balance)}.`);
        setMember(null);
        setCodeText('');
        setAmount('');
        setTicket('');
      }
    } catch {
      setError('No pudimos sumar los puntos. Revisa tu internet y vuelve a intentarlo (no se sumará doble: el ticket no se repite).');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View>
      <Text style={styles.help}>
        Para clientes que comen en la sucursal: escanea el QR de su tarjeta con la cámara del celular, o escribe su código.
      </Text>
      {done ? <Text style={styles.ok}>{done}</Text> : null}
      <TextField
        label="Código de la tarjeta"
        value={codeText}
        onChangeText={(t) => {
          setCodeText(t);
          setMember(null);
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
          <TextField label="Total del ticket ($)" value={amount} onChangeText={setAmount} keyboardType="number-pad" placeholder="Ej.: 350" />
          <TextField label="Número de ticket" value={ticket} onChangeText={setTicket} autoCorrect={false} placeholder="Ej.: A-1024" />
          <Button label="Sumar puntos" onPress={add} disabled={busy} />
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
  bal: { fontSize: font.small, color: colors.textSoft, marginTop: space.xs },
});
