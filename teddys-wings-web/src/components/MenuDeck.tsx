"use client";
import Image from "next/image";
import { useRef, type CSSProperties } from "react";
import { gsap, useGSAP, prefersReducedMotion } from "@/lib/gsap";
import { menuCards, type MenuCard } from "@/data/menu";
import { useFlyToApp } from "./FlyToApp";

const N = menuCards.length;
const mid = (N - 1) / 2;
const ROT = 4.2; // grados por carta desde el centro
const rotOf = (i: number) => (i - mid) * ROT;

function CardFront({ c, sizes }: { c: MenuCard; sizes: string }) {
  return (
    <div className="relative h-full w-full">
      {c.badge && (
        <span className="absolute -top-3 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-paper px-3 py-1.5 text-[0.7rem] font-bold tracking-[0.18em] text-espresso shadow-[0_8px_20px_-6px_rgba(0,0,0,.7)]">
          ★ {c.badge}
        </span>
      )}
      <div className="flex h-full w-full flex-col overflow-hidden rounded-[22px] border border-line bg-[linear-gradient(170deg,#3b281a_0%,#261910_55%,#1c120b_100%)]">
        <div className="relative h-[54%] shrink-0">
          <div className="absolute inset-0 bg-[radial-gradient(60%_60%_at_50%_60%,rgba(242,186,99,.35),transparent_72%)]" />
          <Image
            src={c.img}
            alt=""
            fill
            sizes={sizes}
            className="object-contain p-4 pt-6 drop-shadow-[0_18px_22px_rgba(0,0,0,.65)]"
          />
        </div>
        <div className="flex flex-1 flex-col px-4 pb-4 pt-2">
          <h3 className="display text-[1.55rem] leading-[0.95] text-paper">{c.name}</h3>
          <p className="mt-2 line-clamp-2 text-[0.76rem] leading-snug text-taupe">{c.line}</p>
          <span className="mt-auto self-start rounded-full bg-honey px-3 py-1.5 text-[0.7rem] font-bold tracking-[0.16em] text-espresso">
            {c.pill}
          </span>
        </div>
      </div>
    </div>
  );
}

function CardBack() {
  return (
    <div className="relative h-full w-full overflow-hidden rounded-[22px] bg-[linear-gradient(150deg,#f2ba63_0%,#c18f53_100%)] p-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,.35)]">
      <div className="relative flex h-full w-full flex-col items-center justify-center rounded-[16px] border border-espresso/25">
        <div className="absolute inset-2 rounded-[12px] border border-espresso/10" />
        <Image src="/brand/logo.webp" alt="" width={120} height={120} className="relative aspect-square h-auto w-[46%] rounded-full shadow-[0_10px_30px_-8px_rgba(20,13,8,.6)]" />
        <span className="display relative mt-4 text-[0.95rem] tracking-[0.2em] text-espresso">Teddy&apos;s Wings</span>
      </div>
    </div>
  );
}

export default function MenuDeck() {
  const root = useRef<HTMLElement>(null);
  const deck = useRef<HTMLDivElement>(null);
  const cursor = useRef<HTMLDivElement>(null);
  const fly = useFlyToApp();

  useGSAP(
    () => {
      const reduce = prefersReducedMotion();
      const mm = gsap.matchMedia();

      mm.add("(min-width: 1024px)", () => {
        const slots = gsap.utils.toArray<HTMLElement>("[data-slot]");
        const flippers = gsap.utils.toArray<HTMLElement>("[data-flip]");
        const layout = () => {
          const W = deck.current!.clientWidth;
          const w = slots[0].offsetWidth;
          return { spacing: Math.min(((W - w) / (N - 1)) * 0.94, w * 0.9), arc: w * 0.06 };
        };
        const fanX = (i: number) => (i - mid) * layout().spacing;
        const fanY = (i: number) => Math.pow(Math.abs(i - mid), 1.8) * layout().arc;

        // Mazo compacto boca abajo
        gsap.set(slots, {
          x: (i) => (i - mid) * 1.6,
          y: (i) => -i * 2.2,
          rotation: (i) => (i - mid) * 1.4,
          zIndex: (i) => i + 1,
        });
        gsap.set(flippers, { rotationY: 180 });

        if (reduce) {
          gsap.set(slots, { x: fanX, y: fanY, rotation: rotOf, zIndex: (i) => N - Math.abs(Math.round(i - mid)) });
          gsap.set(flippers, { rotationY: 0 });
          return;
        }

        const tl = gsap.timeline({
          paused: true,
          defaults: { overwrite: "auto" },
          scrollTrigger: {
            trigger: deck.current,
            start: "top 72%",
            end: "bottom top",
            toggleActions: "play none none reverse",
            invalidateOnRefresh: true,
          },
        });
        tl.to(slots, {
          x: fanX,
          y: fanY,
          rotation: rotOf,
          zIndex: (i) => N - Math.abs(Math.round(i - mid)),
          duration: 1.35,
          ease: "power3.inOut",
          stagger: { each: 0.035, from: "center" },
        }, 0)
          .to(flippers, {
            rotationY: 0,
            duration: 1.05,
            ease: "power2.inOut",
            stagger: 0.085,
          }, 0.2);
      });

      // Cursor personalizado
      mm.add("(min-width: 1024px) and (hover: hover) and (pointer: fine)", () => {
        const c = cursor.current!;
        const xTo = gsap.quickTo(c, "x", { duration: 0.45, ease: "power3.out" });
        const yTo = gsap.quickTo(c, "y", { duration: 0.45, ease: "power3.out" });
        const sec = root.current!;
        const move = (e: PointerEvent) => {
          xTo(e.clientX);
          yTo(e.clientY);
          const onCard = (e.target as HTMLElement).closest("[data-slot]");
          gsap.to(c, { scale: onCard ? 2.1 : 1, duration: 0.35, ease: "power3.out", overwrite: "auto" });
          c.dataset.card = onCard ? "1" : "0";
        };
        const enter = (e: PointerEvent) => {
          gsap.set(c, { x: e.clientX, y: e.clientY });
          gsap.to(c, { opacity: 1, duration: 0.25 });
        };
        const leave = () => gsap.to(c, { opacity: 0, duration: 0.25 });
        sec.addEventListener("pointermove", move);
        sec.addEventListener("pointerenter", enter);
        sec.addEventListener("pointerleave", leave);
        return () => {
          sec.removeEventListener("pointermove", move);
          sec.removeEventListener("pointerenter", enter);
          sec.removeEventListener("pointerleave", leave);
        };
      });

      return () => mm.revert();
    },
    { scope: root },
  );

  const onPick = (c: MenuCard, el: HTMLElement) => {
    fly(c.img, el.getBoundingClientRect());
  };

  return (
    <section ref={root} id="menu" className="cursor-zone relative overflow-hidden bg-espresso py-28 md:py-36" aria-labelledby="menu-h">
      <div className="pointer-events-none absolute inset-x-0 top-1/3 h-[60%] bg-[radial-gradient(50%_50%_at_50%_50%,rgba(193,143,83,.14),transparent_70%)]" aria-hidden />

      <div className="wrap relative text-center">
        <h2 id="menu-h" className="display text-[clamp(3.4rem,9vw,9rem)]">
          <span className="text-cream">Elige tu </span>
          <span className="text-honey">antojo</span>
        </h2>
      </div>

      {/* Escritorio: mazo 3D en abanico */}
      <div ref={deck} className="wrap relative mt-16 hidden h-[clamp(430px,33vw,490px)] lg:block">
        <ul className="relative h-full w-full" aria-label="Platillos destacados">
          {menuCards.map((c, i) => (
            <li
              key={c.id}
              data-slot
              className="slot absolute left-1/2 top-[6%] w-[var(--cw)] hover:!z-50 focus-within:!z-50"
              style={{ "--unrotate": `${-rotOf(i)}deg`, "--cw": "clamp(180px,14.2vw,222px)", marginLeft: "calc(var(--cw) / -2)" } as CSSProperties}
            >
              <button
                type="button"
                onClick={(e) => onPick(c, e.currentTarget)}
                className="card-3d block aspect-[5/7] w-full rounded-[22px] text-left outline-offset-8"
                aria-label={`${c.name}: ${c.pill}. Toca para sumar puntos en la App`}
              >
                <div className="lift relative h-full w-full">
                  <div className="lift-glow pointer-events-none absolute -inset-px rounded-[23px] opacity-0 shadow-[0_0_0_1px_rgba(242,186,99,.7),0_0_40px_6px_rgba(242,186,99,.35),0_40px_70px_-20px_rgba(0,0,0,.9)]" />
                  <div data-flip className="flipper relative h-full w-full shadow-[0_30px_60px_-25px_rgba(0,0,0,.85)]">
                    <div className="face absolute inset-0">
                      <CardFront c={c} sizes="240px" />
                    </div>
                    <div className="face face-back absolute inset-0">
                      <CardBack />
                    </div>
                  </div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <p className="eyebrow relative mt-4 hidden text-center text-taupe/80 lg:block" aria-hidden>
        Pasa el mouse por las cartas · Toca para sumar puntos
      </p>

      {/* Móvil / tablet: carrusel táctil con snap */}
      <div className="mt-12 lg:hidden">
        <ul
          className="flex snap-x snap-mandatory gap-4 overflow-x-auto px-[var(--gutter)] pb-6 pt-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          style={{ scrollPaddingInline: "var(--gutter)" }}
          aria-label="Platillos destacados"
        >
          {menuCards.map((c) => (
            <li key={c.id} className="w-[72vw] max-w-[280px] shrink-0 snap-start">
              <button
                type="button"
                onClick={(e) => onPick(c, e.currentTarget)}
                className="btn block aspect-[5/7] w-full text-left"
                aria-label={`${c.name}: ${c.pill}. Toca para sumar puntos en la App`}
              >
                <CardFront c={c} sizes="280px" />
              </button>
            </li>
          ))}
        </ul>
        <p className="eyebrow mt-2 text-center text-taupe/80" aria-hidden>Desliza · Toca para sumar puntos</p>
      </div>

      {/* Cursor dorado */}
      <div
        ref={cursor}
        aria-hidden
        className="pointer-events-none fixed left-0 top-0 z-[70] -ml-5 -mt-5 hidden size-10 rounded-full border border-honey bg-honey/10 opacity-0 mix-blend-screen lg:block"
      />
    </section>
  );
}
