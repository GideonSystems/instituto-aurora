#!/bin/bash
# Liga a compressão gzip + brotli no nginx. Seguro de repetir; se o nginx recusar a configuração, volta como estava.
# Uso (no servidor): bash /opt/aurora/deploy/desempenho.sh
set -euo pipefail
SRC=/opt/aurora/deploy/nginx

apply() {
  local src=$1 dst=$2 bak=""
  [ -f "$dst" ] && { bak=$(mktemp); cp "$dst" "$bak"; }
  install -m 644 "$src" "$dst"
  if ! nginx -t; then
    if [ -n "$bak" ]; then cp "$bak" "$dst"; else rm -f "$dst"; fi
    echo "Configuração do nginx recusada; nada foi alterado ($dst)."; return 1
  fi
}

echo "== gzip para JS, CSS, JSON e SVG"
apply "$SRC/aurora-perf.conf" /etc/nginx/conf.d/aurora-perf.conf

echo "== brotli (módulo oficial do Ubuntu)"
if DEBIAN_FRONTEND=noninteractive apt-get install -y -q libnginx-mod-http-brotli-filter libnginx-mod-http-brotli-static >/dev/null; then
  apply "$SRC/aurora-brotli.conf" /etc/nginx/conf.d/aurora-brotli.conf || echo "brotli ficou desligado; o gzip continua valendo."
else
  echo "Não consegui instalar o módulo brotli; o gzip continua valendo."
fi

systemctl reload nginx
js=$(curl -fsS https://centralaurora.com.br/ | grep -o '/_next/static/[^"]*\.js' | head -1)
for enc in br gzip; do
  printf '%-5s ' "$enc"; curl -fsS -o /dev/null -H "Accept-Encoding: $enc" -w '%{size_download} bytes\n' "https://centralaurora.com.br$js"
done
