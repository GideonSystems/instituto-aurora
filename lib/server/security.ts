import "server-only";

/**
 * IP real do visitante. O nginx grava X-Real-IP com o IP da conexão (e, atrás da Cloudflare,
 * o módulo real_ip troca pelo CF-Connecting-IP). Não usamos o 1º item do X-Forwarded-For porque
 * quem visita pode escrever esse cabeçalho e fugir do limite de tentativas.
 */
export function clientIp(req: Request) {
  const real = req.headers.get("x-real-ip")?.trim();
  if (real) return real;
  const xff = req.headers.get("x-forwarded-for")?.split(",").map((s) => s.trim()).filter(Boolean);
  return xff?.at(-1) ?? "?";
}

/**
 * Cloudflare Turnstile (anti-robô gratuito). Só vale quando TURNSTILE_SECRET_KEY está configurada;
 * sem a chave, não exige nada (o site funciona como antes).
 */
export const turnstileOn = () => !!process.env.TURNSTILE_SECRET_KEY;

export async function turnstileOk(token: unknown, ip: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  if (typeof token !== "string" || !token || token.length > 4096) return false;
  try {
    const body = new URLSearchParams({ secret, response: token });
    if (ip && ip !== "?") body.set("remoteip", ip);
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body, signal: AbortSignal.timeout(8000) });
    const j = (await r.json().catch(() => null)) as { success?: boolean } | null;
    return j?.success === true;
  } catch {
    // Cloudflare fora do ar: não trava o login/compra de ninguém (os limites por IP e por conta continuam valendo).
    console.error("turnstile: verificação indisponível");
    return true;
  }
}

export const BOT_MSG = "Não conseguimos confirmar que você não é um robô. Recarregue a página e tente de novo.";
