import { Anchor, Flower2, Link2, MessagesSquare, Sprout, Sunrise, Wind, type LucideProps } from "lucide-react";
import type { IconKey } from "@/lib/types";

const map = { wind: Wind, sprout: Sprout, messages: MessagesSquare, anchor: Anchor, link: Link2, flower: Flower2, sunrise: Sunrise };

export function ProgramIcon({ name, ...props }: { name: IconKey } & LucideProps) {
  const Icon = map[name] ?? Sprout;
  return <Icon strokeWidth={1.4} aria-hidden {...props} />;
}
export const iconKeys = Object.keys(map) as IconKey[];
