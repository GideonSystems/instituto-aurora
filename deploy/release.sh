#!/bin/bash
# Publica a versão atual: atualiza o código, o banco e reinicia. Uso: bash /opt/aurora/deploy/release.sh
set -euo pipefail
cd /opt/aurora
git pull --ff-only
npm ci
set -a; . ./.env; set +a
node scripts/migrate.mjs
npm run build
pm2 describe aurora >/dev/null 2>&1 && pm2 reload aurora --update-env || pm2 start ecosystem.config.cjs
pm2 save
pm2 startup systemd -u root --hp /root >/dev/null 2>&1 || true
curl -fsS http://127.0.0.1:3000/api/health && echo " no ar"
