import { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { SUPABASE } from '@/core/config';
import { applyOverrides, buildOverridePatch, menuImageUrl, pricedChoices, validateOverrideInput, type OverrideRow } from '@/core/menu-db';
import { formatMXN } from '@/core/money';
import { useMenu } from '@/state/menu';
import { clearOverride, loadMenuAdmin, loadOverrides, saveOverride, type AdminCategory, type AdminProduct, type MenuResult } from '@/state/menu-admin';
import { Button, Card, Chip, TextField } from '@/ui/components';
import { productImage } from '@/ui/product-images';
import { colors, font, radius, space } from '@/ui/theme';


/**
 * Menú de una sucursal que no es la base: aquí se cambian SOLO los precios, el nombre o la descripción y si se vende o no en esa sucursal.
 * Lo que no se toca queda igual que en el menú base (Calimaya). Agregar productos nuevos, fotos y orden se hacen en el menú base.
 */
export function BranchMenuEditor({ branchId, branchName }: { branchId: string; branchName: string }) {
  const { refresh } = useMenu();
  const [cats, setCats] = useState<AdminCategory[]>([]);
  const [prods, setProds] = useState<AdminProduct[]>([]);
  const [overrides, setOverrides] = useState<OverrideRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [catId, setCatId] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [price, setPrice] = useState('');
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [active, setActive] = useState(true);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const [m, o] = await Promise.all([loadMenuAdmin(), loadOverrides(branchId)]);
    if (m.ok && o.ok) {
      setCats(m.categories);
      setProds(m.products);
      setOverrides(o.rows);
      setCatId((cur) => (cur && m.categories.some((c) => c.id === cur) ? cur : (m.categories[0]?.id ?? null)));
    } else {
      setMsg({ ok: false, text: !m.ok ? m.error : !o.ok ? o.error : 'No se pudo cargar.' });
    }
    setLoaded(true);
  }, [branchId]);
  useEffect(() => {
    void load();
  }, [load]);

  const effective = useMemo(() => applyOverrides(prods, overrides, branchId), [prods, overrides, branchId]);
  const effById = useMemo(() => new Map(effective.map((p) => [p.id, p])), [effective]);
  const overById = useMemo(() => new Map(overrides.map((o) => [o.product_id, o])), [overrides]);
  const list = prods.filter((p) => p.category_id === catId).sort((a, b) => a.sort - b.sort);

  const done = async (r: MenuResult, okText: string) => {
    setMsg(r.ok ? { ok: true, text: okText } : { ok: false, text: r.error });
    if (r.ok) {
      await load();
      await refresh();
    }
    return r.ok;
  };

  const startEdit = (base: AdminProduct) => {
    const eff = effById.get(base.id) ?? base;
    setMsg(null);
    setEditing(base.id);
    setPrice(String(eff.base_price));
    setName(eff.name);
    setDesc(eff.description ?? '');
    setActive(eff.active);
    setChoices(Object.fromEntries(pricedChoices(eff.option_groups).map((c) => [c.key, String(c.price)])));
  };

  const save = async (base: AdminProduct) => {
    const hasOptions = Array.isArray(base.option_groups) && base.option_groups.length > 0;
    const problem = validateOverrideInput(price, choices, { allowZero: hasOptions });
    if (problem) return setMsg({ ok: false, text: problem });
    if (name.trim().length < 2) return setMsg({ ok: false, text: 'Escribe el nombre del producto.' });
    // Las opciones se comparan contra el menú base: lo que quede igual no se guarda como diferencia.
    const patch = buildOverridePatch(base, {
      active,
      price: Number(price.replace(/\D/g, '')),
      name,
      description: desc,
      choicePrices: Object.fromEntries(Object.entries(choices).map(([k, v]) => [k, Number(v.replace(/\D/g, ''))])),
    });
    setBusy(true);
    if (await done(await saveOverride(branchId, base.id, patch), `Guardado para ${branchName}.`)) setEditing(null);
    setBusy(false);
  };

  const thumb = (p: AdminProduct) => productImage(p.id, p.image_path ? menuImageUrl(SUPABASE.url, p.image_path) : undefined);

  return (
    <View>
      <Text style={styles.msg}>
        Menú de {branchName}. Aquí cambias los precios y qué se vende en esta sucursal. Lo que no cambies queda igual que en Calimaya. Los productos
        nuevos, las fotos y el orden se cambian en el menú de Calimaya.
      </Text>
      {!loaded ? <Text style={styles.sub}>Cargando…</Text> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: space.sm }}>
        {cats.map((c) => (
          <Chip key={c.id} label={c.name} selected={catId === c.id} onPress={() => { setCatId(c.id); setEditing(null); }} />
        ))}
      </View>
      {list.map((base) => {
        const eff = effById.get(base.id) ?? base;
        const o = overById.get(base.id);
        const sells = eff.active;
        return (
          <Card key={base.id}>
            <View style={styles.row}>
              {thumb(base) ? <Image source={thumb(base)} style={styles.thumb} resizeMode="contain" /> : <View style={[styles.thumb, styles.thumbEmpty]}><Text style={{ fontSize: 24 }}>🍗</Text></View>}
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{eff.name}</Text>
                <Text style={styles.sub}>
                  {eff.base_price > 0 ? formatMXN(eff.base_price) : 'Precio según sus opciones (tamaño)'}
                  {sells ? '' : ' · NO se vende en esta sucursal'}
                  {o ? ' · con cambios' : ''}
                </Text>
              </View>
            </View>
            <View style={styles.actions}>
              <Button label="Editar precios" variant="ghost" disabled={busy} onPress={() => startEdit(base)} />
              {o ? (
                <Button
                  label="Igual que Calimaya"
                  variant="ghost"
                  disabled={busy}
                  onPress={async () => {
                    setBusy(true);
                    await done(await clearOverride(branchId, base.id), 'Listo: queda igual que en Calimaya.');
                    setBusy(false);
                  }}
                />
              ) : null}
            </View>
            {editing === base.id ? (
              <View style={{ marginTop: space.md }}>
                <TextField label="Precio ($)" value={price} onChangeText={setPrice} keyboardType="number-pad" />
                {Object.keys(choices).length > 0 ? <Text style={styles.label}>Precios de las opciones</Text> : null}
                {pricedChoices(eff.option_groups).map((c) => (
                  <TextField
                    key={c.key}
                    label={`${c.group}: ${c.label} ($)`}
                    value={choices[c.key] ?? ''}
                    onChangeText={(v) => setChoices({ ...choices, [c.key]: v })}
                    keyboardType="number-pad"
                  />
                ))}
                <TextField label="Nombre en esta sucursal" value={name} onChangeText={setName} />
                <TextField label="Descripción en esta sucursal" value={desc} onChangeText={setDesc} multiline />
                <Text style={styles.label}>¿Se vende aquí?</Text>
                <View style={{ flexDirection: 'row' }}>
                  <Chip label="Sí" selected={active} onPress={() => setActive(true)} />
                  <Chip label="No" selected={!active} onPress={() => setActive(false)} />
                </View>
                <View style={styles.actions}>
                  <Button label={busy ? 'Guardando…' : 'Guardar'} onPress={() => void save(base)} disabled={busy} />
                  <Button label="Cancelar" variant="ghost" onPress={() => setEditing(null)} disabled={busy} />
                </View>
              </View>
            ) : null}
          </Card>
        );
      })}
      <Text style={[styles.msg, { color: msg?.ok ? colors.success : colors.danger, marginTop: space.md }]}>{msg?.text ?? ''}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  thumb: { width: 56, height: 56, borderRadius: radius.md, marginRight: space.md, backgroundColor: colors.cream },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: font.h3, fontWeight: '800', color: colors.brown },
  sub: { fontSize: font.small + 1, color: colors.textSoft, marginTop: 2, lineHeight: 20 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', marginTop: space.md },
  label: { fontSize: font.small + 1, fontWeight: '700', color: colors.brown, marginBottom: space.xs, marginTop: space.sm },
  msg: { fontSize: font.body - 1, fontWeight: '700', marginBottom: space.md },
});
