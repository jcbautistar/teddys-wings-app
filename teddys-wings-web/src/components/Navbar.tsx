"use client";
import { useEffect, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "framer-motion";
import MagneticButton from "./MagneticButton";
import { useStoreLink } from "@/lib/store-link";

const nav = [
  { href: "#ritual", label: "El ritual" },
  { href: "#menu", label: "Menú" },
  { href: "#app", label: "La app" },
  { href: "#resenas", label: "Reseñas" },
  { href: "#sucursales", label: "Sucursales" },
];

export default function Navbar() {
  const store = useStoreLink();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    document.documentElement.style.overflow = open ? "hidden" : "";
    if (open) window.__lenis?.stop(); else window.__lenis?.start();
  }, [open]);

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-[background-color,backdrop-filter,border-color] duration-300 ${
        scrolled || open ? "border-b border-line bg-cocoa/75 backdrop-blur-md" : "border-b border-transparent bg-transparent"
      }`}
    >
      <nav className="wrap grid h-[72px] grid-cols-[1fr_auto] items-center md:grid-cols-[1fr_auto_1fr]" aria-label="Principal">
        <a href="#top" className="btn flex items-center gap-3 justify-self-start" aria-label="Teddy's Wings, inicio">
          <Image src="/brand/logo.webp" alt="" width={44} height={44} priority className="size-11 rounded-full" />
          <span className="display hidden text-[1.15rem] tracking-[0.04em] text-paper sm:inline">Teddy&apos;s Wings</span>
        </a>

        <ul className="hidden items-center gap-9 md:flex">
          {nav.map((n) => (
            <li key={n.href}>
              <a href={n.href} className="eyebrow group relative py-2 text-cream/80 transition-colors duration-200 hover:text-paper">
                {n.label}
                <span className="absolute inset-x-0 -bottom-0.5 h-px origin-left scale-x-0 bg-honey transition-transform duration-300 ease-[var(--ease-out)] group-hover:scale-x-100" />
              </a>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-3 justify-self-end">
          <MagneticButton href={store} external size="sm" className="hidden sm:inline-flex">
            Descarga la app
          </MagneticButton>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? "Cerrar menú" : "Abrir menú"}
            className="btn grid size-11 place-items-center rounded-full border border-line md:hidden"
          >
            <span className="relative block h-3 w-5">
              <span className={`absolute left-0 top-0 h-[1.5px] w-5 bg-paper transition-transform duration-300 ${open ? "translate-y-[5px] rotate-45" : ""}`} />
              <span className={`absolute bottom-0 left-0 h-[1.5px] w-5 bg-paper transition-transform duration-300 ${open ? "-translate-y-[5.5px] -rotate-45" : ""}`} />
            </span>
          </button>
        </div>
      </nav>

      <AnimatePresence>
        {open && (
          <motion.div
            id="mobile-menu"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="fixed inset-x-0 bottom-0 top-[72px] bg-espresso md:hidden"
          >
            <ul className="wrap flex flex-col gap-2 pt-10">
              {nav.map((n, i) => (
                <motion.li
                  key={n.href}
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.05 + i * 0.05, duration: 0.45, ease: [0.23, 1, 0.32, 1] }}
                >
                  <a href={n.href} onClick={() => setOpen(false)} className="display block py-2 text-[3.4rem] text-paper">
                    {n.label}
                  </a>
                </motion.li>
              ))}
            </ul>
            <div className="wrap mt-10">
              <MagneticButton href={store} external size="lg" className="w-full">
                Descarga la app
              </MagneticButton>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
