/** Mini tarjeta de miembro de la App (HTML vivo, no imagen): QR + barra de puntos. */
export default function AppPassMock({ compact = false }: { compact?: boolean }) {
  // Patrón QR decorativo determinista
  const cells = Array.from({ length: 121 }, (_, i) => {
    const x = i % 11, y = Math.floor(i / 11);
    const finder = (x < 3 && y < 3) || (x > 7 && y < 3) || (x < 3 && y > 7);
    return finder || ((x * 7 + y * 13 + x * y) % 5 < 2);
  });
  return (
    <div className={`relative flex h-full w-full flex-col justify-between rounded-[18px] border border-honey/25 bg-[linear-gradient(150deg,#3b281a,#1d130c_70%)] ${compact ? "p-4" : "p-5"} text-paper`}>
      <div className="flex items-center justify-between">
        <span className="eyebrow !text-[0.7rem] text-honey">Club Teddy&apos;s</span>
        <span className="rounded-full bg-honey/15 px-2.5 py-1 text-[0.7rem] font-bold tracking-wider text-honey">Teddy App</span>
      </div>
      <div className="mx-auto grid aspect-square w-[46%] grid-cols-11 gap-[2px] rounded-lg bg-paper p-2" aria-hidden>
        {cells.map((on, i) => (
          <span key={i} className={on ? "bg-espresso" : "bg-transparent"} />
        ))}
      </div>
      <div>
        <div className="flex items-baseline justify-between">
          <span className="display text-[1.9rem] leading-none">
            840 <span className="font-sans text-[0.7rem] font-semibold tracking-wider text-honey">PTS</span>
          </span>
          <span className="text-[0.7rem] text-taupe">Malteada gratis a 1,000</span>
        </div>
        <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-cream/10">
          <div className="h-full w-[84%] rounded-full bg-[linear-gradient(90deg,#c18f53,#f2ba63)] shadow-[0_0_12px_rgba(242,186,99,.7)]" />
        </div>
      </div>
    </div>
  );
}
