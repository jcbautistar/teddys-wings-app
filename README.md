# Teddy's Wings — app de pedidos

App móvil (iOS + Android) para pedir en Teddy's Wings: menú, pickup o delivery propio, puntos y cupones.
Hecha con Expo (React Native) + TypeScript. **Versión 1.0 en construcción — sucursal Calimaya.**

## Estado actual (bloques 1 y 2)
- Registro e inicio de sesión (modo de prueba: cuentas guardadas solo en el teléfono).
- Menú completo con opciones: combos, doble carne, tamaño y salsas de alitas, aderezos (snacks y alitas), notas.
- Carrito → checkout: recoger en sucursal o a domicilio (envío gratis a 2 km), ubicación por GPS o dirección escrita,
  nombre y celular, cupón, horario martes a domingo de 3:00 pm a 10:30 pm (lunes descansan).
- Pago **simulado** (aquí se conectará Mercado Pago), creación del pedido, puntos (1 por cada $10) y estado del pedido.
- Pestañas: Menú, Pedidos, Puntos, Cuenta.

## Modo de prueba (`TEST_MODE` en `src/core/config.ts`)
Pagos simulados, cupones de ejemplo (PRUEBA10, TEDDY20) y se puede pedir fuera de horario. Apagar antes de publicar.

## Siguiente
Servidor (Supabase: cuentas, pedidos, cupones del dueño, puntos), pago real con Mercado Pago, conexión con Loyverse,
app de repartidores, panel del dueño, sucursal San Francisco del Rincón.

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
