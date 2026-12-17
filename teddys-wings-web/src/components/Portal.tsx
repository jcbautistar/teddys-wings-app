"use client";
import Image from "next/image";
import { useRef } from "react";
import { gsap, useGSAP, ScrollTrigger, prefersReducedMotion } from "@/lib/gsap";
import { media } from "@/config/media";

/**
 * Portal tipográfico: "TEDDY'S" actúa como máscara sobre la toma macro. Con el scroll
 * (pin + scrub, 100 % reversible) el texto escala hasta atravesar la letra y abrir la toma
 * a pantalla completa. Si `media.portalSequence` está definido, la toma se dibuja en <canvas>
 * cuadro por cuadro con el progreso del scroll.
 */
export default function Portal() {
  const root = useRef<HTMLElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const text = useRef<SVGTextElement>(null);
  const shot = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useGSAP(
    () => {
      const seq = media.portalSequence;
      let drawFrame: ((p: number) => void) | null = null;

      if (seq && canvas.current) {
        const ctx = canvas.current.getContext("2d")!;
        const frames: HTMLImageElement[] = [];
        for (let i = 1; i <= seq.frames; i++) {
          const img = new window.Image();
          img.src = `${seq.path}${String(i).padStart(seq.pad, "0")}.${seq.ext}`;
          frames.push(img);
        }
        drawFrame = (p) => {
          const img = frames[Math.min(seq.frames - 1, Math.round(p * (seq.frames - 1)))];
          if (!img?.complete || !img.naturalWidth) return;
          const c = canvas.current!;
          const dpr = Math.min(window.devicePixelRatio, 2);
          if (c.width !== c.clientWidth * dpr) { c.width = c.clientWidth * dpr; c.height = c.clientHeight * dpr; }
          const s = Math.max(c.width / img.naturalWidth, c.height / img.naturalHeight);
          const w = img.naturalWidth * s, h = img.naturalHeight * s;
          ctx.drawImage(img, (c.width - w) / 2, (c.height - h) / 2, w, h);
        };
        frames[0].onload = () => drawFrame?.(0);
      }

      if (prefersReducedMotion()) {
        gsap.set(svg.current, { opacity: 0 });
        gsap.set(head.current, { opacity: 1, y: 0 });
        drawFrame?.(1);
        return;
      }

      // Origen del zoom: dentro del asta de la segunda "D" para atravesar la letra
      const origin = () => {
        const t = text.current!;
        const fs = parseFloat(getComputedStyle(t).fontSize);
        try {
          const p = t.getStartPositionOfChar(3);
          return `${p.x + fs * 0.075}px ${window.innerHeight / 2}px`;
        } catch {
          return "50% 50%";
        }
      };

      const tl = gsap.timeline({
        defaults: { ease: "none" },
        scrollTrigger: {
          trigger: root.current,
          start: "top top",
          end: "+=220%",
          pin: true,
          scrub: 1,
          anticipatePin: 1,
          invalidateOnRefresh: true,
          onUpdate: (self) => drawFrame?.(self.progress),
        },
      });

      tl.set(svg.current, { transformOrigin: origin }, 0)
        .fromTo(svg.current, { scale: 1 }, { scale: 70, ease: "power2.in", duration: 0.78 }, 0.06)
        .fromTo(shot.current, { scale: 1.25 }, { scale: 1, duration: 0.85 }, 0)
        .to(svg.current, { opacity: 0, duration: 0.08 }, 0.76)
        .fromTo(head.current, { opacity: 0, y: 40 }, { opacity: 1, y: 0, ease: "power3.out", duration: 0.16 }, 0.8)
        .to({}, { duration: 0.06 });

      const onLoad = () => ScrollTrigger.refresh();
      document.fonts?.ready.then(onLoad);
    },
    { scope: root },
  );

  return (
    <section ref={root} className="relative h-[100svh] overflow-hidden bg-espresso-2" aria-labelledby="portal-h">
      {/* Toma macro (debajo de la máscara) */}
      <div ref={shot} className="absolute inset-0 will-change-transform" aria-hidden>
        <div className="absolute inset-0 bg-[radial-gradient(70%_70%_at_50%_55%,#c18f53_0%,#6b4526_45%,#261910_100%)]" />
        {media.portalVideo ? (
          <video className="absolute inset-0 h-full w-full object-cover" src={media.portalVideo} autoPlay muted loop playsInline />
        ) : media.portalSequence ? (
          <canvas ref={canvas} className="absolute inset-0 h-full w-full" />
        ) : (
          <>
            <div className="drift absolute inset-0 flex items-center justify-center">
              <Image src="/products/golden-burger.webp" alt="" width={1258} height={925} sizes="120vw" className="h-auto w-[135vw] max-w-none drop-shadow-[0_60px_80px_rgba(0,0,0,.6)] md:w-[86vw]" />
            </div>
            <div className="absolute inset-0 bg-[radial-gradient(80%_80%_at_50%_50%,transparent_40%,rgba(20,13,8,.55)_100%)]" />
          </>
        )}
        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-[linear-gradient(to_bottom,transparent,rgba(20,13,8,.85))]" />
      </div>

      {/* Máscara tipográfica */}
      <svg ref={svg} className="absolute inset-0 h-full w-full will-change-transform" aria-hidden>
        <defs>
          <mask id="portal-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
            <rect width="100%" height="100%" fill="white" />
            <text
              ref={text}
              x="50%"
              y="50%"
              textAnchor="middle"
              dominantBaseline="central"
              fill="black"
              className="font-display text-[23vw] md:text-[26vw]"
              style={{ fontFamily: "var(--font-anton)" }}
            >
              TEDDY&apos;S
            </text>
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="#191009" mask="url(#portal-mask)" />
      </svg>

      <div ref={head} className="wrap absolute inset-x-0 bottom-0 pb-28 opacity-0 md:pb-20">
        <h2 id="portal-h" className="display text-[clamp(3.4rem,9vw,9.5rem)]">
          <span className="block text-cream">Hecha para</span>
          <span className="block text-honey">obsesionarte.</span>
        </h2>
      </div>
    </section>
  );
}
