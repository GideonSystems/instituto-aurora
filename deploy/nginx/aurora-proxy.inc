# Repasse para o Next (porta 3000). Incluído pelos blocos do domínio.
proxy_pass http://127.0.0.1:3000;
proxy_http_version 1.1;
proxy_set_header Host $host;
# $remote_addr já é o IP real do visitante (real_ip troca o IP da Cloudflare pelo CF-Connecting-IP).
proxy_set_header X-Real-IP $remote_addr;
# Não repassa o X-Forwarded-For que o visitante mandou: só o IP verdadeiro.
proxy_set_header X-Forwarded-For $remote_addr;
proxy_set_header X-Forwarded-Proto $scheme;
proxy_read_timeout 300s;
