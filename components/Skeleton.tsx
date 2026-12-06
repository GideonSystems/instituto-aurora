/* Esqueletos de carregamento: mesmo formato do conteúdo final, para a tela não "pular" quando os dados chegam. */
export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden className={`animate-pulse rounded-lg bg-line/70 ${className}`} />;
}

const Busy = ({ label, className, children }: { label: string; className: string; children: React.ReactNode }) => (
  <div className={className} aria-busy="true" role="status" aria-label={label}>{children}</div>
);

/** Painel da administração e agenda da psicanalista: título, abas, números e lista. */
export function PanelSkeleton({ label = "Carregando o painel" }: { label?: string }) {
  return (
    <Busy label={label} className="mx-auto max-w-6xl px-5 py-8 md:py-12">
      <Skeleton className="h-12 w-48 md:h-14" />
      <div className="mt-6 flex gap-3 border-b border-line pb-3">
        {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-8 w-24 shrink-0" />)}
      </div>
      <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="rounded-2xl border border-line p-5">
            <Skeleton className="h-9 w-20" />
            <Skeleton className="mt-3 h-4 w-28" />
          </div>
        ))}
      </div>
      <div className="mt-10 space-y-3">
        {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-16 w-full rounded-2xl" />)}
      </div>
    </Busy>
  );
}

/** Jornada do cliente: cabeçalho do programa e a lista de encontros. */
export function JourneySkeleton() {
  return (
    <Busy label="Carregando sua jornada" className="mx-auto max-w-3xl px-5 py-10 md:py-14">
      <Skeleton className="h-4 w-32" />
      <Skeleton className="mt-4 h-12 w-3/4" />
      <Skeleton className="mt-3 h-5 w-1/2" />
      <div className="mt-8 grid grid-cols-3 gap-3">
        {Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-20 rounded-2xl" />)}
      </div>
      <div className="mt-10 space-y-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex items-center gap-4 rounded-2xl border border-line p-4">
            <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="h-4 w-3/4" />
            </div>
          </div>
        ))}
      </div>
    </Busy>
  );
}

/** Página de um programa: faixa colorida do topo e duas colunas. */
export function ProgramSkeleton() {
  return (
    <Busy label="Carregando o programa" className="">
      <div className="bg-emerald/90">
        <div className="mx-auto max-w-6xl px-5 pb-14 pt-8 md:pb-20">
          <div aria-hidden className="h-5 w-40 animate-pulse rounded-lg bg-paper/20" />
          <div aria-hidden className="mt-8 h-14 w-2/3 animate-pulse rounded-lg bg-paper/20 md:h-20" />
          <div aria-hidden className="mt-5 h-8 w-1/2 animate-pulse rounded-lg bg-paper/15" />
        </div>
      </div>
      <div className="mx-auto grid max-w-6xl gap-12 px-5 py-14 md:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] md:py-20">
        <div className="space-y-6">
          <Skeleton className="h-10 w-1/2" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-10 w-2/3" />
          {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-5 w-5/6" />)}
        </div>
        <Skeleton className="h-80 rounded-[28px]" />
      </div>
    </Busy>
  );
}

/** Checkout: formulário à esquerda, resumo à direita. */
export function CheckoutSkeleton() {
  return (
    <Busy label="Carregando o checkout" className="mx-auto grid max-w-6xl gap-10 px-5 py-10 md:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] md:py-16">
      <div className="space-y-6">
        <Skeleton className="h-14 w-3/4" />
        <Skeleton className="h-5 w-1/2" />
        <Skeleton className="mt-6 h-9 w-40" />
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-12 w-full rounded-xl" />
          </div>
        ))}
      </div>
      <Skeleton className="h-72 rounded-[28px]" />
    </Busy>
  );
}

/** Formulário curto (senha de acesso). */
export function FormSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" role="status" aria-label="Carregando">
      <Skeleton className="h-5 w-2/3" />
      {Array.from({ length: 2 }, (_, i) => (
        <div key={i} className="space-y-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-12 w-full rounded-xl" />
        </div>
      ))}
      <Skeleton className="h-12 w-full rounded-full" />
    </div>
  );
}
