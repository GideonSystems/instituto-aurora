import { Cloud, CloudRain, CloudSun, Sun, Sunrise, type LucideIcon } from "lucide-react";

/** O clima da semana: a escala do check-in (1 a 5), do dia chuvoso ao amanhecer. Usada pelo cliente e pela psicanalista. */
export const MOODS: { label: string; icon: LucideIcon; color: string }[] = [
  { label: "Muito difícil", icon: CloudRain, color: "#4a5e56" },
  { label: "Difícil", icon: Cloud, color: "#7d8b84" },
  { label: "Mais ou menos", icon: CloudSun, color: "#a8924a" },
  { label: "Bem", icon: Sun, color: "#c79f22" },
  { label: "Muito bem", icon: Sunrise, color: "#d4af37" },
];
