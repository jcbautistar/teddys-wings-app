/**
 * Entrada a fraccionamientos y privadas con caseta (en Calimaya son ~80 % de los
 * pedidos a domicilio). Lo que el cliente indique aquí lo verá el repartidor, para
 * no perder tiempo en la caseta.
 */

export type AccessMethod = 'meet_at_gate' | 'qr_pass' | 'guard_calls';

export type AccessInfo = {
  /** Nombre del fraccionamiento o privada. */
  community: string;
  method: AccessMethod;
  /** Captura de pantalla del pase / QR de acceso (opcional). */
  passUri?: string;
  /** Casa o torre, instrucciones para la caseta… */
  notes?: string;
};

export const ACCESS_METHODS: { id: AccessMethod; title: string; subtitle: string }[] = [
  {
    id: 'meet_at_gate',
    title: 'Salgo a la entrada por mi pedido',
    subtitle: 'Lo más rápido: el repartidor no tiene que entrar.',
  },
  {
    id: 'qr_pass',
    title: 'Les mando mi pase de acceso (QR)',
    subtitle: 'Adjunta la captura ahora o cuando el repartidor vaya en camino.',
  },
  {
    id: 'guard_calls',
    title: 'Que la caseta me llame',
    subtitle: 'El repartidor avisa en la caseta y te llaman a tu celular.',
  },
];

export function accessMethodLabel(method: AccessMethod): string {
  return ACCESS_METHODS.find((m) => m.id === method)?.title ?? method;
}

export type AccessErrors = Partial<Record<'community', string>>;

export function validateAccess(access: Pick<AccessInfo, 'community'> | null): AccessErrors {
  const e: AccessErrors = {};
  if (access && access.community.trim().length < 2) e.community = 'Escribe el nombre de tu fraccionamiento.';
  return e;
}

/** Quita espacios sobrantes y descarta lo vacío. */
export function cleanAccess(access: AccessInfo): AccessInfo {
  return {
    community: access.community.trim(),
    method: access.method,
    passUri: access.method === 'qr_pass' ? access.passUri : undefined,
    notes: access.notes?.trim() || undefined,
  };
}
