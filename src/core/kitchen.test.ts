import { describe, expect, it } from 'vitest';

import { ageLevel, ageMinutes, formatAge, kitchenActionLabel, kitchenBoard } from './kitchen';
import { ALERT_REPEAT_MS, awaitingAccept, staffSeesKitchen } from './new-orders';

const NOW = Date.parse('2026-12-02T22:00:00Z');
const ago = (min: number) => new Date(NOW - min * 60000).toISOString();
const o = (id: string, status: string, min: number, mode = 'pickup') => ({ id, status, mode, createdAt: ago(min) }) as never as {
  id: string;
  status: 'received';
  mode: 'pickup';
  createdAt: string;
};

describe('tiempo de espera de un pedido', () => {
  it('cuenta minutos completos desde que entró', () => {
    expect(ageMinutes(ago(0), NOW)).toBe(0);
    expect(ageMinutes(new Date(NOW - 59_000).toISOString(), NOW)).toBe(0);
    expect(ageMinutes(ago(7), NOW)).toBe(7);
    expect(ageMinutes(ago(125), NOW)).toBe(125);
  });

  it('nunca da negativo ni truena con una fecha dañada', () => {
    expect(ageMinutes(new Date(NOW + 5 * 60000).toISOString(), NOW)).toBe(0);
    expect(ageMinutes('no es fecha', NOW)).toBe(0);
  });

  it('cambia de color a los 10 y a los 20 minutos', () => {
    expect(ageLevel(0)).toBe('ok');
    expect(ageLevel(9)).toBe('ok');
    expect(ageLevel(10)).toBe('warn');
    expect(ageLevel(19)).toBe('warn');
    expect(ageLevel(20)).toBe('late');
    expect(ageLevel(90)).toBe('late');
  });

  it('se escribe corto y claro', () => {
    expect(formatAge(0)).toBe('0 min');
    expect(formatAge(45)).toBe('45 min');
    expect(formatAge(60)).toBe('1 h 00 min');
    expect(formatAge(65)).toBe('1 h 05 min');
    expect(formatAge(130)).toBe('2 h 10 min');
  });
});

describe('zonas de la pantalla de cocina', () => {
  it('reparte por estado y ordena del más viejo al más nuevo', () => {
    const board = kitchenBoard([
      o('c', 'received', 2),
      o('a', 'received', 9),
      o('p2', 'preparing', 5),
      o('p1', 'preparing', 14),
      o('r', 'ready', 20),
      o('w', 'on_the_way', 3),
    ]);
    expect(board.fresh.map((x) => x.id)).toEqual(['a', 'c']);
    expect(board.cooking.map((x) => x.id)).toEqual(['p1', 'p2']);
    expect(board.out.map((x) => x.id)).toEqual(['r', 'w']);
  });

  it('con una lista vacía todo queda vacío', () => {
    expect(kitchenBoard([])).toEqual({ fresh: [], cooking: [], out: [] });
  });

  it('ignora entregados y cancelados', () => {
    const board = kitchenBoard([o('d', 'delivered', 30), o('x', 'cancelled', 30)]);
    expect(board).toEqual({ fresh: [], cooking: [], out: [] });
  });
});

describe('botón grande de la tarjeta', () => {
  it('acepta, luego marca listo según sea recoger o domicilio', () => {
    expect(kitchenActionLabel({ status: 'received', mode: 'pickup' })).toBe('Aceptar y empezar a preparar');
    expect(kitchenActionLabel({ status: 'received', mode: 'delivery' })).toBe('Aceptar y empezar a preparar');
    expect(kitchenActionLabel({ status: 'preparing', mode: 'pickup' })).toBe('Listo para recoger');
    expect(kitchenActionLabel({ status: 'preparing', mode: 'delivery' })).toBe('Listo para el repartidor');
    expect(kitchenActionLabel({ status: 'preparing', mode: 'delivery', kitchenReadyAt: '2026-12-27T00:00:00Z' })).toBeNull();
  });

  it('cuando ya salió de la cocina no hay botón', () => {
    expect(kitchenActionLabel({ status: 'ready', mode: 'pickup' })).toBeNull();
    expect(kitchenActionLabel({ status: 'on_the_way', mode: 'delivery' })).toBeNull();
  });
});

describe('aviso repetido', () => {
  it('cuenta solo los pedidos sin aceptar', () => {
    expect(awaitingAccept([])).toBe(0);
    expect(awaitingAccept([o('a', 'received', 1), o('b', 'preparing', 1), o('c', 'received', 3)])).toBe(2);
    expect(awaitingAccept([o('b', 'preparing', 1), o('r', 'ready', 1)])).toBe(0);
  });

  it('se repite cada 20 segundos', () => {
    expect(ALERT_REPEAT_MS).toBe(20_000);
  });

  it('la pantalla de cocina es para dueño, encargado y cocina; no para repartidor', () => {
    expect(staffSeesKitchen('owner')).toBe(true);
    expect(staffSeesKitchen('manager')).toBe(true);
    expect(staffSeesKitchen('kitchen')).toBe(true);
    expect(staffSeesKitchen('driver')).toBe(false);
  });
});
