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
- Carrito → checkout: recoger en sucursal o a domicilio (envío gratis a 2 km, con **pedido mínimo de $99 de comida** para domicilio; abajo de eso, recoger o agregar algo; se cambia en `delivery.minOrder` de cada sucursal en `src/core/config.ts`), dirección escrita y **ubicación exacta marcada en un mapa**,
  nombre y celular, cupón, horario martes a domingo de 3:00 pm a 10:30 pm (lunes descansan).
- **Ubicación exacta en el mapa** (`src/ui/LocationPicker.tsx` + `src/ui/dom/MapPin.tsx`): para pedir a domicilio el cliente toca "Marcar mi ubicación en el mapa" y mueve el mapa bajo un pin fijo hasta su puerta
  (empieza cerca de su dirección o de su ubicación si ya dio permiso; "Mi ubicación" lo centra con el GPS). Abajo ve al instante si cae dentro de los 2 km de envío gratis. El punto (`delivery.point`, `delivery.pinned = true`)
  se guarda en el pedido y el servidor sigue comprobando la zona. El mapa es Leaflet dentro de un componente DOM de Expo (la misma pantalla sirve en la web y en iOS/Android) con mosaicos de OpenStreetMap, que no piden llave pero
  piden uso moderado y atribución. Si el negocio crece o se publica en tiendas, se cambia de proveedor sin tocar código con `EXPO_PUBLIC_MAP_TILES_URL` (y `EXPO_PUBLIC_MAP_ATTRIBUTION`; ej. Mapbox, MapTiler, Stadia).
  Para el repartidor, cada pedido a domicilio en Modo equipo trae **"Cómo llegar · Google Maps"** y **"Abrir en Waze"** (`src/ui/NavigateButtons.tsx`, enlaces en `src/core/maps.ts`; no necesitan llave) y dice si el punto lo marcó el cliente
  o es aproximado (pedidos anteriores). El cliente ve en su pedido "Ver en Google Maps".
- **Sucursal automática**: la app usa la ubicación del cliente y elige sola la sucursal abierta más cercana si está a **10 km o menos**
  (`AUTO_BRANCH_KM`). Si está más lejos, o no da permiso de ubicación, elige a mano en "Cambiar" / Cuenta → Cambiar sucursal.
  Una elección manual se respeta. San Francisco del Rincón ya está registrada como **"Próximamente"** (sin dirección, teléfono ni horario todavía).
- Pago con **tarjeta por Mercado Pago** (Checkout Pro, API de Orders) o **en efectivo**, creación del pedido, puntos (**10 por cada $10** por omisión; el dueño lo cambia en Modo equipo → Dueño → Puntos) y estado del pedido.
  Con tarjeta el pedido nace **"Esperando tu pago"** (no llega a cocina ni mueve puntos), la app abre la página de pago de Mercado Pago y el pedido se confirma
  con el aviso (webhook) de Mercado Pago o, si el aviso tarda, con la revisión automática de la pantalla del pedido (cada 5 s). Si no se paga en 45 minutos se
  cancela solo. El ajuste `app_settings.card_provider` (`simulated` | `mercadopago`) decide cuál se usa; los reembolsos son manuales desde el panel de Mercado Pago.
- **Pago en efectivo**: el cliente elige "Efectivo" y, si quiere, "¿Con cuánto vas a pagar?" para que le lleven cambio (`src/ui/CashFields.tsx`, el mismo campo en el pago y al cambiar de tarjeta a efectivo).
  Al entregar, **primero se pide el código** de 4 dígitos del cliente y, si el pedido es en efectivo, después aparece **"Efectivo recibido · entregar pedido"** (solo repartidor, encargado o dueño; cocina no).
  El servidor lo hace en dos pasos (`confirm_delivery(p_order, p_code, p_cash_received)`): un código bueno en un pedido sin cobrar responde `cash_pending`; la segunda llamada marca el efectivo y entrega en una sola operación.
  Los puntos de un pedido en efectivo se abonan al entregarse (los de tarjeta, al aprobarse el pago). Se puede apagar con `CASH_PAYMENTS_ENABLED`.
- **Tarjeta que no pasa → efectivo**: si el pago se rechaza (o falla al crear el pedido) la pantalla de pago ofrece **"Mejor pagar en efectivo"**; si el cliente ya salió a Mercado Pago, en la pantalla del
  pedido aparece **"¿Problemas con tu tarjeta? Pagar en efectivo"** (`src/ui/SwitchToCash.tsx`) mientras el pedido tenga menos de 3 h (`CASH_SWITCH_MAX_MIN`). Es el mismo pedido: la función `switch-to-cash`
  **primero cancela el cobro pendiente en Mercado Pago** (`POST /v1/orders/{id}/cancel`) y solo si lo confirma pasa el pedido a efectivo; si el pago ya se aprobó, no cambia nada y avisa. Si no puede confirmar la cancelación, no cambia
  nada (así no hay cobro doble). Probar con un pedido real de tarjeta: salir de la página de Mercado Pago sin pagar y tocar "Pagar en efectivo".
- **Cancelar pedidos solo con permiso del dueño**: en Modo equipo (Pedidos y Cocina) todos ven "Cancelar pedido", pero solo el dueño cancela directo. El resto del equipo necesita un **código de 6 dígitos para ESE pedido**
  que el dueño genera en Modo equipo → Dueño → **Cancelaciones** (vale 15 min y una sola vez; 5 intentos fallidos bloquean 10 min). Cada cancelación guarda quién, cuándo y el motivo (`orders.cancelled_by/at`, `cancel_reason`).
  `advance_order` ya no puede cancelar: el equipo solo puede avanzar un pedido (así nadie manda pedidos en efectivo para ganar puntos y los "cancela" o los deja sin recoger sin que el dueño se entere). Los puntos
  canjeados de un pedido cancelado se devuelven. Si el cliente ya había pagado con tarjeta, el reembolso es **manual** en el panel de Mercado Pago (la app lo recuerda en pantalla).
- **Progreso del pedido en toda la app**: mientras haya un pedido en curso, una barra minimalista sobre las pestañas muestra número, estado y una línea de 4 pasos; al tocarla se abre el pedido
  (`src/ui/OrderTracker.tsx`, lógica en `src/core/progress.ts`). Es de la app abierta: avisos con la app cerrada (push) se agregan con las versiones de tienda.
- Pestañas: Menú, Pedidos, Puntos, Cuenta.
- **Menú en cuadrícula con fotos** (2 columnas) y foto grande en el detalle de cada producto. Las fotos salen del menú en PDF y
  viven en `assets/products/<id>.jpg`; para cambiar una, se reemplaza el archivo con el mismo nombre
  (`src/ui/product-images.ts` las enlaza, y una prueba avisa si a un producto le falta su foto).
- **Pedidos, puntos y agotados viven en el servidor (Supabase)**: con una cuenta real, el pedido lo crea la función de servidor `create-order`,
  que **vuelve a calcular precios, cupón, canje, zona de envío, horario y agotados** (la app no puede mandar un total inventado), es idempotente
  (un doble toque no duplica el pedido) y limita a 5 pedidos activos por persona. Estado del pedido, puntos y agotados se actualizan **en vivo**
  (realtime, con respaldo cada 30 s). "Probar sin cuenta" sigue guardando todo solo en el teléfono.
- **Modo equipo** (Cuenta → "Modo equipo"; solo aparece a quien tiene rol en la tabla `staff`, y en modo de prueba también a "Probar sin cuenta").
  Pestaña **Agotados**: un toque marca un producto, salsa, aderezo, doble carne o combo como agotado (compartido por todo el equipo y visible al instante en
  el menú de los clientes). Pestaña **Pedidos**: lista en vivo con la **comanda** (productos, salsas, notas), cómo paga, dirección y acceso;
  la cocina pasa el pedido a "Preparando" y "Listo / En camino"; quien entrega teclea el código de 4 dígitos del cliente y, si es efectivo, marca "efectivo recibido".
  Cada botón se muestra solo al rol que puede usarlo, y el servidor lo vuelve a comprobar.
  **Sonido de pedido nuevo**: dueño, encargado y cocina (el repartidor no) oyen una campanita cuando entra un pedido ya pagado o en efectivo, mientras la app esté abierta
  (`src/state/order-alerts.tsx`, `expo-audio`). Se enciende/apaga y se prueba en la pestaña Pedidos; en tablet o navegador hay que tocar "Probar sonido" una vez para que
  se permita el audio. No es una notificación push: con la app cerrada no suena (eso se verá con las tiendas).
  Con **«Repetir hasta aceptar»** (activado por omisión) el aviso vuelve a sonar cada 20 s mientras haya pedidos sin aceptar (`ALERT_REPEAT_MS` en `src/core/new-orders.ts`).
  **Pestaña Cocina** (`src/ui/KitchenBoard.tsx`, lógica en `src/core/kitchen.ts`): pensada para la tablet de la cocina, a pantalla dividida junto a Loyverse KDS. Tarjetas grandes
  con la comanda, tiempo de espera (verde, ámbar desde 10 min, rojo desde 20), botón "Aceptar y empezar a preparar" → "Listo"; los que ya salieron quedan abajo como recordatorio.
  La pantalla no se apaga mientras está abierta (`expo-keep-awake`) y Modo equipo se acuerda de la última pestaña. Los pedidos de la app **no** aparecen en Loyverse KDS
  (la KDS solo recibe lo que manda el POS por la red local y la API de Loyverse no tiene tickets abiertos): esta pantalla es la cocina de la app.
- **Aviso de privacidad**: página pública en `/privacidad` (sin sesión; es el enlace para App Store y Google Play) y `/aviso-privacidad` (con sesión, desde Mi cuenta);
  mismo texto en `src/ui/PrivacyNotice.tsx`. Correo de contacto en `BUSINESS.email` (`src/core/config.ts`). Hay que actualizar el texto y la fecha si cambia qué datos se guardan
  o con quién se comparten. Falta (requisito de Apple): botón dentro de la app para eliminar la cuenta; mientras tanto el aviso indica pedirlo por correo.
- **Canje de puntos**: en la pestaña Puntos se elige la recompensa (y su aderezo/refresco/bebida); va gratis en el siguiente
  pedido y los puntos se descuentan solo cuando el pago se aprueba. Cada recompensa muestra su foto.
- **Panel del dueño** (Modo equipo → pestaña **Dueño**, solo con la cuenta de dueño): **Recompensas** (crear, editar nombre/puntos/opciones, pausar, eliminar y
  subir su foto), **Puntos** (cuántos puntos se ganan por cada $10) y **Cupones** (crear, pausar, eliminar y limitar por porcentaje o monto, pedido mínimo,
  fecha de vencimiento, usos en total y usos por cliente). Todo vive en el servidor (`rewards`, `coupons`, `app_settings.points_per_10`, bucket `reward-images`);
  las reglas de la base de datos (RLS) solo dejan escribir ahí a la cuenta de dueño y `create-order` vuelve a validar recompensas, puntos y cupones con esos datos.
  Los cupones no se pueden listar: la app solo consulta el código que el cliente escribe (`check_coupon`).
- **Estado del pedido animado** (☑️ → 🧑‍🍳🍔 → 🏍️🔥 → ✅, respeta "Reducir movimiento"), **código de 4 dígitos** para
  decirle al repartidor (o mostrar en sucursal) y, al entregarse, tarjeta de **gracias + calificar en Google**.
- **Fraccionamientos con caseta**: nombre, cómo entra el repartidor (sales / pase QR / la caseta llama) y captura opcional
  del pase; se puede agregar o cambiar después desde el pedido.

## Modo de prueba (`TEST_MODE` en `src/core/config.ts`, apagado por defecto: se enciende con `EXPO_PUBLIC_TEST_MODE=true` al compilar; **y** `app_settings.test_mode` en el servidor)
Pagos con tarjeta simulados, cupones de ejemplo (PRUEBA10, TEDDY20), puntos de prueba y se puede pedir fuera de horario. El servidor solo acepta pago
con tarjeta mientras `test_mode` esté en `true`; antes de publicar se apagan los dos (ver `supabase/README.md`).

## Reseñas en Google
Cada pedido guarda su sucursal y el botón abre el enlace de **esa** sucursal (`reviewLink` en `src/core/config.ts`).
Calimaya ya tiene su `googlePlaceId` en `BRANCHES` y abre directo la ventana de reseña. Para la sucursal 2, agregar su
`googlePlaceId` (o `googleReviewUrl`); mientras no esté, abre la ficha del negocio en Google Maps. No se filtra por calificación (Google no lo permite).

## Siguiente
1. **Activar Mercado Pago**: poner `MP_ACCESS_TOKEN` y `MP_WEBHOOK_SECRET` en Supabase (Edge Functions → Secrets), configurar el webhook y cambiar `card_provider` (ver `supabase/README.md`). Para la app nativa, definir `EXPO_PUBLIC_WEB_URL` (la dirección web de la app) para que Mercado Pago sepa a dónde regresar.
2. Conexión con Loyverse (probar si la venta enviada por API llega a la cocina; si no, pantalla de cocina propia en Modo equipo),
   app de repartidores, foto del pase de acceso con cuenta real (hoy solo se guarda el método y las notas; la captura se sube después con Storage),
   abrir la sucursal San Francisco del Rincón (dirección, teléfono, horario, zona de entrega y precios) y publicar en App Store / Google Play.

## Reglas del negocio (un solo lugar para cambiarlas)
- `src/core/config.ts` — sucursales (`BRANCHES`: ubicación, zona de entrega, horario; Calimaya centro 19.1793996, -99.600025, 2 km gratis, fuera solo pickup),
  radio de selección automática (`AUTO_BRANCH_KM = 10`) y pago en efectivo (`CASH_PAYMENTS_ENABLED`).
- `src/core/branches.ts` y `src/core/payment.ts` — sucursal más cercana y reglas del efectivo (con pruebas en `cash-branches.test.ts`).
- `src/core/menu-data.ts` — menú y precios (cortes premium: sin combo, solo refresco opcional). Los supuestos por confirmar están marcados con `SUPUESTO`.
- `src/core/rewards.ts` — puntos por compra y catálogo de ejemplo (las recompensas reales las define el dueño en la base).
- `src/core/owner-admin.ts` — validaciones del panel del dueño (recompensas, cupones, puntos); `src/state/owner-admin.ts` — sus operaciones contra Supabase; `src/ui/OwnerPanel.tsx` — la pantalla.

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
