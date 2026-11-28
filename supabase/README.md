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

## Quién puede qué

- **Cliente**: ve y edita su perfil, ve sus pedidos, su código y sus puntos. Lee agotados y sucursales. No escribe pedidos, puntos ni estados.
- **Equipo** (`staff`): roles `owner`, `manager`, `kitchen`, `driver`, cada quien con su sucursal (el dueño, todas).
  - `kitchen`/`manager`/`owner`: marcan y reactivan agotados; avanzan pedidos (`advance_order`).
  - `manager`/`owner`: cancelan pedidos.
  - `driver` y los anteriores: confirman la entrega tecleando el código del cliente (`confirm_delivery`).
  - **Nadie del equipo ve el código**: solo lo compara el servidor. 5 intentos fallidos = bloqueo de 10 minutos.
- **Quién da los roles**: solo el dueño, desde el panel de Supabase (SQL) o una función de servidor. La app no puede darse un rol.

### Dar de alta a una persona del equipo (lo hace el dueño)

1. La persona crea su cuenta normal en la app (o el dueño la invita desde Authentication → Users).
2. Se le asigna el rol, por ejemplo el encargado de Calimaya:

```sql
insert into public.staff (user_id, role, branch_id)
values ('<uuid del usuario>', 'manager', 'calimaya');
```

3. Para quitarle el acceso: `update public.staff set active = false where user_id = '<uuid>';` (y cerrar sus sesiones).

## Pendiente de conectar

- Inicio de sesión real en la app (correo con código, Google, celular).
- Escribir los pedidos y puntos desde una función de servidor al confirmarse el pago (Mercado Pago).
- Cupones y panel del dueño.
