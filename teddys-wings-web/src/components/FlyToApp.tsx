"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useStoreLink } from "@/lib/store-link";

type FlyFn = (img: string, from: DOMRect) => void;
const FlyCtx = createContext<FlyFn>(() => {});
export const useFlyToApp = () => useContext(FlyCtx);

/**
 * "Vuelo a la App": al tocar una carta del menú, la foto del producto vuela en arco
 * hasta el botón flotante, que responde con un pulso y la etiqueta "+ PUNTOS".
 */
export function FlyProvider({ children }: { children: ReactNode }) {
  const store = useStoreLink();
  const target = useRef<HTMLAnchorElement>(null);
  const [visible, setVisible] = useState(false);
  const [bump, setBump] = useState(0);
  const reduce = useReducedMotion();

  useEffect(() => {
    const onScroll = () => {
      const nearEnd = window.scrollY + window.innerHeight > document.documentElement.scrollHeight - window.innerHeight * 0.6;
      setVisible(window.scrollY > window.innerHeight * 0.9 && !nearEnd);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const fly = useCallback<FlyFn>(
    (img, from) => {
      setVisible(true);
      requestAnimationFrame(() => {
        const to = target.current?.getBoundingClientRect();
        if (!to) return;
        if (reduce) { setBump((b) => b + 1); return; }
        const size = Math.min(from.width, from.height, 220);
        const el = document.createElement("img");
        el.src = img;
        el.alt = "";
        Object.assign(el.style, {
          position: "fixed",
          left: `${from.left + from.width / 2 - size / 2}px`,
          top: `${from.top + from.height / 2 - size / 2}px`,
          width: `${size}px`,
          height: `${size}px`,
          objectFit: "contain",
          zIndex: "90",
          pointerEvents: "none",
          filter: "drop-shadow(0 20px 30px rgba(0,0,0,.6))",
        });
        document.body.appendChild(el);
        const dx = to.left + to.width / 2 - (from.left + from.width / 2);
        const dy = to.top + to.height / 2 - (from.top + from.height / 2);
        const anim = el.animate(
          [
            { transform: "translate(0,0) scale(1) rotate(0deg)", opacity: 1 },
            { transform: `translate(${dx * 0.45}px, ${dy * 0.15 - 140}px) scale(.62) rotate(-12deg)`, opacity: 1, offset: 0.45 },
            { transform: `translate(${dx}px, ${dy}px) scale(.12) rotate(-24deg)`, opacity: 0.2 },
          ],
          { duration: 900, easing: "cubic-bezier(0.77, 0, 0.175, 1)", fill: "forwards" },
        );
        anim.onfinish = () => { el.remove(); setBump((b) => b + 1); };
      });
    },
    [reduce],
  );

  return (
    <FlyCtx.Provider value={fly}>
      {children}
      <AnimatePresence>
        {visible && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.96 }}
            transition={{ duration: 0.45, ease: [0.23, 1, 0.32, 1] }}
            className="fixed bottom-4 right-4 z-[80] md:bottom-6 md:right-6"
          >
            <motion.a
              ref={target}
              key={bump}
              href={store}
              target="_blank"
              rel="noopener noreferrer"
              animate={bump ? { scale: [1, 1.12, 1] } : undefined}
              transition={{ duration: 0.5, ease: [0.23, 1, 0.32, 1] }}
              className="btn relative flex h-14 items-center gap-3 rounded-full border border-honey/40 bg-espresso/85 pl-2 pr-5 text-paper shadow-[0_20px_50px_-15px_rgba(0,0,0,.8)] backdrop-blur-md"
              aria-label="Descarga la App de Teddy's Wings y canjea tus puntos"
            >
              <span className="grid size-10 place-items-center rounded-full bg-honey text-espresso">
                <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M12 3v12m0 0 4.5-4.5M12 15l-4.5-4.5M5 21h14" />
                </svg>
              </span>
              <span className="flex flex-col leading-tight">
                <span className="eyebrow !text-[0.7rem] text-honey">App oficial</span>
                <span className="text-[0.8rem] font-semibold">Descarga y canjea</span>
              </span>
              <AnimatePresence>
                {bump > 0 && (
                  <motion.span
                    key={`pts-${bump}`}
                    initial={{ opacity: 0, y: 6, scale: 0.9 }}
                    animate={{ opacity: [0, 1, 1, 0], y: [6, -30, -38, -46], scale: 1 }}
                    transition={{ duration: 1.4, ease: [0.23, 1, 0.32, 1] }}
                    className="pointer-events-none absolute -top-2 right-3 rounded-full bg-honey px-3 py-1 text-[0.7rem] font-bold tracking-wider text-espresso"
                  >
                    + PUNTOS
                  </motion.span>
                )}
              </AnimatePresence>
            </motion.a>
          </motion.div>
        )}
      </AnimatePresence>
    </FlyCtx.Provider>
  );
}
