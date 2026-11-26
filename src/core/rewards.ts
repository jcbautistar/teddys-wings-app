import type { LedgerEntry, Reward } from './types';

/**
 * Reglas iniciales del programa de puntos. Son valores de partida: se ajustan
 * en un solo lugar (aquí) y luego desde el panel del dueño.
 */
export const REWARDS_CONFIG = {
  /** 1 punto por cada $10 del subtotal de alimentos (sin envío). */
  pesosPerPoint: 10,
};

export const REWARD_CATALOG: Reward[] = [
  { id: 'aderezo', name: 'Aderezo extra', points: 25, value: 15 },
  { id: 'refresco', name: 'Refresco 355 ml', points: 60, value: 38 },
  { id: 'fresh', name: 'Bebida fresh 470 ml', points: 75, value: 45 },
  { id: 'papas', name: 'Papas a la francesa 200 g', points: 90, value: 55 },
  { id: 'tiramisu', name: 'Tiramisú', points: 110, value: 69 },
  { id: 'teddy-burger', name: 'Teddy Burger', points: 130, value: 79 },
];

/** Puntos que gana un pedido según su subtotal de alimentos. */
export function pointsForSubtotal(subtotal: number, pesosPerPoint = REWARDS_CONFIG.pesosPerPoint): number {
  if (subtotal <= 0 || pesosPerPoint <= 0) return 0;
  return Math.floor(subtotal / pesosPerPoint);
}

export function pointsBalance(ledger: LedgerEntry[]): number {
  return ledger.reduce((sum, e) => sum + e.delta, 0);
}

export function canRedeem(balance: number, reward: Reward): boolean {
  return balance >= reward.points;
}

/** Descuenta una recompensa. Lanza error si no alcanzan los puntos. */
export function redeem(ledger: LedgerEntry[], reward: Reward, now: Date = new Date()): LedgerEntry[] {
  if (!canRedeem(pointsBalance(ledger), reward)) {
    throw new Error('Puntos insuficientes');
  }
  const entry: LedgerEntry = {
    id: `${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    at: now.toISOString(),
    delta: -reward.points,
    reason: 'redeem',
    note: reward.name,
  };
  return [entry, ...ledger];
}
