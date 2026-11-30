# Base de datos (Supabase)

Proyecto: **Teddys Wings App** · URL `https://qdgrxnxgwracccwwyydm.supabase.co`
Región us-east-1 · Postgres 17.

La app solo usa la **clave pública** (`sb_publishable_…`), que está pensada para ir dentro de la app. Lo que protege los datos
son las reglas de seguridad por fila (RLS) de las migraciones. **Nunca** se guarda en el repo ni en el chat la clave
`secret` / `service_role`.

## Migraciones (`migrations/`, en orden)

| Archivo | Qué crea |
| --- | --- |
| `…01_base_equipo_agotados.sql` | Sucursales, perfiles (se crean solos al registrarse), equipo con roles y productos agotados (en tiempo real). |
| `…02_pedidos_codigo_puntos.sql` | Pedidos, código de entrega de 4 dígitos, `confirm_delivery`, `advance_order` y puntos. |
| `…03_orders_una_politica_de_lectura.sql` | Junta en una sola regla la lectura de pedidos (cliente: los suyos; equipo: los de su sucursal). |
| `…04_pago_efectivo.sql` | Pago en efectivo: columnas `payment_method`, `cash_change_for`, `cash_received_at/by`, función `mark_cash_received` y regla que impide entregar un pedido en efectivo sin haber cobrado. |
| `…05_pedidos_servidor.sql` | Pedidos creados por el servidor: `app_settings` (`test_mode`), numeración `TW-###`, columna `client_ref` (idempotencia), `place_order_internal` (solo la función de servidor), `set_order_access`, `owner_adjust_points`, cancelar devuelve/revierte puntos, y realtime para pedidos, puntos y agotados. |
| `…06_saldo_puntos.sql` | `my_points_balance()`: el saldo se suma en el servidor. |
| `…07_indice_efectivo_recibido_por.sql` | Índice de la llave `orders.cash_received_by` (sugerencia del asesor de rendimiento). |

## Quién puede qué

- **Cliente**: ve y edita su perfil, ve sus pedidos, su código y sus puntos. Lee agotados y sucursales. No escribe pedidos, puntos ni estados.
- **Equipo** (`staff`): roles `owner`, `manager`, `kitchen`, `driver`, cada quien con su sucursal (el dueño, todas).
  - `kitchen`/`manager`/`owner`: marcan y reactivan agotados; avanzan pedidos (`advance_order`).
  - `manager`/`owner`: cancelan pedidos.
  - `driver` y los anteriores: confirman la entrega tecleando el código del cliente (`confirm_delivery`).
  - **Nadie del equipo ve el código**: solo lo compara el servidor. 5 intentos fallidos = bloqueo de 10 minutos.
  - **Efectivo**: `owner`/`manager`/`driver` de esa sucursal marcan "efectivo recibido" (`mark_cash_received`, solo con el pedido listo o en camino, una sola vez).
    `kitchen` no cobra. Mientras un pedido en efectivo no esté cobrado, `confirm_delivery` responde `cash_pending` (sin gastar intentos del código) y un
    *trigger* impide marcarlo "entregado" por cualquier otra vía. El cliente no puede editar esos campos.
- **Quién da los roles**: solo el dueño, desde el panel de Supabase (SQL) o una función de servidor. La app no puede darse un rol.

### Dar de alta a una persona del equipo (lo hace el dueño)

1. La persona crea su cuenta normal en la app (o el dueño la invita desde Authentication → Users).
2. Se le asigna el rol, por ejemplo el encargado de Calimaya:

```sql
insert into public.staff (user_id, role, branch_id)
values ('<uuid del usuario>', 'manager', 'calimaya');
```

3. Para quitarle el acceso: `update public.staff set active = false where user_id = '<uuid>';` (y cerrar sus sesiones).

## Función de servidor `create-order` (Edge Function)

Crea el pedido de un cliente con cuenta. Código: `supabase/functions/create-order/index.ts`; usa las mismas reglas que la app (`src/core/place-order.ts`,
con pruebas en `place-order.test.ts`). Qué hace: verifica la sesión del cliente, **recalcula todo** (precios del menú, cupón, canje de puntos, zona de envío,
horario, agotados), rechaza tarjeta si `test_mode` está apagado y no hay pago real, y llama a `place_order_internal` (idempotente por `clientRef`).
Las llaves `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` las inyecta Supabase solas; **no se pega ninguna llave en el repo ni en el chat**.

Para actualizarla: `npm run build:functions` (genera `dist-functions/create-order.js`, un solo archivo) y se publica con el panel de Supabase
(Edge Functions → create-order → Code) o con la herramienta de despliegue. `verify_jwt` va en `false` porque la función valida el token ella misma.
Prueba local sin red: `/home/claude/e2e/fn-test.mjs` (Supabase simulado).

### Modo de prueba en el servidor

`public.app_settings` guarda `test_mode` (solo la función de servidor lo lee; los clientes no tienen acceso). Con `true` se permiten pagos con tarjeta
**simulados** y los botones de prueba. Cuando el pago con Mercado Pago esté listo:

```sql
update public.app_settings set value = 'false' where key = 'test_mode';
```

(y poner `TEST_MODE = false` en `src/core/config.ts`).

### Reiniciar la numeración de pedidos (antes de abrir al público)

```sql
alter sequence private.order_number_seq restart with 101;
```

## Notas del asesor de seguridad de Supabase

- *RLS Enabled No Policy* en `app_settings`: **es a propósito**; sin políticas nadie con la clave pública puede leerla ni escribirla.
- *SECURITY DEFINER ejecutable por `authenticated`* (`advance_order`, `confirm_delivery`, `mark_cash_received`, `owner_adjust_points`, `set_order_access`):
  **es a propósito**; cada función comprueba dentro el rol de quien la llama (`private.staff_can`) y el dueño del pedido. `place_order_internal` solo la puede ejecutar la función de servidor.
- *Leaked password protection*: se activa en Authentication → Providers → Email → "Prevent use of leaked passwords" (según el plan de Supabase puede no estar disponible).

## Cuentas: correo + contraseña, con correo de verificación

Flujo de la app:
1. **Crear cuenta** (`signUp`): nombre, celular, correo y contraseña (mínimo 8). Supabase guarda la cuenta como *sin confirmar* y manda un correo con un **código de 6 dígitos**.
2. La persona escribe el código en la app (`verifyOtp` tipo `signup`) → el correo queda **confirmado** y entra. Sin confirmar no puede entrar (así no hay correos inventados).
3. **Entrar** (`signInWithPassword`) con correo y contraseña. Si su correo quedó sin confirmar, la app le manda otro código y le pide escribirlo.
4. **Olvidé mi contraseña** (`resetPasswordForEmail` + `verifyOtp` tipo `recovery` + `updateUser`): código por correo y contraseña nueva.

Nombre y celular viajan como datos del registro y un *trigger* (`handle_new_user`) los copia a la tabla `profiles`.

### Ajustes en el panel de Supabase (los hace el dueño, una sola vez)

Enlaces directos (proyecto `qdgrxnxgwracccwwyydm`):
- Proveedor Email: <https://supabase.com/dashboard/project/qdgrxnxgwracccwwyydm/auth/providers> → **Email**: activado, **Confirm email** activado, largo mínimo de contraseña **8**.
- Plantillas: <https://supabase.com/dashboard/project/qdgrxnxgwracccwwyydm/auth/templates> → editar **Confirm signup** y **Reset password**
  para que el correo lleve el **código** (`{{ .Token }}`) y no un enlace. Cuerpo de ejemplo (el mismo sirve para las dos, cambiando el título):

```html
<h2>Tu código de Teddy's Wings</h2>
<p>Escríbelo en la app para confirmar tu correo:</p>
<p style="font-size:32px;letter-spacing:6px;font-weight:bold">{{ .Token }}</p>
<p>Si no fuiste tú, ignora este correo.</p>
```

  Asunto sugerido: `{{ .Token }} es tu código de Teddy's Wings`. (La plantilla *Magic link* ya no se usa.)
- **Largo del código**: en el proveedor Email, *Email OTP length* debe ser **6** (la app espera 6 dígitos; Supabase lo trae en 8 si alguien lo cambió).
- **SMTP propio (necesario)**: desde el 3 de junio de 2026 los proyectos nuevos del plan gratuito que usan el correo de Supabase **no pueden editar
  las plantillas**, y las de fábrica traen un enlace, no `{{ .Token }}`. Hay que configurar un SMTP propio en Authentication → Emails → SMTP Settings;
  al guardarlo se desbloquean las plantillas. Con Resend: host `smtp.resend.com`, puerto `465`, usuario `resend`, contraseña = API key de Resend
  (la escribe el dueño directo en el panel, nunca en el chat), remitente tipo `no-reply@teddyswings.com`, nombre "Teddy's Wings". Resend pide
  verificar el dominio (registros DNS en GoDaddy; conviene un subdominio como `mail.teddyswings.com`). El correo incluido en Supabase es solo para
  pruebas (muy pocos por hora, solo a miembros del equipo).

## Pendiente de conectar

- Inicio de sesión con Google y con celular (SMS tiene costo; se decide después).
- Pago con Mercado Pago: pedido "esperando pago" + aviso (webhook) que lo confirma; la tarjeta hoy es simulada.
- Cupones (tabla y panel del dueño) y foto del pase de acceso (Supabase Storage).
