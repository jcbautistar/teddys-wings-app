# Teddy's Wings — app de pedidos

App móvil (iOS + Android) para pedir en Teddy's Wings: menú, pickup o delivery propio, puntos y cupones.
Hecha con Expo (React Native) + TypeScript. **Versión 1.0 en construcción — sucursal Calimaya.**

## Estado actual (bloque 1)
- Registro e inicio de sesión (modo de prueba: cuentas guardadas solo en el teléfono).
- Menú completo con opciones: combos, doble carne, tamaño y salsas de alitas, aderezos, notas.
- Carrito con subtotal y puntos que ganarás.
- Puntos (1 por cada $10 de comida) con catálogo de recompensas de ejemplo.
- Cuenta, WhatsApp y llamada a la sucursal.

## Siguiente
Checkout (pickup / delivery con ubicación o dirección, cupón), pago con tarjeta dentro de la app,
estado del pedido, panel de cupones, servidor (Supabase), conexión con Loyverse, app de repartidores.

## Reglas del negocio (un solo lugar para cambiarlas)
- `src/core/config.ts` — datos de la sucursal y zona de entrega (centro 19.1793996, -99.600025; 2 km gratis, fuera solo pickup).
- `src/core/menu-data.ts` — menú y precios. Los supuestos por confirmar están marcados con `SUPUESTO`.
- `src/core/rewards.ts` — puntos por compra y catálogo de recompensas.

## Comandos
```bash
npm install
npm test            # pruebas de la lógica (menú, carrito, entrega, puntos, validaciones)
npm run typecheck
npx expo start      # desarrollo
npx expo export --platform web   # vista previa web en dist/
```

## Estructura
- `src/core` lógica pura y con pruebas (sin pantallas).
- `src/state` carrito, sesión y puntos (guardado local por ahora).
- `src/ui` tema y componentes.
- `src/app` pantallas (Expo Router).
