// Teste de lentidão: abre as páginas principais simulando um celular simples numa rede 4G ruim e mede o que a pessoa sente.
// Sem dependências: usa o Chrome (ou Edge) instalado, pelo protocolo de depuração.
//
// Uso:  node scripts/teste-lento.mjs [endereço] [--rede=3g|4g] [--cpu=4]
//   node scripts/teste-lento.mjs                       -> http://localhost:3000, 4G lento, CPU 4x mais lenta
//   node scripts/teste-lento.mjs https://centralaurora.com.br --rede=3g
// Sai com código 1 se alguma página passar dos limites "ruins" do Google (LCP > 4s, CLS > 0,25).
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const args = process.argv.slice(2);
const base = (args.find((a) => !a.startsWith("--")) ?? "http://localhost:3000").replace(/\/$/, "");
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.split("=")[1] ?? d;
const NETS = {
  // perfis do Chrome DevTools: latência (ms), download e upload (bytes/s)
  "4g": { latency: 150, down: (1.6 * 1024 * 1024) / 8, up: (750 * 1024) / 8, label: "4G lento (1,6 Mbps, 150 ms)" },
  "3g": { latency: 400, down: (400 * 1024) / 8, up: (400 * 1024) / 8, label: "3G (400 kbps, 400 ms)" },
};
const net = NETS[opt("rede", "4g")] ?? NETS["4g"];
const cpu = Number(opt("cpu", "4"));
const PAGES = ["/", "/programas/respirar-de-novo", "/checkout/respirar-de-novo", "/entrar", "/termos"];

const browsers = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].filter(Boolean);
const exe = browsers.find((p) => existsSync(p));
if (!exe) { console.error("Não achei Chrome/Edge. Defina CHROME_PATH."); process.exit(2); }

const profile = mkdtempSync(join(tmpdir(), "aurora-lento-"));
const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn(exe, [`--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--headless=new", "--no-first-run", "--no-default-browser-check", "--window-size=412,915", "about:blank"], { stdio: "ignore" });

async function target() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      const page = list.find((t) => t.type === "page");
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* ainda abrindo */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("o navegador não abriu");
}

const ws = new WebSocket(await target());
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let seq = 0;
const waiting = new Map();
const listeners = new Set();
ws.addEventListener("message", (e) => {
  const m = JSON.parse(e.data);
  if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } else listeners.forEach((f) => f(m));
});
const send = (method, params = {}) => new Promise((res, rej) => {
  const id = ++seq;
  waiting.set(id, (m) => (m.error ? rej(new Error(m.error.message)) : res(m.result)));
  ws.send(JSON.stringify({ id, method, params }));
});

// Celular de entrada: tela 412x915, toque, CPU lenta e rede ruim.
await send("Page.enable");
await send("Network.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2.6, mobile: true });
await send("Emulation.setTouchEmulationEnabled", { enabled: true });
await send("Emulation.setCPUThrottlingRate", { rate: cpu });
await send("Network.emulateNetworkConditions", { offline: false, latency: net.latency, downloadThroughput: net.down, uploadThroughput: net.up });
await send("Network.setCacheDisabled", { cacheDisabled: true }); // primeira visita: nada em cache
await send("Network.setBypassServiceWorker", { bypass: true }); // nem o service worker (ele distorce a medição do TTFB)
// Observa LCP e CLS desde o início de cada página.
await send("Page.addScriptToEvaluateOnNewDocument", { source: `
  window.__v = { lcp: 0, cls: 0 };
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__v.lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__v.cls += e.value; }).observe({ type: "layout-shift", buffered: true });
` });

console.log(`\nTeste de lentidão em ${base}\nAparelho: celular 412x915, CPU ${cpu}x mais lenta · Rede: ${net.label} · sem cache\n`);
const rows = [];
for (const path of PAGES) {
  let bytes = 0;
  const onData = (m) => { if (m.method === "Network.loadingFinished") bytes += m.params.encodedDataLength; };
  listeners.add(onData);
  const loaded = new Promise((r) => { const f = (m) => { if (m.method === "Page.loadEventFired") { listeners.delete(f); r(); } }; listeners.add(f); });
  const t0 = Date.now();
  await send("Page.navigate", { url: base + path });
  await Promise.race([loaded, new Promise((r) => setTimeout(r, 60_000))]);
  const load = Date.now() - t0;
  await new Promise((r) => setTimeout(r, 2500)); // deixa o LCP e os deslocamentos terminarem
  listeners.delete(onData);
  const { result } = await send("Runtime.evaluate", {
    returnByValue: true,
    expression: `(() => { const n = performance.getEntriesByType("navigation")[0] || {}; const f = performance.getEntriesByName("first-contentful-paint")[0]; return { ttfb: n.responseStart || 0, fcp: f ? f.startTime : 0, lcp: window.__v.lcp, cls: window.__v.cls }; })()`,
  });
  rows.push({ path, load, kb: Math.round(bytes / 1024), ...result.value });
}
ws.close();
chrome.kill();
setTimeout(() => { try { rmSync(profile, { recursive: true, force: true }); } catch { /* o Windows às vezes ainda segura a pasta */ } }, 1000);

const s = (ms) => (ms / 1000).toFixed(1) + "s";
const mark = (v, good, poor) => (v <= good ? "✓" : v <= poor ? "~" : "✗");
console.log("Página".padEnd(32), "TTFB".padStart(7), "FCP".padStart(7), "LCP".padStart(9), "CLS".padStart(8), "Carga".padStart(7), "Baixado".padStart(9));
let bad = false;
for (const r of rows) {
  if (r.lcp > 4000 || r.cls > 0.25) bad = true;
  console.log(
    r.path.padEnd(32), s(r.ttfb).padStart(7), s(r.fcp).padStart(7),
    `${s(r.lcp)} ${mark(r.lcp, 2500, 4000)}`.padStart(9), `${r.cls.toFixed(3)} ${mark(r.cls, 0.1, 0.25)}`.padStart(8),
    s(r.load).padStart(7), `${r.kb} KB`.padStart(9),
  );
}
console.log("\n✓ bom   ~ precisa melhorar   ✗ ruim  (limites do Google: LCP 2,5s/4s · CLS 0,1/0,25)\n");
process.exit(bad ? 1 : 0);
