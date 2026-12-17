"use client";
import { motion, useMotionValue, useSpring, useReducedMotion } from "framer-motion";
import { useRef, type ReactNode, type PointerEvent } from "react";

type Props = {
  href: string;
  children: ReactNode;
  variant?: "solid" | "outline";
  size?: "sm" | "md" | "lg";
  className?: string;
  external?: boolean;
  strength?: number;
  ariaLabel?: string;
};

const spring = { stiffness: 220, damping: 18, mass: 0.4 };

/** Botón píldora con atracción magnética (resorte interrumpible). */
export default function MagneticButton({
  href, children, variant = "solid", size = "md", className = "", external, strength = 0.35, ariaLabel,
}: Props) {
  const ref = useRef<HTMLAnchorElement>(null);
  const reduce = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, spring);
  const sy = useSpring(y, spring);
  const ix = useSpring(useMotionValue(0), spring);
  const iy = useSpring(useMotionValue(0), spring);

  const onMove = (e: PointerEvent) => {
    if (reduce || !ref.current || e.pointerType !== "mouse") return;
    const r = ref.current.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    x.set(dx * strength);
    y.set(dy * strength);
    ix.set(dx * strength * 0.35);
    iy.set(dy * strength * 0.35);
  };
  const onLeave = () => { x.set(0); y.set(0); ix.set(0); iy.set(0); };

  const sizes = {
    sm: "h-11 px-5 text-[0.7rem]",
    md: "h-12 px-6 text-[0.74rem]",
    lg: "h-14 px-8 text-[0.78rem]",
  }[size];
  const look =
    variant === "solid"
      ? "bg-honey text-espresso hover:bg-[#f6c77f] shadow-[0_12px_28px_-14px_rgba(0,0,0,.9)]"
      : "border border-cream/40 text-paper hover:border-cream hover:bg-cream/5";

  return (
    <motion.a
      ref={ref}
      href={href}
      aria-label={ariaLabel}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      style={{ x: sx, y: sy }}
      className={`btn inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-semibold uppercase tracking-[0.16em] ${sizes} ${look} ${className}`}
    >
      <motion.span style={{ x: ix, y: iy }} className="inline-flex items-center gap-2 whitespace-nowrap">
        {children}
      </motion.span>
    </motion.a>
  );
}
