# TEDDY'S WINGS — Sistema de diseño web (Dark Luxury Cálido)

Fuente de verdad para `teddys-wings-web`. Todo componente usa estos tokens (definidos en
`src/app/globals.css` → `@theme`). Nada de colores, curvas o radios sueltos.

## 0. Origen de la marca (Canva)

Extraído de las diseños de Canva **"Teddy's Wings Marca"** (presentación de marca) y
**"Teddys Wings Menu"**, más el logo original (`assets/branding/logo-original.png` del repo de la app):

| Canva (marca)      | HEX       | Uso en Canva                       |
| ------------------ | --------- | ---------------------------------- |
| Chocolate marca    | `#4B3621` | fondos de menú, texto del logo     |
| Crema del logo     | `#E6DCC3` | círculo del logo, bandas del menú  |
| Amarillo miel      | `#FEB602` | acentos                            |
| Amarillo brillante | `#FED001` | acentos                            |
| Caramelo / taupe   | `#C4AA78` | variaciones de color               |

Tipografías de la presentación: Tenor Sans, Montserrat, Simonetta (impresos). En web se
sustituyen por un par editorial de alto contraste (ver §3): la condensada da el carácter
"empaque / lona" que ya usa el menú, sin perder lujo.

## 1. Color (mapeo obligatorio)

| Token              | HEX                    | Rol |
| ------------------ | ---------------------- | --- |
| `espresso`         | `#140D08`              | Canvas principal (body) |
| `espresso-2`       | `#191009`              | Bandas alternas (métricas, portal) |
| `cocoa`            | `#261910`              | Superficies / tarjetas |
| `cocoa-2`          | `#3B281A`              | Superficies elevadas, hover |
| `paper`            | `#F7F5F0`              | Texto principal (titulares) |
| `cream`            | `#E8DBC8`              | Texto principal (cuerpo, línea 1 de titulares) |
| `taupe`            | `#CCC5B7`              | Texto secundario |
| `honey`            | `#F2BA63`              | Acento: CTAs, números gigantes, reverso de cartas, unidades, footer |
| `caramel`          | `#C18F53`              | Acento secundario, degradados con `honey` |
| `line`             | `rgba(232,219,200,.11)`| Bordes finos (crema 10–12 %) |

Reglas:
- Fondos siempre `espresso`/`cocoa`. **Nunca** blanco puro ni negro puro.
- `honey` solo para lo que debe llamar la mirada (máx. 1 CTA sólido por pantalla + números).
- Texto `taupe` solo sobre `espresso`/`cocoa` y ≥ 14 px (contraste ≈ 11:1).
- Texto sobre `honey` → `espresso` (contraste ≈ 10:1).
- Las fotos de producto son recortes reales (fondo eliminado) sobre un halo cálido
  `radial-gradient(honey/25 → transparente)`.

## 2. Prohibiciones de negocio

- **Cero precios** en todo el sitio. Las cartas usan píldoras de estatus
  (`LA MÁS PEDIDA`, `22 SALSAS`, `GANA PUNTOS`, `TOP EN LA APP`).
- Un solo objetivo: descargar la App oficial. Toda URL de tienda vive en `src/config/links.ts`.

## 3. Tipografía

| Rol      | Familia            | Peso | Estilo |
| -------- | ------------------ | ---- | ------ |
| Display  | **Anton**          | 400 (ultra-bold nativo) | MAYÚSCULAS, `leading-[0.86]`, `tracking-[-0.01em]` |
| UI/Texto | **Plus Jakarta Sans** | 400/500/600/700 | Sentence case; etiquetas en MAYÚSCULAS `tracking-[0.18em]` 11–12 px |

Escala (fluida con `clamp`):

| Token        | Tamaño                              | Uso |
| ------------ | ----------------------------------- | --- |
| `mega`       | `clamp(5rem, 17vw, 17rem)`          | Hero "TEDDY'S WINGS" |
| `wordmark`   | ancho completo (calculado: `21.5vw`)| Footer monumental |
| `h2`         | `clamp(3rem, 8vw, 8.5rem)`          | Encabezados de sección |
| `h3`         | `clamp(1.6rem, 2.4vw, 2.25rem)`     | Títulos de tarjeta |
| `stat`       | `clamp(3rem, 6.5vw, 6.5rem)`        | Odómetro |
| `body`       | `1rem–1.125rem / 1.6`               | Párrafos (máx. 42ch) |
| `eyebrow`    | `0.72rem`, 600, `0.22em`            | Etiquetas |

## 4. Espacio, retícula y forma

- Contenedor: `max-w-[1440px]`, gutter `px-5 md:px-10 xl:px-14` — bordes izquierdo y derecho idénticos.
- Ritmo vertical de sección: `py-28 md:py-40` (generoso, editorial).
- Radios: tarjetas `rounded-[28px]`, media `rounded-[22px]`, 9:16 `rounded-3xl`, píldoras `rounded-full`.
- Bordes: `1px solid line`. Sin sombras grises; las sombras son cálidas (`rgba(0,0,0,.5)` + glow `honey/30`).

## 5. Movimiento (Emil Kowalski)

| Token          | Valor                              | Uso |
| -------------- | ---------------------------------- | --- |
| `--ease-out`   | `cubic-bezier(0.23, 1, 0.32, 1)`   | Entradas, hover, lift de cartas |
| `--ease-in-out`| `cubic-bezier(0.77, 0, 0.175, 1)`  | Movimiento en pantalla (abanico) |
| GSAP           | `expo.out`, `power3.out`, `power2.inOut` | Coreografías |
| Hover          | 180–260 ms                         | Botones, tarjetas |
| Press          | `scale(0.97)` 120 ms                | Todos los botones |
| Stagger        | 30–80 ms (letras 45 ms, cartas 70 ms)| Hero, abanico |

- Solo `transform`, `opacity` (y `clip-path`/`filter: blur` puntual en el odómetro).
- Hover gated con `@media (hover:hover) and (pointer:fine)`.
- Botones magnéticos: resorte (Framer Motion `stiffness 220, damping 18, mass .4`), radio de atracción 0.35×.
- Scroll: Lenis (`lerp .1`) sincronizado con `gsap.ticker`; ScrollTrigger reversible en todo.
- `prefers-reduced-motion`: sin Lenis, sin pin/scrub, sin marquee; todo visible en estado final.

## 6. Secciones

1. **Hero** — full-bleed, Ken Burns 1.0→1.08 en 18 s, degradado inferior a `espresso`.
2. **El Ritual** — 3 tarjetas con desfase `0 / 6rem / 12rem`, parallax `yPercent` sutil, número `honey` sobresaliendo.
3. **Menú** — mazo 3D (`perspective:1200px`), 7 cartas, abanico + flip en cascada. Móvil: carrusel snap.
4. **Portal** — máscara SVG `TEDDY'S`, pin `+=220%`, `scrub: 1`. Hook de secuencia `<canvas>` listo.
5. **Métricas** — 4 columnas, odómetro por dígito con blur de movimiento; barrido `honey` en la 3ra.
6. **Reseñas** — doble marquesina opuesta, `mask-image` lateral, pausa al hover.
7. **Club Teddy's** — titular contorno/sólido/sólido, botones tienda, tarjeta 9:16, footer con wordmark al ras.

## 7. Assets a reemplazar por el cliente

- `/public/videos/hero.mp4`, `/public/videos/ritual-1..3.mp4`, `/public/videos/app-vertical.mp4` (opcional, el sitio usa fotos si no existen; activar en `src/config/media.ts`).
- `/public/sequences/smash-doble/frame_001.webp…` (secuencia del portal; activar en `src/config/media.ts`).
- URL real de App Store en `src/config/links.ts`.
- Reseñas reales en `src/data/reviews.ts`.
