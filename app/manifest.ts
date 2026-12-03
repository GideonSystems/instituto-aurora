import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Instituto Aurora",
    short_name: "Aurora",
    description: "Programas terapêuticos, agenda e jornada do cliente.",
    start_url: "/jornada",
    scope: "/",
    display: "standalone",
    background_color: "#F8F6F0",
    theme_color: "#0A2E25",
    lang: "pt-BR",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icon-maskable.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
    ],
  };
}
