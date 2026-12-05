import "server-only";
import type { Admin } from "./ctx";

/**
 * Envio por WhatsApp. Provedores:
 *  - "waha": WAHA rodando no próprio servidor (WHATSAPP_PROVIDER=waha, WAHA_URL, WAHA_API_KEY, WAHA_SESSION)
 *  - "evolution": Evolution API rodando no próprio servidor (WHATSAPP_PROVIDER=evolution, EVOLUTION_URL, EVOLUTION_API_KEY, EVOLUTION_INSTANCE)
 *  - "zapi": Z-API (ZAPI_INSTANCE, ZAPI_TOKEN, ZAPI_CLIENT_TOKEN)
 * Sem provedor configurado, só registra em whatsapp_log. Falha de envio nunca derruba a ação do usuário.
 */

export const provider = () => (process.env.WHATSAPP_PROVIDER || "").toLowerCase();
export const whatsappEnabled = () => ["waha", "evolution", "zapi"].includes(provider());

/** (21) 97193-2210 → 5521971932210 */
export function toWa(phone: string) {
  let d = String(phone ?? "").replace(/\D/g, "");
  if (d.startsWith("0")) d = d.replace(/^0+/, "");
  if (d.length === 10 || d.length === 11) d = "55" + d;
  return d.length >= 12 && d.length <= 13 ? d : "";
}

const evo = () => ({
  url: (process.env.EVOLUTION_URL || "http://127.0.0.1:8080").replace(/\/$/, ""),
  key: process.env.EVOLUTION_API_KEY || "",
  inst: process.env.EVOLUTION_INSTANCE || "aurora",
});

async function evoCall(path: string, init: RequestInit = {}) {
  const e = evo();
  const res = await fetch(`${e.url}${path}`, {
    ...init,
    headers: { apikey: e.key, "content-type": "application/json", ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(30000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${res.status} ${JSON.stringify(body).slice(0, 300)}`);
  return body;
}

/* ——— WAHA ——— */
const wh = () => ({
  url: (process.env.WAHA_URL || "http://127.0.0.1:3100").replace(/\/$/, ""),
  key: process.env.WAHA_API_KEY || "",
  session: process.env.WAHA_SESSION || "default",
});

async function wahaCall(path: string, init: RequestInit = {}, accept = "application/json") {
  const w = wh();
  const res = await fetch(`${w.url}${path}`, {
    ...init,
    headers: { "X-Api-Key": w.key, "content-type": "application/json", accept, ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(60000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${res.status} ${JSON.stringify(body).slice(0, 300)}`);
  return body;
}

// Números do Brasil: o WhatsApp pode ter o cadastro com ou sem o 9; o WAHA diz qual é o certo.
const chatIds = new Map<string, string>();
async function wahaChatId(to: string) {
  const hit = chatIds.get(to);
  if (hit) return hit;
  const r = await wahaCall(`/api/contacts/check-exists?phone=${to}&session=${encodeURIComponent(wh().session)}`);
  if (r?.numberExists === false) throw new Error("número sem WhatsApp");
  const id = String(r?.pn || r?.chatId || `${to}@c.us`);
  chatIds.set(to, id);
  return id;
}

async function zapi(path: string, body: object) {
  const base = `https://api.z-api.io/instances/${process.env.ZAPI_INSTANCE}/token/${process.env.ZAPI_TOKEN}`;
  const res = await fetch(`${base}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "Client-Token": process.env.ZAPI_CLIENT_TOKEN || "" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${res.status} ${JSON.stringify(j).slice(0, 300)}`);
  return j;
}

async function log(db: Admin, to: string, kind: string, ref: string | null, ok: boolean, error?: string) {
  await db.from("whatsapp_log").insert({ to_phone: to, kind, ref, ok, error: error?.slice(0, 500) ?? null });
}

export async function sendText(db: Admin, phone: string, text: string, kind = "texto", ref: string | null = null) {
  const to = toWa(phone);
  if (!to) { await log(db, phone, kind, ref, false, "número inválido"); return false; }
  if (!whatsappEnabled()) { await log(db, to, kind, ref, false, "WhatsApp não configurado"); return false; }
  try {
    if (provider() === "waha") {
      await wahaCall("/api/sendText", { method: "POST", body: JSON.stringify({ session: wh().session, chatId: await wahaChatId(to), text }) });
    } else if (provider() === "evolution") await evoCall(`/message/sendText/${evo().inst}`, { method: "POST", body: JSON.stringify({ number: to, text }) });
    else await zapi("/send-text", { phone: to, message: text });
    await log(db, to, kind, ref, true);
    return true;
  } catch (e) {
    await log(db, to, kind, ref, false, e instanceof Error ? e.message : "falha");
    return false;
  }
}

export async function sendPdf(db: Admin, phone: string, pdf: Buffer, fileName: string, caption: string, kind = "pdf", ref: string | null = null) {
  const to = toWa(phone);
  if (!to) { await log(db, phone, kind, ref, false, "número inválido"); return false; }
  if (!whatsappEnabled()) { await log(db, to, kind, ref, false, "WhatsApp não configurado"); return false; }
  const b64 = pdf.toString("base64");
  try {
    if (provider() === "waha") {
      await wahaCall("/api/sendFile", {
        method: "POST",
        body: JSON.stringify({ session: wh().session, chatId: await wahaChatId(to), caption, file: { mimetype: "application/pdf", filename: fileName, data: b64 } }),
      });
    } else if (provider() === "evolution") {
      await evoCall(`/message/sendMedia/${evo().inst}`, {
        method: "POST",
        body: JSON.stringify({ number: to, mediatype: "document", mimetype: "application/pdf", media: b64, fileName, caption }),
      });
    } else {
      await zapi(`/send-document/pdf`, { phone: to, document: `data:application/pdf;base64,${b64}`, fileName: fileName.replace(/\.pdf$/i, ""), caption });
    }
    await log(db, to, kind, ref, true);
    return true;
  } catch (e) {
    await log(db, to, kind, ref, false, e instanceof Error ? e.message : "falha");
    return false;
  }
}

/* ——— Conexão (painel do admin): WAHA ou Evolution, que rodam no servidor e conectam lendo um QR Code ——— */

async function wahaQr() {
  const q = await wahaCall(`/api/${encodeURIComponent(wh().session)}/auth/qr`).catch(() => null);
  return q?.data ? `data:${q.mimetype || "image/png"};base64,${q.data}` : undefined;
}

async function wahaStatus(): Promise<{ provider: string; state: string; qr?: string; number?: string }> {
  try {
    const s = await wahaCall(`/api/sessions/${encodeURIComponent(wh().session)}`);
    const st = String(s?.status ?? "");
    if (st === "WORKING") return { provider: "waha", state: "open", number: String(s?.me?.id ?? "").split("@")[0] || undefined };
    if (st === "SCAN_QR_CODE") return { provider: "waha", state: "connecting", qr: await wahaQr() };
    if (st === "STARTING") return { provider: "waha", state: "connecting" };
    return { provider: "waha", state: st === "FAILED" ? "falhou" : "close" };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (msg.startsWith("404")) return { provider: "waha", state: "sem_instancia" };
    return { provider: "waha", state: "fora_do_ar" };
  }
}

export async function connectionStatus(): Promise<{ provider: string; state: string; qr?: string; number?: string }> {
  const p = provider();
  if (p === "waha") return wahaStatus();
  if (p === "zapi") return { provider: p, state: "externo" };
  if (p !== "evolution") return { provider: "nenhum", state: "desligado" };
  try {
    const s = await evoCall(`/instance/connectionState/${evo().inst}`);
    const state = s?.instance?.state ?? "desconhecido";
    if (state === "open") {
      const list = await evoCall(`/instance/fetchInstances?instanceName=${evo().inst}`).catch(() => null);
      const inst = Array.isArray(list) ? list[0] : null;
      const owner = String(inst?.ownerJid ?? inst?.instance?.owner ?? "").split("@")[0];
      return { provider: p, state, number: owner || undefined };
    }
    return { provider: p, state };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (msg.startsWith("404")) return { provider: p, state: "sem_instancia" };
    return { provider: p, state: "fora_do_ar" };
  }
}

/** Cria a instância se faltar e devolve o QR Code (imagem base64) para parear o celular do Instituto. */
export async function connectQr(): Promise<{ qr?: string; pairingCode?: string; state: string }> {
  if (provider() === "waha") {
    const w = wh();
    const st = await wahaStatus();
    if (st.state === "open") return { state: "open" };
    if (st.state === "sem_instancia") await wahaCall("/api/sessions", { method: "POST", body: JSON.stringify({ name: w.session, start: true }) });
    else if (st.state === "falhou") await wahaCall(`/api/sessions/${encodeURIComponent(w.session)}/restart`, { method: "POST" });
    else if (st.state === "close") await wahaCall(`/api/sessions/${encodeURIComponent(w.session)}/start`, { method: "POST" });
    // espera o WAHA gerar o QR (alguns segundos depois de iniciar)
    for (let i = 0; i < 10; i++) {
      const now = await wahaStatus();
      if (now.state === "open") return { state: "open" };
      if (now.qr) return { qr: now.qr, state: "connecting" };
      await new Promise((r) => setTimeout(r, 1500));
    }
    return { state: "connecting" };
  }
  const e = evo();
  const st = await connectionStatus();
  if (st.state === "open") return { state: "open" };
  if (st.state === "sem_instancia") {
    await evoCall("/instance/create", { method: "POST", body: JSON.stringify({ instanceName: e.inst, integration: "WHATSAPP-BAILEYS", qrcode: true }) });
  }
  const c = await evoCall(`/instance/connect/${e.inst}`);
  return { qr: c?.base64, pairingCode: c?.pairingCode ?? undefined, state: "connecting" };
}

export async function logout() {
  if (provider() === "waha") {
    await wahaCall(`/api/sessions/${encodeURIComponent(wh().session)}/logout`, { method: "POST" });
    chatIds.clear();
    return;
  }
  await evoCall(`/instance/logout/${evo().inst}`, { method: "DELETE" });
}
