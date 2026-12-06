/** Símbolo do Instituto Aurora: o “A” com a folha. Redesenhado em SVG a partir do manual da marca;
 *  substituir pelos arquivos oficiais de /brand quando disponíveis. */
export function Mark({
  className = "",
  tone = "emerald",
  title,
}: {
  className?: string;
  tone?: "emerald" | "gold" | "paper" | "duo" | "negative";
  title?: string;
}) {
  const body = tone === "gold" ? "#D4AF37" : tone === "paper" || tone === "negative" ? "#F8F6F0" : "#21533D";
  const leaf = tone === "duo" || tone === "negative" ? "#D4AF37" : body;
  return (
    <svg
      viewBox="0 0 100 100"
      className={className}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      <path d="M46 4h10l38 90H78L46 14Z" fill={body} />
      <path d="M44 4l6 6L17 75 4 94h19l1-6Z" fill={body} />
      <path d="M17 75C32 69 46 62 55 50 36 60 27 76 24 94H19c-1-6-2-12-2-19Z" fill={leaf} />
    </svg>
  );
}

export function Wordmark({ tone = "emerald", className = "" }: { tone?: "emerald" | "paper"; className?: string }) {
  const color = tone === "paper" ? "text-paper" : "text-emerald";
  return (
    <span className={`inline-flex items-center gap-2 sm:gap-3 ${color} ${className}`}>
      <Mark tone={tone === "paper" ? "negative" : "emerald"} className="h-8 w-8 shrink-0 sm:h-9 sm:w-9" />
      <span className="flex flex-col leading-none">
        <span className="text-[0.5rem] tracking-[0.42em] font-medium pl-[0.1em] sm:text-[0.6rem]">INSTITUTO</span>
        <span className="font-display text-[1.4rem] font-semibold tracking-[0.02em] -mt-0.5 sm:text-[1.7rem]">AURORA</span>
      </span>
    </span>
  );
}
