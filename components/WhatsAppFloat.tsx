/** Botão flutuante "Fale conosco" (WhatsApp comercial do Instituto), nas páginas públicas. */
const NUMBER = (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || "5521971932210").replace(/\D/g, "");
const TEXT = "Olá! Vim pelo site do Instituto Aurora e gostaria de saber mais.";

export function WhatsAppFloat() {
  return (
    <a
      href={`https://wa.me/${NUMBER}?text=${encodeURIComponent(TEXT)}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Fale conosco pelo WhatsApp"
      className="fixed bottom-5 right-5 z-40 flex h-14 items-center gap-2 rounded-full bg-[#25D366] px-4 text-sm font-semibold text-white shadow-lg ring-1 ring-black/10 transition hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald sm:px-5"
    >
      <svg viewBox="0 0 32 32" width="26" height="26" fill="currentColor" aria-hidden="true">
        <path d="M16.04 3C9.4 3 4 8.36 4 14.97c0 2.1.56 4.15 1.62 5.96L4 29l8.27-2.15a12.1 12.1 0 0 0 5.77 1.47h.01C24.68 28.32 30 22.96 30 16.35 30 9.74 24.68 3 16.04 3Zm0 22.1a10 10 0 0 1-5.1-1.4l-.37-.22-4.9 1.27 1.3-4.77-.24-.39a9.9 9.9 0 0 1-1.52-5.3c0-5.5 4.5-9.97 10.04-9.97 5.54 0 9.9 4.47 9.9 9.97 0 5.5-4.36 9.98-9.9 9.98l-.2-.17Zm5.5-7.46c-.3-.15-1.78-.88-2.06-.98-.28-.1-.48-.15-.68.15-.2.3-.78.98-.96 1.18-.17.2-.35.23-.65.08-.3-.15-1.27-.47-2.42-1.5-.9-.8-1.5-1.78-1.67-2.08-.17-.3-.02-.46.13-.6.14-.13.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.38-.02-.53-.08-.15-.68-1.64-.93-2.25-.25-.58-.5-.5-.68-.5h-.58c-.2 0-.53.08-.8.38-.28.3-1.05 1.02-1.05 2.5s1.08 2.9 1.23 3.1c.15.2 2.1 3.2 5.1 4.5.72.3 1.28.5 1.7.63.72.23 1.37.2 1.88.12.58-.08 1.78-.72 2.03-1.42.25-.7.25-1.3.18-1.42-.08-.12-.28-.2-.58-.35Z" />
      </svg>
      <span className="hidden sm:inline">Fale conosco</span>
    </a>
  );
}
