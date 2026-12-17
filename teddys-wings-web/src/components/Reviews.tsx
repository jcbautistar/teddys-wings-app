import { RATING, REVIEW_COUNT, reviewsBottom, reviewsTop, type Review } from "@/data/reviews";

const tones = [
  "bg-[linear-gradient(135deg,#f2ba63,#c18f53)] text-espresso",
  "bg-[linear-gradient(135deg,#3b281a,#6b4526)] text-cream",
  "bg-[linear-gradient(135deg,#e8dbc8,#ccc5b7)] text-espresso",
];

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

function Card({ r }: { r: Review }) {
  return (
    <figure className="flex w-[300px] shrink-0 flex-col justify-between gap-6 rounded-[22px] border border-line bg-cocoa p-6 transition-colors duration-300 hover:border-honey/30 md:w-[380px] md:p-7">
      <div>
        <Stars />
        <blockquote className="mt-4 text-[0.98rem] leading-relaxed text-cream">“{r.text}”</blockquote>
      </div>
      <figcaption className="flex items-center gap-3">
        <span className={`grid size-10 place-items-center rounded-full text-[0.72rem] font-bold ${tones[r.tone]}`} aria-hidden>
          {r.initials}
        </span>
        <span className="text-[0.86rem] font-semibold text-paper">{r.name}</span>
      </figcaption>
    </figure>
  );
}

function Row({ items, reverse, dur }: { items: Review[]; reverse?: boolean; dur: string }) {
  return (
    <div className="marquee marquee-mask overflow-hidden">
      <div className={`marquee-track flex w-max gap-5 ${reverse ? "reverse" : ""}`} style={{ ["--dur" as string]: dur }}>
        {[...items, ...items].map((r, i) => (
          <div key={i} aria-hidden={i >= items.length}>
            <Card r={r} />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Reviews() {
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
            <span className="text-[0.9rem] text-taupe">{REVIEW_COUNT} reseñas en Google</span>
          </div>
        </div>
      </div>

      <div className="mt-16 flex flex-col gap-5 md:mt-24">
        <Row items={reviewsTop} dur="70s" />
        <Row items={reviewsBottom} reverse dur="80s" />
      </div>
    </section>
  );
}
