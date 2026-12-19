import { useCallback, useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { OPTION_TEMPLATES } from '@/core/menu-data';
import { newCategoryId, newProductId, productToForm, validateCategoryName, validateProductForm, menuImageUrl, type ProductErrors, type ProductForm } from '@/core/menu-db';
import { BRANCHES, SUPABASE } from '@/core/config';
import { formatMXN } from '@/core/money';
import { useMenu } from '@/state/menu';
import {
  createCategory,
  createProduct,
  deleteCategory,
  deleteProduct,
  loadMenuAdmin,
  pickAndUploadProductImage,
  removeProductImage,
  renameCategory,
  setCategoryActive,
  setProductActive,
  swapProductOrder,
  updateProduct,
  type AdminCategory,
  type AdminProduct,
  type MenuResult,
} from '@/state/menu-admin';
import { BranchMenuEditor } from '@/ui/BranchMenuEditor';
import { Button, Card, Chip, TextField } from '@/ui/components';
import { productImage } from '@/ui/product-images';
import { colors, font, radius, space } from '@/ui/theme';

const EMPTY: ProductForm = { name: '', description: '', price: '', categoryId: '' };

/** Menú (Modo equipo → Dueño → Menú): agregar, cambiar, ocultar y borrar productos y fotos. Los clientes lo ven al instante. */
export function MenuEditor() {
  const [branchId, setBranchId] = useState<string>(BRANCHES[0].id);
  const picked = BRANCHES.find((b) => b.id === branchId) ?? BRANCHES[0];
  return (
    <View>
      {BRANCHES.length > 1 ? (
        <View style={{ marginBottom: space.sm }}>
          <Text style={styles.label}>Sucursal</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {BRANCHES.map((b) => (
              <Chip key={b.id} label={b.name} selected={branchId === b.id} onPress={() => setBranchId(b.id)} />
            ))}
          </View>
        </View>
      ) : null}
      {picked.id === BRANCHES[0].id ? <BaseMenuEditor /> : <BranchMenuEditor key={picked.id} branchId={picked.id} branchName={picked.name} />}
    </View>
  );
}

function BaseMenuEditor() {
  const { refresh } = useMenu();
  const [cats, setCats] = useState<AdminCategory[]>([]);
  const [prods, setProds] = useState<AdminProduct[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [catId, setCatId] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [form, setForm] = useState<ProductForm>(EMPTY);
  const [templateId, setTemplateId] = useState('none');
  const [errors, setErrors] = useState<ProductErrors>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [newCat, setNewCat] = useState('');
  const [catName, setCatName] = useState('');
  const [confirmCat, setConfirmCat] = useState(false);

  const load = useCallback(async () => {
    const r = await loadMenuAdmin();
    if (r.ok) {
      setCats(r.categories);
      setProds(r.products);
      setCatId((cur) => (cur && r.categories.some((c) => c.id === cur) ? cur : (r.categories[0]?.id ?? null)));
    } else {
      setMsg({ ok: false, text: r.error });
    }
    setLoaded(true);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  // Después de cada cambio: recarga esta lista y avisa a la app para que el menú de los clientes se actualice ya.
  const done = async (r: MenuResult, okText: string) => {
    setMsg(r.ok ? { ok: true, text: okText } : { ok: false, text: r.error });
    if (r.ok) {
      await load();
      await refresh();
    }
    return r.ok;
  };

  const editing_ = editing && editing !== 'new' ? prods.find((p) => p.id === editing) : null;
  const category = cats.find((c) => c.id === catId) ?? null;
  const list = prods.filter((p) => p.category_id === catId).sort((a, b) => a.sort - b.sort);

  const startEdit = (p: AdminProduct | 'new') => {
    setMsg(null);
    setErrors({});
    setConfirmDelete(null);
    if (p === 'new') {
      setForm({ ...EMPTY, categoryId: catId ?? '' });
      setTemplateId('none');
      setEditing('new');
    } else {
      setForm(productToForm({ name: p.name, description: p.description, basePrice: p.base_price, categoryId: p.category_id }));
      setEditing(p.id);
    }
  };

  const save = async () => {
    const e = validateProductForm(form, { allowZero: !!editing_ && Array.isArray(editing_.option_groups) && editing_.option_groups.length > 0 });
    setErrors(e);
    if (Object.keys(e).length > 0) return;
    const fields = { name: form.name, description: form.description, price: Number(form.price.replace(/\D/g, '')), categoryId: form.categoryId };
    setBusy(true);
    if (editing === 'new') {
      const id = newProductId(form.name, prods.map((p) => p.id));
      const sort = Math.max(0, ...prods.filter((p) => p.category_id === form.categoryId).map((p) => p.sort)) + 10;
      const groups = (OPTION_TEMPLATES.find((t) => t.id === templateId) ?? OPTION_TEMPLATES[0]).build();
      const ok = await done(await createProduct(id, fields, groups, sort), 'Producto agregado. Ya lo ven los clientes. Puedes ponerle una foto.');
      if (ok) {
        setCatId(form.categoryId);
        setEditing(id); // se queda abierto para poder subir la foto
      }
    } else if (editing) {
      const ok = await done(await updateProduct(editing, fields), 'Cambios guardados. Ya los ven los clientes.');
      if (ok) setEditing(null);
    }
    setBusy(false);
  };

  const photo = async (p: AdminProduct) => {
    setBusy(true);
    const res = await pickAndUploadProductImage(p.id, p.image_path);
    if (!('cancelled' in res && res.cancelled)) await done(res, 'Foto guardada.');
    setBusy(false);
  };

  const move = async (p: AdminProduct, dir: -1 | 1) => {
    const i = list.findIndex((x) => x.id === p.id);
    const other = list[i + dir];
    if (!other) return;
    setBusy(true);
    await done(await swapProductOrder({ id: p.id, sort: p.sort }, { id: other.id, sort: other.sort }), 'Orden actualizado.');
    setBusy(false);
  };

  const thumb = (p: AdminProduct) => productImage(p.id, p.image_path ? menuImageUrl(SUPABASE.url, p.image_path) : undefined);

  const addCategory = async () => {
    const problem = validateCategoryName(newCat);
    if (problem) {
      setMsg({ ok: false, text: problem });
      return;
    }
    setBusy(true);
    const id = newCategoryId(newCat, cats.map((c) => c.id));
    const ok = await done(await createCategory(id, newCat, Math.max(0, ...cats.map((c) => c.sort)) + 10), 'Categoría creada.');
    if (ok) {
      setNewCat('');
      setCatId(id);
    }
    setBusy(false);
  };

  return (
    <View>
      <Text style={styles.msg}>
        Aquí cambias el menú que ven tus clientes: precios, nombres, fotos, y agregas o quitas productos. Se actualiza al instante en todos los teléfonos.
      </Text>
      {!loaded ? <Text style={styles.sub}>Cargando…</Text> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: space.sm }}>
        {cats.map((c) => (
          <Chip key={c.id} label={c.active ? c.name : `${c.name} (oculta)`} selected={catId === c.id} onPress={() => { setCatId(c.id); setEditing(null); setConfirmCat(false); setCatName(''); }} />
        ))}
      </View>

      {category ? (
        <Card>
          <Text style={styles.name}>{category.name}</Text>
          <TextField label="Cambiar el nombre de la categoría" value={catName} onChangeText={setCatName} placeholder={category.name} />
          <View style={styles.actions}>
            {catName.trim() && catName.trim() !== category.name ? (
              <Button
                label="Guardar nombre"
                variant="ghost"
                disabled={busy}
                onPress={async () => {
                  const problem = validateCategoryName(catName);
                  if (problem) return setMsg({ ok: false, text: problem });
                  setBusy(true);
                  if (await done(await renameCategory(category.id, catName), 'Nombre guardado.')) setCatName('');
                  setBusy(false);
                }}
              />
            ) : null}
            <Button
              label={category.active ? 'Ocultar categoría' : 'Mostrar categoría'}
              variant="ghost"
              disabled={busy}
              onPress={async () => {
                setBusy(true);
                await done(await setCategoryActive(category.id, !category.active), category.active ? 'Categoría oculta para los clientes.' : 'Categoría visible.');
                setBusy(false);
              }}
            />
            {list.length === 0 ? (
              <Button
                label={confirmCat ? 'Toca otra vez para borrar' : 'Borrar categoría'}
                variant="ghost"
                disabled={busy}
                onPress={async () => {
                  if (!confirmCat) return setConfirmCat(true);
                  setBusy(true);
                  await done(await deleteCategory(category.id), 'Categoría borrada.');
                  setConfirmCat(false);
                  setBusy(false);
                }}
              />
            ) : null}
          </View>
        </Card>
      ) : null}

      <Text style={[styles.label, { marginTop: space.md }]}>Productos de esta categoría</Text>
      {loaded && list.length === 0 ? <Text style={styles.sub}>Todavía no hay productos aquí.</Text> : null}
      {list.map((p, i) => (
        <Card key={p.id}>
          <View style={styles.row}>
            {thumb(p) ? <Image source={thumb(p)} style={styles.thumb} resizeMode="contain" /> : <View style={[styles.thumb, styles.thumbEmpty]}><Text style={{ fontSize: 24 }}>🍗</Text></View>}
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{p.name}</Text>
              <Text style={styles.sub}>
                {p.base_price > 0 ? formatMXN(p.base_price) : 'Precio según sus opciones (tamaño)'}
                {p.active ? '' : ' · OCULTO para los clientes'}
              </Text>
            </View>
          </View>
          <View style={styles.actions}>
            <Button label="Editar" variant="ghost" disabled={busy} onPress={() => startEdit(p)} />
            <Button
              label={p.active ? 'Ocultar' : 'Mostrar'}
              variant="ghost"
              disabled={busy}
              onPress={async () => {
                setBusy(true);
                await done(await setProductActive(p.id, !p.active), p.active ? 'Oculto: los clientes ya no lo ven.' : 'Visible para los clientes.');
                setBusy(false);
              }}
            />
            <Button label="↑" variant="ghost" disabled={busy || i === 0} onPress={() => void move(p, -1)} />
            <Button label="↓" variant="ghost" disabled={busy || i === list.length - 1} onPress={() => void move(p, 1)} />
          </View>
          {editing === p.id ? (
            <ProductFormView
              form={form}
              setForm={setForm}
              errors={errors}
              cats={cats}
              busy={busy}
              onSave={save}
              onCancel={() => setEditing(null)}
              photoArea={
                <View>
                  <Text style={styles.label}>Foto</Text>
                  {thumb(p) ? <Image source={thumb(p)} style={styles.photoPreview} resizeMode="contain" /> : <Text style={styles.sub}>Sin foto propia.</Text>}
                  <View style={styles.actions}>
                    <Button label={p.image_path ? 'Cambiar foto' : 'Subir foto'} variant="ghost" disabled={busy} onPress={() => void photo(p)} />
                    {p.image_path ? (
                      <Button
                        label="Quitar mi foto"
                        variant="ghost"
                        disabled={busy}
                        onPress={async () => {
                          setBusy(true);
                          await done(await removeProductImage(p.id, p.image_path!), 'Foto quitada.');
                          setBusy(false);
                        }}
                      />
                    ) : null}
                  </View>
                </View>
              }
              extra={
                <Button
                  label={confirmDelete === p.id ? 'Toca otra vez para BORRAR' : 'Borrar producto'}
                  variant="ghost"
                  disabled={busy}
                  onPress={async () => {
                    if (confirmDelete !== p.id) return setConfirmDelete(p.id);
                    setBusy(true);
                    if (await done(await deleteProduct(p.id, p.image_path), 'Producto borrado.')) setEditing(null);
                    setConfirmDelete(null);
                    setBusy(false);
                  }}
                />
              }
            />
          ) : null}
        </Card>
      ))}

      {editing === 'new' ? (
        <Card>
          <Text style={styles.formTitle}>Producto nuevo</Text>
          <ProductFormView form={form} setForm={setForm} errors={errors} cats={cats} busy={busy} onSave={save} onCancel={() => setEditing(null)} saveLabel="Agregar al menú"
            photoArea={
              <View>
                <Text style={styles.label}>Tipo de producto</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                  {OPTION_TEMPLATES.map((t) => (
                    <Chip key={t.id} label={t.label} selected={templateId === t.id} onPress={() => setTemplateId(t.id)} />
                  ))}
                </View>
                <Text style={styles.sub}>{OPTION_TEMPLATES.find((t) => t.id === templateId)?.help}</Text>
                <Text style={styles.sub}>La foto la agregas después de guardarlo.</Text>
              </View>
            }
          />
        </Card>
      ) : editing_ ? null : (
        <Button label="+ Agregar producto" onPress={() => startEdit('new')} disabled={busy || cats.length === 0} />
      )}

      <Text style={[styles.msg, { color: msg?.ok ? colors.success : colors.danger, marginTop: space.md }]}>{msg?.text ?? ''}</Text>

      <Card>
        <Text style={styles.formTitle}>Nueva categoría</Text>
        <TextField label="Nombre" value={newCat} onChangeText={setNewCat} placeholder="Ej.: Ensaladas" />
        <Button label="Crear categoría" variant="ghost" onPress={addCategory} disabled={busy} />
      </Card>
      <Text style={styles.sub}>
        Las opciones de los productos que ya existían (tamaños, salsas, combos) no se cambian desde aquí. Un producto que borres no afecta los pedidos ya hechos.
      </Text>
    </View>
  );
}

function ProductFormView(props: {
  form: ProductForm;
  setForm: (f: ProductForm) => void;
  errors: ProductErrors;
  cats: AdminCategory[];
  busy: boolean;
  onSave: () => void;
  onCancel: () => void;
  saveLabel?: string;
  photoArea?: React.ReactNode;
  extra?: React.ReactNode;
}) {
  const { form, setForm, errors, cats, busy } = props;
  return (
    <View style={{ marginTop: space.md }}>
      <TextField label="Nombre" value={form.name} onChangeText={(v) => setForm({ ...form, name: v })} error={errors.name} />
      <TextField label="Descripción (opcional)" value={form.description} onChangeText={(v) => setForm({ ...form, description: v })} error={errors.description} multiline />
      <TextField label="Precio ($)" value={form.price} onChangeText={(v) => setForm({ ...form, price: v })} keyboardType="number-pad" error={errors.price} />
      <Text style={styles.label}>Categoría</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {cats.map((c) => (
          <Chip key={c.id} label={c.name} selected={form.categoryId === c.id} onPress={() => setForm({ ...form, categoryId: c.id })} />
        ))}
      </View>
      {errors.categoryId ? <Text style={[styles.sub, { color: colors.danger }]}>{errors.categoryId}</Text> : null}
      {props.photoArea}
      <View style={styles.actions}>
        <Button label={busy ? 'Guardando…' : (props.saveLabel ?? 'Guardar cambios')} onPress={props.onSave} disabled={busy} />
        <Button label="Cancelar" variant="ghost" onPress={props.onCancel} disabled={busy} />
      </View>
      {props.extra}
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
  formTitle: { fontSize: font.h3, fontWeight: '800', color: colors.brown, marginBottom: space.md },
  label: { fontSize: font.small + 1, fontWeight: '700', color: colors.brown, marginBottom: space.xs, marginTop: space.sm },
  photoPreview: { width: 140, height: 140, borderRadius: radius.md, backgroundColor: colors.cream, marginVertical: space.sm },
  msg: { fontSize: font.body - 1, fontWeight: '700', marginBottom: space.md },
});
