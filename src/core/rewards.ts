import { ADEREZO_NAMES, FRESH_NAMES, SODA_NAMES } from './menu-data';
import type { LedgerEntry, Reward } from './types';

/**
 * Reglas iniciales del programa de puntos. Son valores de partida: se ajustan
 * en un solo lugar (aquí) y luego desde el panel del dueño.
 */
export const REWARDS_CONFIG = {
  /** Puntos por cada $1 de comida (sin envío): 1 por peso = 10 puntos por cada $10. */
  pointsPerPeso: 1,
};

/** Catálogo inicial (el dueño lo definirá/ajustará después). */
export const REWARD_CATALOG: Reward[] = [
  { id: 'aderezo', name: 'Aderezo extra', points: 250, value: 15, choiceLabel: 'Elige tu aderezo', choices: ADEREZO_NAMES },
  { id: 'refresco', name: 'Refresco 355 ml', points: 600, value: 38, choiceLabel: 'Elige tu refresco', choices: SODA_NAMES },
  { id: 'fresh', name: 'Bebida fresh 470 ml', points: 750, value: 45, choiceLabel: 'Elige tu bebida', choices: FRESH_NAMES },
  { id: 'papas', name: 'Papas a la francesa 200 g', points: 900, value: 55 },
  { id: 'tiramisu', name: 'Tiramisú', points: 1100, value: 69 },
  { id: 'teddy-burger', name: 'Teddy Burger', points: 1300, value: 79 },
];

/** Puntos que gana un pedido según su subtotal de alimentos. */
export function pointsForSubtotal(subtotal: number, pointsPerPeso = REWARDS_CONFIG.pointsPerPeso): number {
  if (subtotal <= 0 || pointsPerPeso <= 0) return 0;
  return Math.floor(subtotal * pointsPerPeso);
}

/** Puntos con comas para que se lean fácil: 1300 → "1,300". */
export function formatPoints(points: number): string {
  const sign = points < 0 ? '-' : '';
  return `${sign}${Math.abs(Math.round(points)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
}

export function pointsBalance(ledger: LedgerEntry[]): number {
  return ledger.reduce((sum, e) => sum + e.delta, 0);
}

export function canRedeem(balance: number, reward: Reward): boolean {
  return balance >= reward.points;
}

export const getReward = (id: string): Reward | undefined => REWARD_CATALOG.find((r) => r.id === id);

/** Una recompensa elegida en la app que se descontará hasta que el pedido se pague. */
export type PendingReward = { rewardId: string; choice?: string };

/** ¿La recompensa está completa? (si pide elegir opción, debe traerla) */
export function isRewardReady(reward: Reward, choice?: string): boolean {
  return !reward.choices || (!!choice && reward.choices.includes(choice));
}

/** Descuenta una recompensa. Lanza error si no alcanzan los puntos. */
export function redeem(
  ledger: LedgerEntry[],
  reward: Reward,
  now: Date = new Date(),
  orderId?: string,
): LedgerEntry[] {
  if (!canRedeem(pointsBalance(ledger), reward)) {
    throw new Error('Puntos insuficientes');
  }
  const entry: LedgerEntry = {
    id: `${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    at: now.toISOString(),
    delta: -reward.points,
    reason: 'redeem',
    orderId,
    note: `Canje: ${reward.name}`,
  };
  return [entry, ...ledger];
}
