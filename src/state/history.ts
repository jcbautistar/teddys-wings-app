import { cleanSearch, dayRange, type HistoryOrder } from '@/core/history';
import { orderFromRow, type OrderRow } from '@/core/server-orders';

import { supabase } from './supabase';

const PAID = ['paid', 'on_delivery'];
const toHistory = (rows: unknown[]): HistoryOrder[] => rows.map((r) => ({ ...orderFromRow(r as OrderRow), customerId: (r as OrderRow).customer_id }));

/** null = no se pudo cargar. La base solo le da estos pedidos al dueño (y al equipo de esa sucursal). */
export async function loadDay(branchId: string, day: number, offsetHours: number): Promise<HistoryOrder[] | null> {
  try {
    const { from, to } = dayRange(day, offsetHours);
    const { data, error } = await supabase
      .from('orders').select('*').eq('branch_id', branchId).in('payment_state', PAID)
      .gte('created_at', from).lt('created_at', to).order('created_at', { ascending: false }).limit(500);
    return error || !data ? null : toHistory(data);
  } catch {
    return null;
  }
}

/** Busca por nombre o celular en todos los días de la sucursal. */
export async function searchOrders(branchId: string, query: string): Promise<HistoryOrder[] | null> {
  const q = cleanSearch(query);
  if (q.length < 2) return [];
  try {
    const { data, error } = await supabase
      .from('orders').select('*').eq('branch_id', branchId).in('payment_state', PAID)
      .or(`contact_name.ilike.%${q}%,contact_phone.ilike.%${q.replace(/ /g, '')}%`).order('created_at', { ascending: false }).limit(200);
    return error || !data ? null : toHistory(data);
  } catch {
    return null;
  }
}

/** Todo lo que ha pedido un cliente, en cualquiera de las sucursales. */
export async function loadCustomer(customerId: string): Promise<HistoryOrder[] | null> {
  try {
    const { data, error } = await supabase
      .from('orders').select('*').eq('customer_id', customerId).in('payment_state', PAID).order('created_at', { ascending: false }).limit(500);
    return error || !data ? null : toHistory(data);
  } catch {
    return null;
  }
}
