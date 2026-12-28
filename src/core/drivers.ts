/** Repartidores propios: tipos, textos y validación (sin dependencias de la app, para poder probarlo). */
export type DriverVehicle = 'moto' | 'bici' | 'auto';
export type DriverGender = 'male' | 'female';

/** Lo que ve el cliente del repartidor de su pedido. */
export type DriverCard = {
  id: string;
  name: string;
  gender: DriverGender;
  phone: string;
  vehicle: DriverVehicle;
  plate?: string;
  photoPath?: string;
  rating?: number;
  ratingCount: number;
  deliveries: number;
};

export type Driver = DriverCard & {
  branchId: string;
  email?: string;
  active: boolean;
};

export type DriverRow = {
  id: string;
  branch_id: string;
  name: string;
  gender: DriverGender;
  phone: string;
  vehicle: DriverVehicle;
  plate: string | null;
  photo_path: string | null;
  email: string | null;
  active: boolean;
  rating_avg: number | string | null;
  rating_count: number;
  deliveries: number;
};

export const DRIVER_PHOTOS_BUCKET = 'driver-photos';

export const VEHICLE_LABEL: Record<DriverVehicle, string> = { moto: 'Moto', bici: 'Bici', auto: 'Auto' };
export const VEHICLES: DriverVehicle[] = ['moto', 'bici', 'auto'];

/** "Tu repartidor" o "Tu repartidora". */
export const driverTitle = (g: DriverGender) => (g === 'female' ? 'Tu repartidora' : 'Tu repartidor');
export const driverNoun = (g: DriverGender) => (g === 'female' ? 'repartidora' : 'repartidor');

export const driverPhotoUrl = (supabaseUrl: string, path: string) =>
  `${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/${DRIVER_PHOTOS_BUCKET}/${encodeURIComponent(path)}`;

export function driverFromRow(r: DriverRow): Driver {
  const rating = r.rating_avg == null ? undefined : Number(r.rating_avg);
  return {
    id: r.id,
    branchId: r.branch_id,
    name: r.name,
    gender: r.gender,
    phone: r.phone,
    vehicle: r.vehicle,
    plate: r.plate ?? undefined,
    photoPath: r.photo_path ?? undefined,
    email: r.email ?? undefined,
    active: r.active,
    rating: rating != null && Number.isFinite(rating) ? rating : undefined,
    ratingCount: r.rating_count,
    deliveries: r.deliveries,
  };
}

/** La copia del repartidor que se guarda dentro del pedido (jsonb). Devuelve undefined si viene mal formada. */
export function parseDriverCard(value: unknown): DriverCard | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const v = value as Record<string, unknown>;
  if (typeof v.id !== 'string' || typeof v.name !== 'string') return undefined;
  const rating = v.rating == null ? undefined : Number(v.rating);
  return {
    id: v.id,
    name: v.name,
    gender: v.gender === 'female' ? 'female' : 'male',
    phone: typeof v.phone === 'string' ? v.phone : '',
    vehicle: v.vehicle === 'bici' || v.vehicle === 'auto' ? v.vehicle : 'moto',
    plate: typeof v.plate === 'string' && v.plate ? v.plate : undefined,
    photoPath: typeof v.photoPath === 'string' && v.photoPath ? v.photoPath : undefined,
    rating: rating != null && Number.isFinite(rating) ? rating : undefined,
    ratingCount: Number(v.ratingCount) || 0,
    deliveries: Number(v.deliveries) || 0,
  };
}

export type DriverForm = {
  name: string;
  gender: DriverGender;
  phone: string;
  vehicle: DriverVehicle;
  plate: string;
  email: string;
};
export type DriverErrors = Partial<Record<keyof DriverForm, string>>;

export const EMPTY_DRIVER_FORM: DriverForm = { name: '', gender: 'male', phone: '', vehicle: 'moto', plate: '', email: '' };

export const driverToForm = (d: Driver): DriverForm => ({
  name: d.name,
  gender: d.gender,
  phone: d.phone,
  vehicle: d.vehicle,
  plate: d.plate ?? '',
  email: d.email ?? '',
});

export function validateDriverForm(f: DriverForm): DriverErrors {
  const e: DriverErrors = {};
  const name = f.name.trim();
  if (name.length < 2 || name.length > 60) e.name = 'Escribe el nombre (2 a 60 letras).';
  if (!/^\d{10}$/.test(f.phone.replace(/\D/g, ''))) e.phone = 'El celular debe tener 10 dígitos.';
  if (f.plate.trim().length > 20) e.plate = 'Máximo 20 caracteres.';
  const email = f.email.trim().toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) e.email = 'Ese correo no parece válido.';
  return e;
}

/** Cuántos pedidos activos lleva cada repartidor (para sugerir al que está más libre). */
export function activeLoad(orders: { driver?: { id: string }; status: string }[]): Record<string, number> {
  const load: Record<string, number> = {};
  for (const o of orders) {
    if (!o.driver || o.status === 'delivered' || o.status === 'cancelled') continue;
    load[o.driver.id] = (load[o.driver.id] ?? 0) + 1;
  }
  return load;
}

export type AssignResult = 'ok' | 'denied' | 'not_delivery' | 'invalid' | 'bad_driver';
export const assignFromRpc = (v: unknown): AssignResult =>
  v === 'ok' || v === 'not_delivery' || v === 'invalid' || v === 'bad_driver' ? v : 'denied';

export const ASSIGN_TEXT: Record<Exclude<AssignResult, 'ok'>, string> = {
  denied: 'No tienes permiso para asignar repartidores en esta sucursal.',
  not_delivery: 'Ese pedido no es a domicilio.',
  invalid: 'Ese pedido ya no admite cambiar de repartidor.',
  bad_driver: 'Ese repartidor ya no está disponible en esta sucursal.',
};

/** Lo que le toca al repartidor: tomar el pedido → salir → avisar que llegó → (código del cliente). null = no hay botón todavía. */
export type DriverStep = 'take' | 'go' | 'arrived';
export function driverNextStep(o: { status: string; driver?: { id: string }; driverArrivedAt?: string }): DriverStep | null {
  if (o.status === 'delivered' || o.status === 'cancelled') return null;
  if (!o.driver) return 'take';
  if (o.status === 'preparing') return 'go';
  if (o.status === 'on_the_way' && !o.driverArrivedAt) return 'arrived';
  return null;
}
export const DRIVER_STEP_LABEL: Record<DriverStep, string> = {
  take: 'Yo lo llevo',
  go: 'Ya lo tengo, voy en camino',
  arrived: 'Ya llegué con el cliente',
};

/** Cómo va la entrega, dicho para el repartidor. */
export function driverStatusText(o: { status: string; kitchenReadyAt?: string; driverArrivedAt?: string }): string {
  if (o.status === 'received') return 'La cocina todavía no lo empieza';
  if (o.status === 'preparing') return o.kitchenReadyAt ? 'Listo: pasa por él a la cocina' : 'La cocina lo está preparando';
  if (o.status === 'on_the_way') return o.driverArrivedAt ? 'Llegaste: pídele su código' : 'Vas en camino';
  return 'Entregado';
}

export type DriverStepResult = 'ok' | 'denied' | 'closed' | 'taken' | 'not_ready' | 'no_profile';
export const driverStepFromRpc = (v: unknown): DriverStepResult =>
  v === 'ok' || v === 'closed' || v === 'taken' || v === 'not_ready' || v === 'no_profile' ? v : 'denied';
export const DRIVER_STEP_TEXT: Record<Exclude<DriverStepResult, 'ok'>, string> = {
  denied: 'No se pudo guardar. Revisa tu internet o que tu cuenta sea de repartidor.',
  closed: 'Este pedido ya está cerrado.',
  taken: 'Otro repartidor ya tomó este pedido.',
  not_ready: 'Todavía no toca ese paso. Espera a que la cocina lo prepare.',
  no_profile: 'Falta tu alta: pídele al dueño que te registre en Dueño → Repartidores con el correo de tu cuenta.',
};
