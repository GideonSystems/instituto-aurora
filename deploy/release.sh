#!/bin/bash
# Publica a versão atual: atualiza o código, o banco e reinicia. Uso: bash /opt/aurora/deploy/release.sh
set -euo pipefail
cd /opt/aurora
git pull --ff-only
npm ci
node scripts/migrate.mjs
npm run build
# Primeira vez em modo cluster: troca o processo único pelas 2 instâncias (alguns segundos fora do ar, só desta vez).
mode=$(pm2 jlist 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const a=JSON.parse(s).find(x=>x.name==="aurora");console.log(a?a.pm2_env.exec_mode:"none")}catch{console.log("none")}})')
if [ "$mode" = "cluster_mode" ]; then
  pm2 reload ecosystem.config.cjs --update-env   # uma instância de cada vez, sem tirar o site do ar
else
  pm2 delete aurora >/dev/null 2>&1 || true
  pm2 start ecosystem.config.cjs
fi
pm2 save
pm2 startup systemd -u root --hp /root >/dev/null 2>&1 || true
# Checagem de saúde (app + banco), com algumas tentativas enquanto as instâncias sobem.
for i in $(seq 1 15); do
  if curl -fsS http://127.0.0.1:3000/api/health; then echo " no ar"; exit 0; fi
  sleep 2
done
echo "A checagem de saúde falhou: veja 'pm2 logs aurora'."; exit 1
