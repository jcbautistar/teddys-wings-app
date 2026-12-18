"use client";
import Image from "next/image";
import { useRef } from "react";
import { gsap, useGSAP, prefersReducedMotion } from "@/lib/gsap";
import { media } from "@/config/media";
import AppPassMock from "./AppPassMock";

const steps = [
  {
    n: "01",
    badge: "SMASH",
    title: "Smash doble al momento",
    text: "Bola de Angus 100 % res aplastada en plancha ardiente. Costra dorada, centro jugoso.",
    img: "/products/teddy-burger.webp",
    w: 728, h: 618,
  },
  {
    n: "02",
    badge: "22 SALSAS",
    title: "22 salsas de autor",
    text: "Del mango habanero al mezcal. Glaseadas al momento, combínalas como quieras.",
    img: "/products/alitas-boneless.webp",
    w: 625, h: 836,
  },
  {
    n: "03",
    badge: "APP VIP",
    title: "Puntos en cada visita",
    text: "Escanea tu QR en caja, suma puntos y canjéalos por recompensas exclusivas.",
    img: null,
    w: 0, h: 0,
  },
];

const offsets = ["md:mt-0", "md:mt-16 lg:mt-24", "md:mt-32 lg:mt-48"];

export default function Ritual() {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      if (prefersReducedMotion()) return;
      const mm = gsap.matchMedia();
      mm.add("(min-width: 1024px)", () => {
        gsap.utils.toArray<HTMLElement>("[data-par]").forEach((el, i) => {
          gsap.fromTo(el, { yPercent: 6 + i * 4 }, {
            yPercent: -(4 + i * 4),
            ease: "none",
            scrollTrigger: { trigger: root.current, start: "top bottom", end: "bottom top", scrub: true },
          });
        });
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} id="ritual" className="relative bg-espresso py-28 md:py-40" aria-labelledby="ritual-h">
      <div className="wrap">
        <div className="grid gap-8 lg:grid-cols-[1.3fr_1fr] lg:items-end">
          <h2 id="ritual-h" className="display text-[clamp(3.2rem,8vw,8.5rem)]">
            <span className="block text-cream">Tres pasos.</span>
            <span className="block text-honey">Cero atajos.</span>
          </h2>
          <p className="max-w-[40ch] text-[1.05rem] leading-relaxed text-taupe lg:justify-self-end lg:pb-3">
            Nada se prepara antes de que lo pidas. La carne toca la plancha, la salsa se mezcla y tus
            puntos caen en la App en el mismo minuto.
          </p>
        </div>

        <ol className="mt-20 grid gap-16 md:mt-28 md:grid-cols-3 md:gap-6 lg:gap-8">
          {steps.map((s, i) => (
            <li key={s.n} className={`${offsets[i]}`}>
              <article data-par className="group relative">
                {/* Número monumental superpuesto */}
                <span
                  className="display pointer-events-none absolute -left-1 -top-[0.42em] z-20 text-[clamp(5rem,8vw,8.5rem)] text-honey drop-shadow-[0_8px_24px_rgba(0,0,0,.6)]"
                  aria-hidden
                >
                  {s.n}
                </span>
                <div className="relative overflow-hidden rounded-[22px] border border-line bg-cocoa">
                  <div className="relative aspect-[4/5]">
                    <div className="absolute inset-0 bg-[radial-gradient(70%_60%_at_50%_55%,rgba(242,186,99,.28),transparent_70%)]" />
                    {media.ritualVideos[i] ? (
                      <video className="absolute inset-0 h-full w-full object-cover" src={media.ritualVideos[i]!} poster={media.ritualVideos[i]!.replace(".mp4", "-poster.jpg")} autoPlay muted loop playsInline preload="metadata" aria-label={s.title} />
                    ) : s.img ? (
                      <div className="drift absolute inset-0 flex items-center justify-center p-8" style={{ animationDelay: `${-i * 2.3}s` }}>
                        <Image src={s.img} alt={s.title} width={s.w} height={s.h} sizes="(min-width:768px) 30vw, 90vw" className="h-auto max-h-full w-full object-contain transition-transform duration-500 ease-[var(--ease-out)] drop-shadow-[0_30px_40px_rgba(0,0,0,.6)] group-hover:scale-[1.03]" />
                      </div>
                    ) : (
                      <div className="drift absolute inset-0 flex items-center justify-center p-10" style={{ animationDelay: "-4.6s" }}>
                        <div className="aspect-[3/4] w-[78%] -rotate-3 shadow-[0_40px_60px_-20px_rgba(0,0,0,.8)] transition-transform duration-500 ease-[var(--ease-out)] group-hover:rotate-0">
                          <AppPassMock />
                        </div>
                      </div>
                    )}
                    <span className="eyebrow absolute bottom-4 right-4 rounded-full border border-line bg-espresso/70 px-3 py-1.5 !text-[0.7rem] text-cream backdrop-blur">
                      {s.badge}
                    </span>
                  </div>
                </div>
                <h3 className="display mt-7 text-[clamp(1.7rem,2.4vw,2.3rem)] text-paper">{s.title}</h3>
                <p className="mt-3 max-w-[36ch] text-[0.98rem] leading-relaxed text-taupe">{s.text}</p>
              </article>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
