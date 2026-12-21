# Teddy's Wings — Landing web

Next.js (App Router) + Tailwind CSS 4 + GSAP/ScrollTrigger + Framer Motion + Lenis.
Sistema de diseño: `DESIGN.md`.

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # build de producción
npm run lint
```

## Qué editar

| Qué | Dónde |
| --- | --- |
| URLs de App Store / Google Play / redes | `src/config/links.ts` |
| Videos (hero, ritual, 9:16, portal) y secuencia `<canvas>` | `src/config/media.ts` + `/public/videos`, `/public/sequences` |
| Cartas del menú (sin precios) | `src/data/menu.ts` |
| Reseñas (⚠️ muestras: cambiar por reales) | `src/data/reviews.ts` |
| Fotos de producto (recortes sin fondo) | `/public/products/*.webp` |
