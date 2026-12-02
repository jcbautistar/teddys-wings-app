-- Puntos "en miles": ahora se ganan 10 puntos por cada $10 (1 punto por peso) y el catálogo de recompensas
-- subió ×10 para conservar el mismo valor (≈6 % de lo que gastas). Los saldos que ya existían se multiplican
-- por 10 para que nadie pierda valor.
--
-- OJO: correr UNA sola vez. Las reglas no están en la base de datos: la función create-order calcula los
-- puntos de cada pedido y el catálogo viaja en la orden (orders.reward), así que esto solo reescala el historial.

update public.points_ledger set delta = delta * 10;

update public.orders
set points_earned = points_earned * 10,
    reward = case
      when reward is null then null
      else jsonb_set(reward, '{points}', to_jsonb(((reward->>'points')::int) * 10))
    end;
