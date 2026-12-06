# Segurança do site — roteiro de ativação (tudo gratuito)

Já está pronto no código (sobe junto no próximo release):

- **Cabeçalhos de segurança** em todas as páginas (`next.config.ts`): HSTS, anti-clickjacking, `nosniff`, política de referência, permissões (microfone só para o próprio site).
- **IP real do visitante** (`lib/server/security.ts`): os limites de tentativas de login/checkout não podem mais ser burlados com um cabeçalho `X-Forwarded-For` falso.
- **Turnstile** (anti-robô da Cloudflare) no login com senha, no pedido de código e no checkout. Fica **desligado** até as chaves serem colocadas no `.env`.
- **nginx do domínio** (`deploy/nginx/`): HTTPS, `www` → endereço principal, limite de 10 tentativas/min por IP em login/código/senha/checkout, versão do nginx escondida, IP real atrás da Cloudflare.
- **`deploy/ativar-dominio.sh`**: faz tudo de uma vez quando o DNS apontar.

Já existia no servidor: firewall (só portas 22, 80 e 443), fail2ban no SSH, atualizações automáticas de segurança, banco e WhatsApp só acessíveis por dentro.

---

## Ordem da ativação

### 1. Cloudflare (conta gratuita)
1. Crie a conta em https://dash.cloudflare.com/sign-up e clique em **Adicionar site** → `centralaurora.com.br` → plano **Free**.
2. Em **DNS → Registros**, deixe só estes (apague o que vier importado e não for usado):
   | Tipo | Nome | Conteúdo | Proxy |
   |---|---|---|---|
   | A | `@` | `189.12.104.31` | **Somente DNS (nuvem cinza)** por enquanto |
   | A | `www` | `189.12.104.31` | **Somente DNS (nuvem cinza)** por enquanto |
   Se houver e-mail no domínio, mantenha os registros MX/TXT dele.
3. A Cloudflare mostra **dois servidores de nomes** (ex.: `xxx.ns.cloudflare.com`). No **Registro.br** → domínio → **Alterar servidores DNS**, troque pelos dois da Cloudflare. (Não use os da Hostinger.)
4. Espere a Cloudflare dizer **"Ativo"** (minutos a algumas horas).

### 2. Servidor (eu rodo)
```
bash /opt/aurora/deploy/ativar-dominio.sh
```
Emite o certificado, liga o HTTPS e os limites no nginx, troca o endereço do site e publica.

### 3. Ligar a proteção da Cloudflare
1. **DNS**: mude os dois registros para **Com proxy (nuvem laranja)**.
2. **SSL/TLS → Visão geral**: modo **Completo (estrito)** / *Full (strict)*.
3. **SSL/TLS → Certificados de borda**: **Sempre usar HTTPS** = ligado; **Versão mínima do TLS** = 1.2; **Reescritas automáticas de HTTPS** = ligado.
4. **Segurança → Configurações**: nível de segurança **Médio**; **Verificação de integridade do navegador** ligada.
5. **Segurança → Bots**: **NÃO** ligue o *Bot Fight Mode*. No plano gratuito ele não pode ter exceções e pode bloquear os avisos de pagamento do Mercado Pago (que vêm de servidores, não de navegadores).
6. **Segurança → WAF → Regras de limitação de taxa** (1 regra grátis): nome "login", se *URI Path* **começa com** `/api/auth/` → **Bloquear** por 10 s quando passar de **20 requisições em 10 s** por IP.
7. **Regras de cache**: não precisa mexer (a Cloudflare não guarda as páginas dinâmicas por padrão). Se criar alguma regra de cache, **exclua `/api/`**.
8. **Notificações**: ative o aviso de ataque DDoS por e-mail (grátis).

### 4. Turnstile (anti-robô, opcional mas recomendado)
1. No painel da Cloudflare: **Turnstile → Adicionar widget**. Nome "Instituto Aurora", domínios `centralaurora.com.br`, modo **Gerenciado**.
2. Ele mostra a **Chave do site** e a **Chave secreta**. Eu coloco no servidor:
   ```
   NEXT_PUBLIC_TURNSTILE_SITE_KEY=...   (chave do site — pública)
   TURNSTILE_SECRET_KEY=...             (chave secreta)
   ```
   e rodo o release (a chave do site entra no build). Quase ninguém vê a verificação: a caixinha só aparece quando a Cloudflare desconfia de robô.

### 5. Mercado Pago
O webhook já está cadastrado em `https://centralaurora.com.br/api/webhooks/mercadopago`. Depois da ativação, conferir no log (`pm2 logs aurora | grep "mp webhook"`) se os avisos chegam com `assinatura=ok`; se sim, ligar `MP_WEBHOOK_ENFORCE=1` no `.env`.

---

## Extras opcionais (pedem confirmação antes)

- **SSH só com chave** (hoje aceita senha do root): `PasswordAuthentication no` em `/etc/ssh/sshd_config.d/`. Antes, confirmar que quem precisa entrar tem chave SSH. O console web da Hostinger continua funcionando.
- **Servidor aceitando só a Cloudflare** nas portas 80/443 (`ufw` liberando apenas os IPs da Cloudflare): fecha o acesso direto pelo IP, mas o endereço `189-12-104-31.sslip.io` para de funcionar e, se um dia a Cloudflare for desligada, o site cai até reabrir as portas.
- **fail2ban no nginx**: atrás da Cloudflare **não** usar (ele bloquearia IPs da própria Cloudflare). Os limites do nginx e da Cloudflare já cobrem.
