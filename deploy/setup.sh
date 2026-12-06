#!/bin/bash
# Preparação inicial da VPS (Ubuntu 24.04, como root). Uso:
#   DOMAIN=seudominio.com.br REPO=https://github.com/GideonSystems/instituto-aurora.git bash setup.sh
set -euo pipefail
: "${DOMAIN:?defina DOMAIN}"; : "${REPO:?defina REPO}"
BRANCH="${BRANCH:-vps}"

export DEBIAN_FRONTEND=noninteractive
apt-get update -y && apt-get upgrade -y
apt-get install -y nginx postgresql postgresql-contrib certbot python3-certbot-nginx git ufw curl unattended-upgrades fail2ban
curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -y nodejs
npm i -g pm2

# swap de 2 GB (folga de memória)
if ! swapon --show | grep -q swapfile; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# firewall: só SSH, HTTP e HTTPS (o Postgres NÃO fica exposto)
ufw allow OpenSSH && ufw allow 'Nginx Full' && ufw --force enable

# banco
DBPASS=$(openssl rand -hex 16)
sudo -u postgres psql -c "create role aurora login createrole password '$DBPASS';"
sudo -u postgres psql -c "create database aurora owner aurora encoding 'UTF8' template template0;"

# código e .env
git clone -b "$BRANCH" "$REPO" /opt/aurora
cd /opt/aurora
cp .env.example .env
sed -i "s|^DATABASE_URL=.*|DATABASE_URL=postgres://aurora:$DBPASS@127.0.0.1:5432/aurora|" .env
for k in SESSION_SECRET NOTES_ENCRYPTION_KEY CRON_SECRET; do sed -i "s|^$k=.*|$k=$(openssl rand -hex 32)|" .env; done
sed -i "s|^NEXT_PUBLIC_SITE_URL=.*|NEXT_PUBLIC_SITE_URL=https://$DOMAIN|" .env
sed -i "s|SEU-DOMINIO.com.br|$DOMAIN|g" .env deploy/nginx.conf
sed -i "s|SEU_CRON_SECRET|$(grep ^CRON_SECRET= .env | cut -d= -f2)|" deploy/crontab
chmod 600 .env
chmod +x deploy/*.sh

# backup: senha do banco para o pg_dump
echo "127.0.0.1:5432:aurora:aurora:$DBPASS" > /root/.pgpass && chmod 600 /root/.pgpass
sed -i 's/pg_dump -U aurora/pg_dump -U aurora/' deploy/backup.sh

# nginx
cp deploy/nginx.conf /etc/nginx/sites-available/aurora
ln -sf /etc/nginx/sites-available/aurora /etc/nginx/sites-enabled/aurora
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx

crontab deploy/crontab

echo
echo "=== PRONTO A PRIMEIRA ETAPA ==="
echo "1) Edite /opt/aurora/.env (MP_ACCESS_TOKEN, MP_PUBLIC_KEY, MP_WEBHOOK_SECRET, RESEND_API_KEY, EMAIL_FROM, ADMIN_EMAILS, GEMINI_API_KEY)."
echo "   Para o primeiro acesso sem e-mail configurado, acrescente: ALLOW_CONSOLE_CODES=1"
echo "2) Rode: bash /opt/aurora/deploy/release.sh"
echo "3) Depois que o DNS do domínio apontar para este servidor: certbot --nginx -d $DOMAIN -d www.$DOMAIN"
echo "GUARDE uma cópia do /opt/aurora/.env fora da VPS (NOTES_ENCRYPTION_KEY perdida = notas clínicas ilegíveis)."
