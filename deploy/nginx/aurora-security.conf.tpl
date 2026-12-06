# /etc/nginx/conf.d/aurora-security.conf — gerado por deploy/ativar-dominio.sh (vale para todo o nginx).

# Não mostra a versão do nginx nas respostas e páginas de erro.
server_tokens off;

# Limites de requisições por IP real (zonas usadas em centralaurora.conf).
limit_req_zone $binary_remote_addr zone=aurora_sensivel:10m rate=10r/m;
limit_req_zone $binary_remote_addr zone=aurora_api:10m rate=120r/m;

# Atrás da Cloudflare: o IP real do visitante vem no CF-Connecting-IP, e só confiamos nele
# quando a conexão vem de um IP da própria Cloudflare (lista abaixo, baixada na ativação).
real_ip_header CF-Connecting-IP;
__CLOUDFLARE_IPS__
