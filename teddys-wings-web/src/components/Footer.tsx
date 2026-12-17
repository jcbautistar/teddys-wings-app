"use client";
import { useEffect, useRef } from "react";
import { links } from "@/config/links";

const socials = [
  { label: "Instagram", href: links.instagram },
  { label: "Facebook", href: links.facebook },
  { label: "TikTok", href: links.tiktok },
];

export default function Footer() {
  const box = useRef<HTMLDivElement>(null);
  const word = useRef<HTMLSpanElement>(null);

  // Ajusta el wordmark para ocupar exactamente el 100 % del ancho
  useEffect(() => {
    const fit = () => {
      const b = box.current, w = word.current;
      if (!b || !w) return;
      w.style.fontSize = "100px";
      const fs = 100 * (b.clientWidth / w.scrollWidth) * 0.995;
      w.style.fontSize = `${fs}px`;
      b.style.height = `${fs * 0.74}px`;
    };
    fit();
    document.fonts?.ready.then(fit);
    const ro = new ResizeObserver(fit);
    if (box.current) ro.observe(box.current);
    return () => ro.disconnect();
  }, []);

  return (
    <footer className="relative bg-espresso pt-10">
      <div className="wrap">
        <div className="grid gap-6 border-t border-line pt-8 text-[0.85rem] text-taupe md:grid-cols-3 md:items-center">
          <p>© 2026 Teddy&apos;s Wings. Todos los derechos reservados.</p>
          <ul className="flex gap-6 md:justify-center">
            {socials.map((s) => (
              <li key={s.label}>
                <a href={s.href} target="_blank" rel="noopener noreferrer" className="group relative inline-flex min-h-11 items-center text-cream transition-colors hover:text-paper">
                  {s.label}
                  <span className="absolute inset-x-0 bottom-2 h-px origin-left scale-x-0 bg-honey transition-transform duration-300 ease-[var(--ease-out)] group-hover:scale-x-100" />
                </a>
              </li>
            ))}
          </ul>
          <p className="md:text-right">Hecho a la plancha · México</p>
        </div>
      </div>

      <div ref={box} className="mt-12 h-[16vw] overflow-hidden text-center" aria-hidden>
        <span ref={word} className="display inline-block whitespace-nowrap leading-[0.8] text-honey">
          TEDDY&apos;S WINGS
        </span>
      </div>
    </footer>
  );
}
