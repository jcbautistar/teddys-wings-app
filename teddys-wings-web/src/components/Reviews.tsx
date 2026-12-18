import { RATING, reviews, type Review } from "@/data/reviews";
import { links } from "@/config/links";

const tones = [
  "bg-[linear-gradient(135deg,#f2ba63,#c18f53)] text-espresso",
  "bg-[linear-gradient(135deg,#3b281a,#6b4526)] text-cream",
  "bg-[linear-gradient(135deg,#e8dbc8,#ccc5b7)] text-espresso",
];

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

function Stars({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex gap-0.5 text-honey ${className}`} aria-label="5 de 5 estrellas" role="img">
      {Array.from({ length: 5 }).map((_, i) => (
        <svg key={i} viewBox="0 0 20 20" className="size-4" fill="currentColor" aria-hidden>
          <path d="M10 1.5l2.6 5.5 6 .7-4.5 4.1 1.2 6L10 14.8 4.7 17.8l1.2-6L1.4 7.7l6-.7z" />
        </svg>
      ))}
    </span>
  );
}

function Card({ r, i }: { r: Review; i: number }) {
  return (
    <figure className="flex w-[300px] shrink-0 flex-col justify-between gap-6 rounded-[22px] border border-line bg-cocoa p-6 transition-colors duration-300 hover:border-honey/30 md:w-[380px] md:p-7">
      <div>
        <Stars />
        <blockquote className="mt-4 text-[0.98rem] leading-relaxed text-cream">“{r.text}”</blockquote>
      </div>
      <figcaption className="flex items-center gap-3">
        <span className={`grid size-10 place-items-center rounded-full text-[0.72rem] font-bold ${tones[i % 3]}`} aria-hidden>
          {initials(r.name)}
        </span>
        <span className="flex flex-col">
          <span className="text-[0.86rem] font-semibold text-paper">{r.name}</span>
          <span className="text-[0.75rem] text-taupe">{r.source}</span>
        </span>
      </figcaption>
    </figure>
  );
}

function Row({ items, offset, reverse, dur }: { items: Review[]; offset: number; reverse?: boolean; dur: string }) {
  return (
    <div className="marquee marquee-mask overflow-hidden">
      <div className={`marquee-track flex w-max gap-5 ${reverse ? "reverse" : ""}`} style={{ ["--dur" as string]: dur }}>
        {[...items, ...items].map((r, i) => (
          <div key={i} aria-hidden={i >= items.length}>
            <Card r={r} i={offset + (i % items.length)} />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Reviews() {
  const half = Math.ceil(reviews.length / 2);
  return (
    <section id="resenas" className="relative bg-espresso py-28 md:py-40" aria-labelledby="rev-h">
      <div className="wrap grid gap-10 md:grid-cols-[1fr_auto] md:items-end">
        <h2 id="rev-h" className="display text-[clamp(3.4rem,9vw,9rem)]">
          <span className="block text-cream">La gente</span>
          <span className="block text-honey">habla.</span>
        </h2>
        <div className="flex items-end gap-5 md:text-right">
          <span className="display text-[clamp(5rem,10vw,9.5rem)] leading-[0.8] text-honey">{RATING}</span>
          <div className="flex flex-col gap-2 pb-1 md:items-end">
            <Stars />
            <span className="text-[0.9rem] text-taupe">Calificación en la App Store</span>
          </div>
        </div>
      </div>

      {reviews.length >= 6 ? (
        <div className="mt-16 flex flex-col gap-5 md:mt-24">
          <Row items={reviews.slice(0, half)} offset={0} dur="70s" />
          <Row items={reviews.slice(half)} offset={half} reverse dur="80s" />
        </div>
      ) : reviews.length > 0 ? (
        <div className="wrap mt-16 md:mt-24">
          <div className="flex snap-x gap-5 overflow-x-auto pb-2 [scrollbar-width:none]">
            {reviews.map((r, i) => (
              <div key={i} className="snap-start">
                <Card r={r} i={i} />
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="wrap mt-14 flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between md:mt-16">
        <p className="max-w-[46ch] text-[1rem] leading-relaxed text-taupe">
          ¿Ya probaste la Smash Teddy? Cuéntale a todos en Google Maps.
        </p>
        <a
          href={links.googleMaps}
          target="_blank"
          rel="noopener noreferrer"
          className="btn fill-btn inline-flex h-12 items-center gap-2 rounded-full border border-cream/30 px-6 text-[0.74rem] font-semibold uppercase tracking-[0.16em] text-paper"
        >
          Califícanos en Google
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden><path d="M7 17 17 7M9 7h8v8" /></svg>
        </a>
      </div>
    </section>
  );
}
