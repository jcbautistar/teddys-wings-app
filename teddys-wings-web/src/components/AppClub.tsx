"use client";
import { useEffect, useRef } from "react";
import { motion, useMotionValue, useReducedMotion, useScroll, useTransform } from "framer-motion";
import Image from "next/image";
import { links } from "@/config/links";
import { media } from "@/config/media";
import AppPassMock from "./AppPassMock";

const perks = [
  {
    t: "Escanea tu QR en caja y suma puntos",
    icon: <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2" />,
  },
  {
    t: "Canjea recompensas exclusivas",
    icon: <path d="M20 12v9H4v-9M2 7h20v5H2zM12 21V7M12 7H7.5a2.5 2.5 0 1 1 0-5C11 2 12 7 12 7zm0 0h4.5a2.5 2.5 0 1 0 0-5C13 2 12 7 12 7z" />,
  },
  {
    t: "Elige tu sucursal y pide sin filas",
    icon: <path d="M12 21s-7-6.1-7-11.5A7 7 0 0 1 19 9.5C19 14.9 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" />,
  },
];

function StoreButton({ store }: { store: "appStore" | "googlePlay" }) {
  const apple = store === "appStore";
  return (
    <a
      href={links[store]}
      target="_blank"
      rel="noopener noreferrer"
      className="btn fill-btn flex h-16 min-w-[210px] items-center gap-3 rounded-full border border-cream/30 px-6 text-paper"
    >
      {apple ? (
        <svg viewBox="0 0 24 24" className="size-6" fill="currentColor" aria-hidden>
          <path d="M16.37 12.6c-.02-2.2 1.8-3.26 1.88-3.31-1.03-1.5-2.62-1.7-3.18-1.73-1.35-.14-2.64.8-3.33.8-.69 0-1.74-.78-2.87-.76-1.47.02-2.84.86-3.6 2.18-1.54 2.67-.39 6.62 1.1 8.79.73 1.06 1.6 2.25 2.73 2.2 1.1-.04 1.51-.71 2.84-.71 1.32 0 1.7.71 2.86.69 1.18-.02 1.93-1.08 2.65-2.14.84-1.23 1.18-2.42 1.2-2.48-.03-.01-2.3-.88-2.32-3.53zM14.2 6.13c.6-.73 1.01-1.75.9-2.76-.87.04-1.92.58-2.54 1.31-.56.65-1.05 1.68-.92 2.67.97.08 1.96-.49 2.56-1.22z" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" className="size-6" aria-hidden>
          <path fill="#34A853" d="M3.6 2.3 13.4 12l-9.8 9.7c-.4-.2-.6-.6-.6-1.1V3.4c0-.5.2-.9.6-1.1z" />
          <path fill="#FBBC04" d="m16.8 15.4-3.4-3.4 3.4-3.4 3.9 2.2c1.1.6 1.1 1.7 0 2.4z" />
          <path fill="#EA4335" d="M16.8 15.4 13.4 12l-9.8 9.7c.4.2.9.2 1.4-.1z" />
          <path fill="#4285F4" d="M16.8 8.6 5 2.4c-.5-.3-1-.3-1.4-.1l9.8 9.7z" />
        </svg>
      )}
      <span className="flex flex-col leading-tight">
        <span className="text-[0.7rem] uppercase tracking-[0.18em] opacity-75">{apple ? "Descárgala en" : "Disponible en"}</span>
        <span className="text-[1.05rem] font-semibold">{apple ? "App Store" : "Google Play"}</span>
      </span>
    </a>
  );
}

export default function AppClub() {
  const card = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  // k = 0 con reduced motion (se fija tras montar para no romper la hidratación)
  const k = useMotionValue(1);
  useEffect(() => { k.set(reduce ? 0 : 1); }, [reduce, k]);
  const { scrollYProgress } = useScroll({ target: card, offset: ["start end", "center center"] });
  const y = useTransform(() => (1 - scrollYProgress.get()) * 80 * k.get());
  const rotate = useTransform(() => (1 - scrollYProgress.get()) * 4 * k.get());
  const scale = useTransform(() => 1 - (1 - scrollYProgress.get()) * 0.08 * k.get());

  return (
    <section id="app" className="relative overflow-hidden bg-espresso py-28 md:py-40" aria-labelledby="app-h">
      <div className="pointer-events-none absolute right-[-10%] top-[10%] h-[70%] w-[60%] bg-[radial-gradient(50%_50%_at_50%_50%,rgba(242,186,99,.16),transparent_70%)]" aria-hidden />
      <div className="wrap relative grid items-center gap-16 lg:grid-cols-[1.25fr_1fr] lg:gap-20">
        <div>
          <p className="eyebrow flex items-center gap-3 text-honey">
            <span className="h-px w-10 bg-honey" /> Club Teddy&apos;s
          </p>
          <h2 id="app-h" className="display mt-6 text-[clamp(4rem,10vw,10.5rem)]">
            <span className="text-stroke block">Tienes</span>
            <span className="block text-honey">antojo.</span>
            <span className="block text-paper">Descárgala.</span>
          </h2>

          <ul className="mt-10 flex flex-col gap-4">
            {perks.map((p) => (
              <li key={p.t} className="flex items-center gap-4 text-[1rem] text-cream">
                <span className="grid size-10 shrink-0 place-items-center rounded-full border border-honey/30 bg-honey/10 text-honey">
                  <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    {p.icon}
                  </svg>
                </span>
                {p.t}
              </li>
            ))}
          </ul>

          <div className="mt-10 flex flex-col gap-3 sm:flex-row">
            <StoreButton store="appStore" />
            <StoreButton store="googlePlay" />
          </div>
        </div>

        <motion.div ref={card} style={{ y, rotate, scale }} className="mx-auto w-full max-w-[400px] lg:justify-self-end">
          <div className="relative aspect-[9/16] overflow-hidden rounded-3xl border border-line bg-cocoa shadow-[0_60px_100px_-40px_rgba(0,0,0,.9)]">
            {media.appVerticalVideo ? (
              <video className="absolute inset-0 h-full w-full object-cover" src={media.appVerticalVideo} autoPlay muted loop playsInline />
            ) : (
              <>
                <div className="absolute inset-0 bg-[radial-gradient(80%_50%_at_50%_30%,rgba(242,186,99,.4),transparent_70%),linear-gradient(180deg,#3b281a,#140d08)]" />
                <div className="drift absolute inset-x-0 top-[6%] flex justify-center">
                  <Image src="/products/malteada-magnum.webp" alt="Malteada Magnum de Teddy's Wings" width={389} height={700} sizes="300px" className="h-auto w-[52%] drop-shadow-[0_30px_40px_rgba(0,0,0,.6)]" />
                </div>
                <div className="absolute inset-x-[8%] bottom-[14%] aspect-[16/11]">
                  <AppPassMock compact />
                </div>
              </>
            )}
            <span className="absolute bottom-4 left-4 rounded-full border border-line bg-espresso/60 px-3.5 py-2 text-[0.7rem] font-semibold tracking-[0.18em] text-cream backdrop-blur-md">
              APP OFICIAL · TEDDY&apos;S WINGS
            </span>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
