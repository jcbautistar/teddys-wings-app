"use client";
import Image from "next/image";
import { RATING } from "@/data/reviews";
import { motion } from "framer-motion";
import MagneticButton from "./MagneticButton";
import { useStoreLink } from "@/lib/store-link";
import { media } from "@/config/media";

const ease = [0.23, 1, 0.32, 1] as const;

function Letters({ text, delay = 0, className = "" }: { text: string; delay?: number; className?: string }) {
  return (
    <span className={`block overflow-hidden pb-[0.04em] ${className}`} aria-hidden>
      {Array.from(text).map((ch, i) => (
        <motion.span
          key={i}
          className="inline-block will-change-transform"
          initial={{ y: "105%", rotate: 6 }}
          animate={{ y: "0%", rotate: 0 }}
          transition={{ duration: 1.1, ease, delay: delay + i * 0.045 }}
        >
          {ch}
        </motion.span>
      ))}
    </span>
  );
}

const stats = [
  { v: RATING, u: "★", l: "App Store" },
  { v: "22", u: "", l: "Salsas" },
  { v: "APP", u: "", l: "Teddy" },
];

export default function Hero() {
  const store = useStoreLink();
  return (
    <section id="top" className="relative isolate flex min-h-[100svh] flex-col overflow-hidden bg-espresso" aria-label="Teddy's Wings">
      {/* Fondo cinematográfico full-bleed */}
      <div className="absolute inset-0 -z-10" aria-hidden>
        {media.heroVideo ? (
          <video className="kenburns h-full w-full object-cover opacity-70" src={media.heroVideo} autoPlay muted loop playsInline poster="/products/smash-teddy.webp" />
        ) : (
          <div className="kenburns absolute inset-0">
            <div className="absolute inset-0 bg-[radial-gradient(60%_70%_at_72%_48%,rgba(242,186,99,.34),rgba(193,143,83,.12)_40%,transparent_70%)]" />
            <div className="absolute inset-0 bg-[radial-gradient(40%_50%_at_20%_10%,rgba(59,40,26,.9),transparent_70%)]" />
            <motion.div
              initial={{ opacity: 0, scale: 1.08, y: 30 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 1.6, ease, delay: 0.15 }}
              className="absolute right-[-22%] top-[9%] w-[112vw] max-w-none sm:right-[-8%] sm:top-[12%] sm:w-[78vw] lg:right-[-3%] lg:top-[12%] lg:w-[56vw] xl:w-[52vw]"
            >
              <Image
                src="/products/smash-teddy.webp"
                alt=""
                width={738}
                height={575}
                priority
                sizes="(min-width:1024px) 62vw, 118vw"
                className="h-auto w-full drop-shadow-[0_60px_80px_rgba(0,0,0,.75)]"
              />
            </motion.div>
            {/* Profundidad: piezas desenfocadas al frente */}
            <Image src="/products/alitas-boneless.webp" alt="" width={625} height={836} className="drift absolute -left-16 bottom-[18%] hidden w-[16vw] rotate-[-18deg] opacity-60 blur-[6px] lg:block" />
          </div>
        )}
        <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(20,13,8,.9)_0%,rgba(20,13,8,.55)_38%,rgba(20,13,8,.05)_70%)]" />
        <div className="absolute inset-x-0 bottom-0 h-[45%] bg-[linear-gradient(to_bottom,transparent,rgba(20,13,8,.85)_60%,#140d08)]" />
        <div className="grain absolute inset-0" />
      </div>

      <div className="wrap flex flex-1 flex-col justify-end pb-8 pt-28 md:pb-10">

        <h1 className="display text-[clamp(5.2rem,17vw,17rem)] text-paper">
          <span className="sr-only">Teddy&apos;s Wings</span>
          <Letters text="TEDDY'S" delay={0.2} />
          <Letters text="WINGS" delay={0.5} className="text-honey" />
        </h1>

        {/* Barra inferior en 3 zonas */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, ease, delay: 0.95 }}
          className="mt-8 grid gap-6 border-t border-line pt-6 md:mt-10 lg:grid-cols-[1fr_auto_1fr] lg:items-center lg:gap-10"
        >
          <p className="max-w-[34ch] text-[0.98rem] leading-relaxed text-taupe">
            Hechas al momento. Salsas propias. Puntos con la App.
          </p>

          <dl className="flex items-stretch divide-x divide-line">
            {stats.map((s) => (
              <div key={s.l} className="flex flex-col px-5 first:pl-0 last:pr-0 sm:px-7">
                <dt className="sr-only">{s.l}</dt>
                <dd className="display text-[2.1rem] text-paper">
                  {s.v}
                  {s.u && <span className="ml-1 text-honey">{s.u}</span>}
                </dd>
                <dd className="eyebrow mt-1 !text-[0.7rem] text-taupe" aria-hidden>{s.l}</dd>
              </div>
            ))}
          </dl>

          <div className="flex flex-col gap-3 sm:flex-row lg:justify-self-end">
            <MagneticButton href="#menu" variant="outline" size="lg">Ver menú</MagneticButton>
            <MagneticButton href={store} external size="lg">
              Descarga la app
              <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden><path d="M7 17 17 7M9 7h8v8" /></svg>
            </MagneticButton>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
