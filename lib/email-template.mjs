// Modelo visual dos e-mails do Instituto Aurora. Arquivo .mjs sem dependências: usado pelo site (lib/server/mail.ts)
// e pelos scripts de linha de comando (ex.: scripts/convite-equipe.mjs).
// Feito com tabelas e estilos em linha, que é o que Gmail, Outlook e Apple Mail entendem.

/** Símbolo da marca embutido no próprio e-mail (anexo "inline"): aparece mesmo quando o
 *  programa de e-mail bloqueia imagens de endereços externos. */
export const LOGO_ATTACHMENT = {
  filename: "instituto-aurora.png",
  content_type: "image/png",
  content_id: "aurora-logo",
  content: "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",
};

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const URL_LINE = /^https?:\/\/\S+$/;

/** Nome do botão conforme o destino do link. */
function ctaLabel(url) {
  if (/\/entrar\/senha/.test(url)) return "Criar minha senha";
  if (/meet\.google\.com/.test(url)) return "Entrar no Meet";
  if (/\/checkout|mercadopago/.test(url)) return "Concluir o pagamento";
  if (/\/pagar\//.test(url)) return "Pagar agora";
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
  const logo = "cid:aurora-logo";

  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#EFEBDF;-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#EFEBDF">${preheader}&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#EFEBDF">
<tr><td align="center" style="padding:28px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:580px">

<tr><td align="center" bgcolor="#0A2E25" style="background:#0A2E25;background-image:radial-gradient(120% 90% at 50% 120%,#d4af37 0%,#1b5a49 32%,#0a2e25 64%,#061c16 100%);border-radius:24px 24px 0 0;padding:38px 28px 30px">
  <img src="${logo}" width="56" height="56" alt="Instituto Aurora" style="display:block;border:0;margin:0 auto 14px">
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
