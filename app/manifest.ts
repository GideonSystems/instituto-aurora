import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Instituto Aurora",
    short_name: "Aurora",
    description: "Programas terapêuticos, agenda e jornada do cliente.",
    // A jornada leva cada pessoa à sua área (o AuthSync manda a equipe para o painel) e pede login se preciso.
    start_url: "/jornada",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f6faf1",
    theme_color: "#21533d",
    lang: "pt-BR",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
  };
}
