import Link from "next/link";
import { Mark } from "./Logo";
import { CookieLink } from "./CookieLink";

export function SiteFooter() {
  return (
    <footer className="mt-auto bg-emerald-deep text-paper/80">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 md:grid-cols-[1.2fr_1fr_1fr]">
        <div>
          <div className="flex items-center gap-3 text-paper">
            <Mark tone="negative" className="h-10 w-10" />
            <span className="font-display text-2xl tracking-wide">Instituto Aurora</span>
          </div>
          <p className="mt-4 max-w-xs font-display text-xl italic text-gold">Desperte uma nova versão de si.</p>
        </div>
        <nav aria-label="Rodapé" className="flex flex-col gap-2 text-sm">
          <Link href="/#programas" className="hover:text-gold">Programas terapêuticos</Link>
          <Link href="/#como-funciona" className="hover:text-gold">Como funciona</Link>
          <Link href="/#psicanalistas" className="hover:text-gold">Psicanalistas</Link>
          <Link href="/entrar" className="hover:text-gold">Área do cliente</Link>
          <Link href="/privacidade" className="hover:text-gold">Política de Privacidade</Link>
          <Link href="/termos" className="hover:text-gold">Termos de Uso</Link>
          <Link href="/cookies" className="hover:text-gold">Política de Cookies</Link>
          <CookieLink />
        </nav>
        <div className="text-sm leading-relaxed">
          <p>Atendimento on-line por videochamada, de segunda a sexta, das 10h às 21h.</p>
          <p className="mt-3">
            Fale conosco: <a href="https://wa.me/5521971932210" target="_blank" rel="noopener noreferrer" className="font-semibold text-gold underline underline-offset-4">WhatsApp (21) 97193-2210</a>
          </p>
          <p className="mt-3 text-paper/60">
            Em crise ou em risco imediato? Ligue para o CVV, <a href="tel:188" className="font-semibold text-gold underline underline-offset-4">188</a>, 24 horas, gratuito.
          </p>
        </div>
      </div>
      <div className="border-t border-paper/10 px-5 py-5 text-center text-xs text-paper/50">
        © 2026 Instituto Aurora. Seus dados de saúde são tratados conforme a LGPD.
      </div>
    </footer>
  );
}
