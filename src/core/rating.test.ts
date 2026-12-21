import { describe, expect, it } from 'vitest';

import { asksGoogleReview, average, cleanFeedback, ratableItems, validateFeedback } from './rating';

const line = (name: string, isReward = false) => ({ name, details: [], quantity: 1, unitPrice: 10, isReward });

describe('calificaciones', () => {
  it('pide estrellas del pedido', () => {
    expect(validateFeedback({ orderRating: 0, items: [] }, 'pickup')).not.toBeNull();
    expect(validateFeedback({ orderRating: 5, items: [] }, 'pickup')).toBeNull();
  });
  it('valida la calificación del repartidor solo si viene', () => {
    expect(validateFeedback({ orderRating: 4, items: [] }, 'delivery')).toBeNull();
    expect(validateFeedback({ orderRating: 4, driverRating: 9, items: [] }, 'delivery')).not.toBeNull();
  });
  it('comentario largo se rechaza y se recorta al enviar', () => {
    const long = 'a'.repeat(600);
    expect(validateFeedback({ orderRating: 4, comment: long, items: [] }, 'pickup')).not.toBeNull();
    expect(cleanFeedback({ orderRating: 4, comment: long, items: [] }, 'pickup').p_comment).toHaveLength(500);
  });
  it('en recoger no se manda calificación de repartidor', () => {
    expect(cleanFeedback({ orderRating: 5, driverRating: 5, items: [] }, 'pickup').p_driver_rating).toBeNull();
    expect(cleanFeedback({ orderRating: 5, driverRating: 4, items: [] }, 'delivery').p_driver_rating).toBe(4);
  });
  it('productos: sin recompensa ni repetidos', () => {
    expect(ratableItems({ lines: [line('Teddy Burger'), line('Teddy Burger'), line('Papas', true)] })).toEqual(['Teddy Burger']);
  });
  it('promedio', () => {
    expect(average([5, 4, null, undefined])).toBe(4.5);
    expect(average([])).toBeNull();
  });
});

describe('etiquetas del repartidor y Google', () => {
  it('solo deja etiquetas conocidas y solo en domicilio con calificación', () => {
    const f = { orderRating: 5, driverRating: 5, items: [], driverTags: ['fast', 'raro', 'kind'] };
    expect(cleanFeedback(f, 'delivery').p_driver_tags).toEqual(['fast', 'kind']);
    expect(cleanFeedback(f, 'pickup').p_driver_tags).toEqual([]);
    expect(cleanFeedback({ ...f, driverRating: undefined }, 'delivery').p_driver_tags).toEqual([]);
  });
  it('Google solo con 4 o 5 estrellas', () => {
    expect([1, 2, 3, 4, 5].map(asksGoogleReview)).toEqual([false, false, false, true, true]);
  });
});
