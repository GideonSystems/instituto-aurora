#!/bin/bash
# Liga o domínio definitivo (centralaurora.com.br) com HTTPS e as proteções do nginx.
# Rodar no servidor, como root, DEPOIS que o DNS apontar:   bash /opt/aurora/deploy/ativar-dominio.sh
#
# Com Cloudflare: deixe os registros A como "Somente DNS" (nuvem cinza) até este script terminar;
# depois ligue a nuvem laranja e o SSL "Full (strict)". Ver deploy/SEGURANCA.md.
# Pode rodar de novo sem problema (idempotente).
set -euo pipefail

DOMAIN=centralaurora.com.br
APP=/opt/aurora
SRC=$APP/deploy/nginx
ENV=$APP/.env

say() { printf '\n== %s\n' "$*"; }

# Instala um arquivo do nginx; se a configuração não passar no teste, volta como estava e para.
apply() {
  local src=$1 dst=$2 bak=""
  [ -f "$dst" ] && { bak=$(mktemp); cp "$dst" "$bak"; }
  install -m 644 "$src" "$dst"
  if ! nginx -t; then
    if [ -n "$bak" ]; then cp "$bak" "$dst"; else rm -f "$dst"; fi
    echo "Configuração do nginx recusada; nada foi alterado ($dst)."; exit 1
  fi
}

say "1/6 Lista de IPs da Cloudflare (para enxergar o IP real dos visitantes)"
ips=$( { curl -fsS --max-time 15 https://www.cloudflare.com/ips-v4; echo; curl -fsS --max-time 15 https://www.cloudflare.com/ips-v6; } | grep -E '^[0-9a-f.:]+/[0-9]+$' || true)
if [ "$(echo "$ips" | grep -c .)" -lt 10 ]; then echo "Não consegui baixar a lista da Cloudflare. Tente de novo."; exit 1; fi
cf=$(echo "$ips" | sed 's/^/set_real_ip_from /; s/$/;/')
tmp=$(mktemp)
awk -v r="$cf" '{ if ($0 == "__CLOUDFLARE_IPS__") print r; else print }' "$SRC/aurora-security.conf.tpl" > "$tmp"
install -m 644 "$SRC/aurora-proxy.inc" /etc/nginx/snippets/aurora-proxy.inc
apply "$tmp" /etc/nginx/conf.d/aurora-security.conf
systemctl reload nginx
mkdir -p /var/www/letsencrypt

say "2/6 nginx em HTTP para validar o domínio"
if [ ! -f /etc/letsencrypt/live/$DOMAIN/fullchain.pem ]; then
  apply "$SRC/centralaurora-http.conf" /etc/nginx/sites-enabled/centralaurora
  systemctl reload nginx
fi

say "3/6 O domínio chega neste servidor?"
for h in $DOMAIN www.$DOMAIN; do
  got=$(curl -fsS --max-time 10 "http://$h/.well-known/aurora-check" || true)
  if [ "$got" != "aurora-ok" ]; then
    echo "$h ainda não aponta para este servidor (DNS não propagou ou registro errado)."
    [ "$h" = "$DOMAIN" ] && exit 1
    WWW_OFF=1
  fi
done

say "4/6 Certificado HTTPS (Let's Encrypt, renova sozinho)"
D="-d $DOMAIN"; [ -z "${WWW_OFF:-}" ] && D="$D -d www.$DOMAIN"
certbot certonly --webroot -w /var/www/letsencrypt $D --non-interactive --agree-tos \
  --register-unsafely-without-email --keep-until-expiring --expand \
  --deploy-hook "systemctl reload nginx"

say "5/6 nginx definitivo (HTTPS + limites de tentativas)"
apply "$SRC/centralaurora.conf" /etc/nginx/sites-enabled/centralaurora
systemctl reload nginx

say "6/6 Endereço do site e publicação"
cp "$ENV" "/root/env.bak.$(date +%s)"
sed -i "s|^NEXT_PUBLIC_SITE_URL=.*|NEXT_PUBLIC_SITE_URL=https://$DOMAIN|" "$ENV"
bash "$APP/deploy/release.sh"

code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 "https://$DOMAIN/")
echo
echo "Pronto: https://$DOMAIN respondeu $code."
echo "Agora: no Mercado Pago o webhook já aponta para https://$DOMAIN/api/webhooks/mercadopago."
echo "Com Cloudflare: ligue a nuvem laranja e o SSL Full (strict) (deploy/SEGURANCA.md)."
