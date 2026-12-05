module.exports = {
  apps: [{ name: "aurora", script: "npm", args: "start", cwd: "/opt/aurora", env: { NODE_ENV: "production", PORT: "3000" }, max_memory_restart: "900M" }],
};
