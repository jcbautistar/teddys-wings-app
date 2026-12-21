"use client";
import { useRef } from "react";
import { gsap, useGSAP, prefersReducedMotion } from "@/lib/gsap";
import { RATING } from "@/data/reviews";

type Metric = { value: string; unit?: string; label: string; sweep?: boolean };

const metrics: Metric[] = [
  { value: "+50,000", label: "Platillos servidos" },
  { value: "22", unit: "salsas", label: "Salsas de la casa" },
  { value: RATING, unit: "★", label: "Calificación en la App Store", sweep: true },
  { value: "100", unit: "%", label: "Puntos canjeables en la App" },
];

const DIGITS = "0123456789";

/** Un rodillo vertical por dígito: 0→9 dos vueltas y frena en el valor final. */
function Odometer({ value }: { value: string }) {
  return (
    <span className="-my-[0.12em] inline-flex items-start" aria-hidden>
      {Array.from(value).map((ch, i) =>
        /\d/.test(ch) ? (
          <span key={i} className="relative inline-block h-[1.2em] overflow-hidden leading-[1.2em]">
            <span className="invisible">{ch}</span>
            <span data-reel data-final={ch} className="absolute inset-x-0 top-0 flex flex-col items-center will-change-transform">
              {Array.from({ length: 3 }).flatMap((_, k) =>
                DIGITS.split("").map((d) => (
                  <span key={`${k}-${d}`} className="block h-[1.2em] leading-[1.2em]">{d}</span>
                )),
              )}
            </span>
          </span>
        ) : (
          <span key={i} className="inline-block h-[1.2em] leading-[1.2em]">{ch}</span>
        ),
      )}
    </span>
  );
}

export default function Metrics() {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const reels = gsap.utils.toArray<HTMLElement>("[data-reel]");
      const target = (el: HTMLElement) => -((20 + Number(el.dataset.final)) / 30) * 100;
      const sweep = root.current!.querySelector<HTMLElement>("[data-sweep]");

      if (prefersReducedMotion()) {
        reels.forEach((el) => gsap.set(el, { yPercent: target(el) }));
        gsap.set(sweep, { scaleX: 1, scaleY: 0.035 });
        return;
      }

      gsap.set(reels, { yPercent: 0 });
      gsap.set(sweep, { scaleX: 0, scaleY: 1, transformOrigin: "left bottom" });

      const tl = gsap.timeline({
        scrollTrigger: { trigger: root.current, start: "top 78%", toggleActions: "play none none reverse" },
      });

      // Barrido dorado en la 3ra columna → se contrae en barra de progreso
      tl.to(sweep, { scaleX: 1, duration: 0.55, ease: "power3.inOut" }, 0)
        .to(sweep, { scaleY: 0.035, duration: 0.7, ease: "expo.inOut" }, 0.6);

      reels.forEach((el, i) => {
        tl.fromTo(
          el,
          { yPercent: 0, filter: "blur(0px)" },
          {
            yPercent: target(el),
            duration: 1.9 + (i % 4) * 0.12,
            ease: "expo.out",
            keyframes: { filter: ["blur(0px)", "blur(3px)", "blur(2px)", "blur(0px)"] },
          },
          0.15 + i * 0.05,
        );
      });
    },
    { scope: root },
  );

  return (
    <section ref={root} className="relative border-y border-line bg-espresso-2" aria-label="Teddy's Wings en números">
      <div className="wrap">
        <dl className="grid grid-cols-2 lg:grid-cols-4">
          {metrics.map((m, i) => (
            <div
              key={m.label}
              className={`relative flex flex-col justify-between gap-6 overflow-hidden py-12 pr-4 md:py-16 md:pr-8 ${["pl-0", "pl-4 md:pl-8", "pl-0 lg:pl-8", "pl-4 md:pl-8"][i]} ${
                i % 2 === 1 ? "border-l border-line" : ""
              } ${i > 1 ? "border-t border-line lg:border-t-0" : ""} ${i === 2 ? "lg:border-l lg:border-line" : ""}`}
            >
              {m.sweep && (
                <span
                  data-sweep
                  aria-hidden
                  className="absolute inset-x-0 bottom-0 top-0 z-10 bg-[linear-gradient(90deg,#c18f53,#f2ba63)] shadow-[0_0_24px_rgba(242,186,99,.8)]"
                />
              )}
              <dt className="eyebrow relative text-taupe">{m.label}</dt>
              <dd className="display relative flex items-baseline gap-2 text-[clamp(2.6rem,6.2vw,6.25rem)] text-paper">
                <span className="sr-only">{m.value} {m.unit}</span>
                <Odometer value={m.value} />
                {m.unit && (
                  <span className={`text-honey ${m.unit.length > 2 ? "font-sans text-[0.22em] font-semibold uppercase tracking-[0.18em]" : "text-[0.55em]"}`} aria-hidden>
                    {m.unit}
                  </span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
