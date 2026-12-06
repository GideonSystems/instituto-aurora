// Modelo visual dos e-mails do Instituto Aurora. Arquivo .mjs sem dependências: usado pelo site (lib/server/mail.ts)
// e pelos scripts de linha de comando (ex.: scripts/convite-equipe.mjs).
// Feito com tabelas e estilos em linha, que é o que Gmail, Outlook e Apple Mail entendem.

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const URL_LINE = /^https?:\/\/\S+$/;

/** Nome do botão conforme o destino do link. */
function ctaLabel(url) {
  if (/\/entrar\/senha/.test(url)) return "Criar minha senha";
  if (/meet\.google\.com/.test(url)) return "Entrar no Meet";
  if (/\/checkout|mercadopago/.test(url)) return "Concluir o pagamento";
  if (/\/terapeuta/.test(url)) return "Abrir minha agenda";
  if (/\/admin/.test(url)) return "Abrir o painel";
  return "Abrir o link";
}

/**
 * Monta o HTML a partir de um texto simples.
 * - A última linha que for só um endereço vira o botão dourado (o nome do botão vem do destino).
 * - Sem essa linha, o botão leva para a jornada do cliente.
 * - Endereços no meio do texto viram links.
 * @param {{ subject: string; body: string; site: string; cta?: { label: string; url: string } | null }} o
 */
export function emailHtml({ subject, body, site, cta }) {
  site = String(site || "").replace(/\/$/, "");
  const lines = String(body).replace(/\r/g, "").split("\n");
  // Código de acesso: aparece grande, no lugar do botão.
  const code = String(body).match(/código[^\n]*?\b(\d{4,8})\b/i)?.[1];
  let button = cta ?? null;
  if (!button && !code) {
    const i = lines.map((l) => l.trim()).findLastIndex((l) => URL_LINE.test(l));
    if (i >= 0) {
      const url = lines[i].trim();
      button = { label: ctaLabel(url), url };
      lines.splice(i, 1);
    } else if (/dúvida de|anamnese de|para a equipe/i.test(subject)) button = { label: "Abrir minha agenda", url: `${site}/terapeuta` };
    else button = { label: "Abrir minha jornada", url: `${site}/jornada` };
  }
  const paras = lines
    .join("\n")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const h = esc(p)
        .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#0A2E25;text-decoration:underline">$1</a>')
        .replace(/\n/g, "<br>");
      return `<p style="margin:0 0 16px;font-size:16px;line-height:1.65;color:#22322c">${h}</p>`;
    })
    .join("");
  const preheader = esc(lines.join(" ").replace(/\s+/g, " ").trim().slice(0, 110));
  const logo = `${site}/email/aurora-mark.png`;

  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#EFEBDF;-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#EFEBDF">${preheader}&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#EFEBDF">
<tr><td align="center" style="padding:28px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:580px">

<tr><td align="center" bgcolor="#0A2E25" style="background:#0A2E25;background-image:radial-gradient(120% 90% at 50% 120%,#d4af37 0%,#1b5a49 32%,#0a2e25 64%,#061c16 100%);border-radius:24px 24px 0 0;padding:38px 28px 30px">
  <img src="${logo}" width="56" height="56" alt="" style="display:block;border:0;margin:0 auto 14px">
  <div style="font-family:Montserrat,Arial,sans-serif;font-size:11px;letter-spacing:6px;color:#e9e4d6;padding-left:6px">INSTITUTO</div>
  <div style="font-family:'Cormorant Garamond',Georgia,'Times New Roman',serif;font-size:34px;letter-spacing:3px;color:#F8F6F0;line-height:1.1">AURORA</div>
  <div style="width:44px;height:1px;background:#D4AF37;margin:16px auto 12px;line-height:1px;font-size:1px">&nbsp;</div>
  <div style="font-family:'Cormorant Garamond',Georgia,serif;font-style:italic;font-size:17px;color:#E9D48A">Desperte uma nova versão de si.</div>
</td></tr>

<tr><td bgcolor="#FFFFFF" style="background:#FFFFFF;padding:36px 34px 30px;border-left:1px solid #e3ddcc;border-right:1px solid #e3ddcc">
  <h1 style="margin:0 0 20px;font-family:'Cormorant Garamond',Georgia,'Times New Roman',serif;font-weight:500;font-size:30px;line-height:1.2;color:#0A2E25">${esc(subject)}</h1>
  <div style="font-family:Montserrat,Arial,sans-serif">${paras}</div>
  ${code ? `<div style="margin:8px 0 22px;padding:22px;border-radius:18px;background:#F5EBC6;text-align:center;font-family:Montserrat,Arial,sans-serif;font-size:36px;font-weight:700;letter-spacing:10px;color:#0A2E25">${esc(code)}</div>` : ""}
  ${button ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0 8px"><tr>
    <td bgcolor="#D4AF37" style="border-radius:999px;background:#D4AF37">
      <a href="${esc(button.url)}" style="display:inline-block;padding:15px 30px;font-family:Montserrat,Arial,sans-serif;font-size:15px;font-weight:700;color:#061C16;text-decoration:none;border-radius:999px">${esc(button.label)}</a>
    </td></tr></table>
  <p style="margin:12px 0 0;font-family:Montserrat,Arial,sans-serif;font-size:12px;line-height:1.5;color:#7a837e">Se o botão não abrir, copie este endereço no navegador:<br><a href="${esc(button.url)}" style="color:#4a5e56;word-break:break-all">${esc(button.url)}</a></p>` : ""}
  <p style="margin:28px 0 0;padding-top:22px;border-top:1px solid #ece7da;font-family:'Cormorant Garamond',Georgia,serif;font-size:18px;color:#0A2E25">Com cuidado,<br><span style="font-style:italic">Equipe do Instituto Aurora</span></p>
</td></tr>

<tr><td bgcolor="#F8F6F0" style="background:#F8F6F0;border:1px solid #e3ddcc;border-top:0;border-radius:0 0 24px 24px;padding:18px 34px">
  <p style="margin:0;font-family:Montserrat,Arial,sans-serif;font-size:13px;line-height:1.55;color:#4a5e56"><strong style="color:#0A2E25">Precisa de apoio agora?</strong> O CVV atende 24 horas, de graça, no <a href="tel:188" style="color:#0A2E25;font-weight:700">188</a>.</p>
</td></tr>

<tr><td align="center" style="padding:20px 20px 0;font-family:Montserrat,Arial,sans-serif;font-size:11px;line-height:1.6;color:#8a918c">
  Você recebeu este e-mail porque tem uma conta no Instituto Aurora.<br>
  Tratamos seus dados conforme a LGPD · <a href="${site}/privacidade" style="color:#8a918c">Privacidade</a> · <a href="${site}" style="color:#8a918c">centralaurora.com.br</a>
</td></tr>

</table></td></tr></table>
</body></html>`;
}
