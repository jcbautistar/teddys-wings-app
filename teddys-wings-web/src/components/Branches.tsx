import { links } from "@/config/links";

/** Sucursales: tarjetas grandes que abren Google Maps. Edita nombres en src/config/links.ts */
export default function Branches() {
  return (
    <section id="sucursales" className="relative bg-espresso py-24 md:py-32" aria-labelledby="suc-h">
      <div className="wrap">
        <h2 id="suc-h" className="display text-[clamp(3.4rem,9vw,9rem)]">
          <span className="block text-cream">Ven por</span>
          <span className="block text-honey">tu antojo.</span>
        </h2>
        <ul className="mt-12 grid gap-4 md:mt-16 md:grid-cols-2 md:gap-5">
          {links.branches.map((b, i) => (
            <li key={b.maps}>
              <a
                href={b.maps}
                target="_blank"
                rel="noopener noreferrer"
                className="btn group relative flex min-h-[220px] flex-col justify-between overflow-hidden rounded-[22px] border border-line bg-cocoa p-6 transition-colors duration-300 hover:border-honey/40 md:min-h-[280px] md:p-8"
              >
                <span className="flex items-center justify-between">
                  <span className="eyebrow text-honey">Sucursal {String(i + 1).padStart(2, "0")}</span>
                  <svg viewBox="0 0 24 24" className="size-6 text-honey transition-transform duration-300 ease-[var(--ease-out)] group-hover:-translate-y-1 group-hover:translate-x-1" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                    <path d="M7 17 17 7M8 7h9v9" />
                  </svg>
                </span>
                <span>
                  <span className="display block text-[clamp(2.2rem,3.8vw,3.4rem)] !leading-[1.04] text-paper">{b.name}</span>
                  <span className="mt-2 block text-[0.95rem] text-cream">{b.address}</span>
                  <span className="mt-3 inline-flex items-center gap-2 text-[0.95rem] text-taupe">
                    <svg viewBox="0 0 24 24" className="size-4 text-honey" fill="currentColor" aria-hidden>
                      <path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z" />
                    </svg>
                    Cómo llegar en Google Maps
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
