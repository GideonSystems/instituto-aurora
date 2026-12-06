import type { NextConfig } from "next";

/**
 * Cabeçalhos de segurança em todas as páginas (gratuitos, valem com ou sem Cloudflare).
 * A CSP é só a parte que não quebra nada: ninguém embute o site (anti-clickjacking), sem plugins,
 * sem <base> trocado e tudo em https. Microfone liberado só para o próprio site (transcrição ao vivo).
 */
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self), payment=(self), usb=(), interest-cohort=()" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'; upgrade-insecure-requests" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Fotos servidas em AVIF (ou WebP nos navegadores antigos), no tamanho da tela; cache de 30 dias.
  images: { formats: ["image/avif", "image/webp"], qualities: [75], minimumCacheTTL: 2592000 },
  async headers() {
    // Cache no navegador: arquivos de /_next/static já vêm com 1 ano "immutable" do próprio Next (nome muda a cada versão).
    // Arquivos de /public não mudam de nome, então guardam por menos tempo e revalidam depois.
    const cache = (v: string) => [{ key: "Cache-Control", value: v }];
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/:file(icon.svg|icon-maskable.svg)", headers: cache("public, max-age=86400, stale-while-revalidate=604800") },
      { source: "/livro/:file*", headers: cache("public, max-age=2592000, stale-while-revalidate=86400") },
      { source: "/certificados/:file*", headers: cache("public, max-age=2592000, stale-while-revalidate=86400") },
      // O service worker precisa sempre da versão nova.
      { source: "/sw.js", headers: cache("no-cache") },
    ];
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
