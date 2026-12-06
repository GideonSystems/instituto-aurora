import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Montserrat } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";
import { Wordmark } from "@/components/Logo";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { WhatsAppFloat } from "@/components/WhatsAppFloat";
import { RegisterSW } from "@/components/RegisterSW";
import { InstallHint } from "@/components/InstallHint";
import { ViewportFit } from "@/components/ViewportFit";
import { AuthSync } from "@/components/AuthSync";
import { WebVitals } from "@/components/WebVitals";
import { CookieConsent } from "@/components/CookieConsent";
import { MotionRoot } from "@/components/motion";
import { SiteChrome } from "@/components/SiteChrome";

// Fontes hospedadas no próprio site (WOFF2, sem chamar o Google) e na versão variável:
// um arquivo cobre todos os pesos, em vez de um arquivo por peso.
const display = Cormorant_Garamond({
  variable: "--font-cormorant",
  subsets: ["latin"],
  style: ["normal", "italic"],
  display: "swap",
});
const sans = Montserrat({
  variable: "--font-montserrat",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Instituto Aurora · Programas terapêuticos",
    template: "%s · Instituto Aurora",
  },
  description:
    "Programas terapêuticos de 8 encontros, on-line, com psicanalistas. Escolha, pague e agende sem depender de ninguém. Desperte uma nova versão de si.",
  applicationName: "Instituto Aurora",
  appleWebApp: { capable: true, title: "Aurora", statusBarStyle: "default" },
  // O iPhone não aceita SVG na tela de início: sem o PNG ele desenha só a letra "A".
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#21533d",
  viewportFit: "cover",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${display.variable} ${sans.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <a
          href="#conteudo"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-full focus:bg-gold focus:px-4 focus:py-2 focus:text-emerald"
        >
          Ir para o conteúdo
        </a>
        <Suspense
          fallback={
            <header className="sticky top-0 z-40 border-b border-line/70 bg-paper/90">
              <div className="mx-auto flex h-[68px] max-w-6xl items-center px-5">
                <Wordmark />
              </div>
            </header>
          }
        >
          <SiteChrome>
            <SiteHeader />
          </SiteChrome>
        </Suspense>
        <MotionRoot>
          <main id="conteudo" className="flex-1">
            {children}
          </main>
          <Suspense fallback={null}>
            <SiteChrome>
              <CookieConsent />
              <WhatsAppFloat />
            </SiteChrome>
          </Suspense>
        </MotionRoot>
        {/* O rodapé não depende do endereço: serve de reserva enquanto a rota é resolvida. */}
        <Suspense fallback={<SiteFooter />}>
          <SiteChrome>
            <SiteFooter />
          </SiteChrome>
        </Suspense>
        <Suspense fallback={null}>
          <InstallHint />
        </Suspense>
        <ViewportFit />
        <RegisterSW />
        <AuthSync />
        <WebVitals />
      </body>
    </html>
  );
}
