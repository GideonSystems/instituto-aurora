// Registra (ou atualiza) o webhook do Asaas. Uso: node scripts/register-asaas-webhook.mjs https://SEU-DOMINIO.vercel.app
import nextEnv from "@next/env";
nextEnv.loadEnvConfig(process.cwd());

const origin = process.argv[2]?.replace(/\/$/, "");
if (!origin?.startsWith("https://")) throw new Error("Informe a URL pública (https) do site.");
const base = process.env.ASAAS_BASE_URL;
const h = { "Content-Type": "application/json", "User-Agent": "instituto-aurora", access_token: process.env.ASAAS_API_KEY };
const body = {
  name: "Instituto Aurora",
  url: `${origin}/api/webhooks/asaas`,
  email: process.env.ADMIN_EMAILS?.split(",")[0],
  enabled: true,
  interrupted: false,
  apiVersion: 3,
  authToken: process.env.ASAAS_WEBHOOK_TOKEN,
  sendType: "SEQUENTIALLY",
  events: ["PAYMENT_CONFIRMED", "PAYMENT_RECEIVED", "PAYMENT_OVERDUE", "PAYMENT_REFUNDED", "PAYMENT_DELETED", "PAYMENT_CREDIT_CARD_CAPTURE_REFUSED"],
};
const list = await (await fetch(`${base}/webhooks`, { headers: h })).json();
const existing = list.data?.find((w) => w.name === body.name);
const res = await fetch(`${base}/webhooks${existing ? `/${existing.id}` : ""}`, { method: existing ? "PUT" : "POST", headers: h, body: JSON.stringify(body) });
const out = await res.json();
console.log(res.status, out.errors ?? { id: out.id, url: out.url, enabled: out.enabled, events: out.events?.length });
