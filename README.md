# Teddy's Wings — app de pedidos

App móvil (iOS + Android) para pedir en Teddy's Wings: menú, pickup o delivery propio, puntos y cupones.
Hecha con Expo (React Native) + TypeScript. **Versión 1.0 en construcción — sucursal Calimaya.**

## Estado actual (bloques 1, 2 y 3)
- **Cuentas reales con correo y contraseña (Supabase)**: el cliente crea su cuenta (nombre, celular, correo y contraseña) y le llega un
  **código de 6 dígitos para confirmar que el correo es suyo** (así no se registran correos inventados); después entra con correo y
  contraseña. Si olvida la contraseña, la recupera con otro código al correo. Nombre y celular se guardan en su perfil del servidor.
  Las cuentas de equipo (encargado, cocina, repartidor) se reconocen por su rol en la tabla `staff` y se ve en Cuenta. En modo de prueba
  existe además "Probar sin cuenta". Para que lleguen los correos hay que editar dos plantillas de correo y, para clientes reales,
  configurar un SMTP propio (ver `supabase/README.md`).
- Menú completo con opciones: combos, doble carne, tamaño y salsas de alitas (de 1 hasta el máximo del tamaño; las piezas se reparten en partes iguales y la app muestra cuántas lleva cada salsa, ej. 32 piezas con 3 salsas = 11, 11 y 10), aderezos (snacks y alitas), notas.
- Carrito → checkout: recoger en sucursal o a domicilio (envío gratis a 2 km), ubicación por GPS o dirección escrita,
  nombre y celular, cupón, horario martes a domingo de 3:00 pm a 10:30 pm (lunes descansan).
- **Sucursal automática**: la app usa la ubicación del cliente y elige sola la sucursal abierta más cercana si está a **10 km o menos**
  (`AUTO_BRANCH_KM`). Si está más lejos, o no da permiso de ubicación, elige a mano en "Cambiar" / Cuenta → Cambiar sucursal.
  Una elección manual se respeta. San Francisco del Rincón ya está registrada como **"Próximamente"** (sin dirección, teléfono ni horario todavía).
- Pago **simulado** con tarjeta (aquí se conectará Mercado Pago) o **en efectivo**, creación del pedido, puntos (1 por cada $10) y estado del pedido.
- **Pago en efectivo**: el cliente elige "Efectivo" y, si quiere, "¿Con cuánto vas a pagar?" para que le lleven cambio. Quien entrega (repartidor,
  encargado o dueño; cocina no) debe tocar **"Ya recibí el efectivo"** en Modo equipo **antes** de poder confirmar la entrega con el código de 4 dígitos.
  Los puntos de un pedido en efectivo se abonan al entregarse (los de tarjeta, al aprobarse el pago). Se puede apagar con `CASH_PAYMENTS_ENABLED`.
- Pestañas: Menú, Pedidos, Puntos, Cuenta.
- **Menú en cuadrícula con fotos** (2 columnas) y foto grande en el detalle de cada producto. Las fotos salen del menú en PDF y
  viven en `assets/products/<id>.jpg`; para cambiar una, se reemplaza el archivo con el mismo nombre
  (`src/ui/product-images.ts` las enlaza, y una prueba avisa si a un producto le falta su foto).
- **Modo equipo (prototipo, solo en modo de prueba)**: en Cuenta → "Modo equipo". Pestaña **Agotados**: un toque marca un producto,
  salsa, aderezo, doble carne o combo como agotado (con buscador y "Reactivar todo"); el menú lo muestra "Agotado" y el carrito
  avisa si algo ya se agotó. Pestaña **Entregas**: se teclea el código de 4 dígitos que dice el cliente y, si coincide, el pedido
  pasa a "Entregado". Hoy vive en este teléfono; con el servidor será compartido en tiempo real y solo para personal con cuenta de equipo.
- **Canje de puntos**: en la pestaña Puntos se elige la recompensa (y su aderezo/refresco/bebida); va gratis en el siguiente
  pedido y los puntos se descuentan solo cuando el pago se aprueba.
- **Estado del pedido animado** (☑️ → 🧑‍🍳🍔 → 🏍️🔥 → ✅, respeta "Reducir movimiento"), **código de 4 dígitos** para
  decirle al repartidor (o mostrar en sucursal) y, al entregarse, tarjeta de **gracias + calificar en Google**.
- **Fraccionamientos con caseta**: nombre, cómo entra el repartidor (sales / pase QR / la caseta llama) y captura opcional
  del pase; se puede agregar o cambiar después desde el pedido.

## Modo de prueba (`TEST_MODE` en `src/core/config.ts`)
Pagos simulados, cupones de ejemplo (PRUEBA10, TEDDY20) y se puede pedir fuera de horario. Apagar antes de publicar.

## Reseñas en Google
Cada pedido guarda su sucursal y el botón abre el enlace de **esa** sucursal (`reviewLink` en `src/core/config.ts`).
Calimaya ya tiene su `googlePlaceId` en `BRANCHES` y abre directo la ventana de reseña. Para la sucursal 2, agregar su
`googlePlaceId` (o `googleReviewUrl`); mientras no esté, abre la ficha del negocio en Google Maps. No se filtra por calificación (Google no lo permite).

## Siguiente
Servidor (Supabase: pedidos, cupones del dueño, puntos, fotos del pase
de acceso), pago real con Mercado Pago, conexión con Loyverse (probar si la venta enviada por API llega a la cocina; si no,
pantalla de cocina propia en Modo equipo), app de repartidores (verá el código y el pase),
panel del dueño, abrir la sucursal San Francisco del Rincón (dirección, teléfono, horario, zona de entrega y precios).
Hoy el código de entrega, el pase de acceso y los puntos viven solo en el teléfono (modo de prueba).

## Reglas del negocio (un solo lugar para cambiarlas)
- `src/core/config.ts` — sucursales (`BRANCHES`: ubicación, zona de entrega, horario; Calimaya centro 19.1793996, -99.600025, 2 km gratis, fuera solo pickup),
  radio de selección automática (`AUTO_BRANCH_KM = 10`) y pago en efectivo (`CASH_PAYMENTS_ENABLED`).
- `src/core/branches.ts` y `src/core/payment.ts` — sucursal más cercana y reglas del efectivo (con pruebas en `cash-branches.test.ts`).
- `src/core/menu-data.ts` — menú y precios (cortes premium: sin combo, solo refresco opcional). Los supuestos por confirmar están marcados con `SUPUESTO`.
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
