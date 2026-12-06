/**
 * Duas instâncias do Next em modo cluster (o pm2 divide as visitas entre elas). No deploy, o "pm2 reload"
 * reinicia uma de cada vez: o site não sai do ar durante a atualização, e se uma travar a outra segue atendendo.
 * Servidor com 1 CPU e 4 GB: 2 instâncias é o equilíbrio (cada uma usa ~250-400 MB).
 */
module.exports = {
  apps: [{
    name: "aurora",
    script: "node_modules/next/dist/bin/next",
    args: "start",
    cwd: "/opt/aurora",
    exec_mode: "cluster",
    instances: 2,
    env: { NODE_ENV: "production", PORT: "3000" },
    max_memory_restart: "700M",
    listen_timeout: 15000, // espera a instância nova subir antes de desligar a antiga
    kill_timeout: 10000,   // dá tempo de terminar as requisições em andamento
  }],
};
