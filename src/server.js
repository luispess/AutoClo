// Entry point para rodar localmente (node src/server.js / npm run dev).
const { createApp } = require('./app');

const app = createApp();
const port = Number(process.env.PORT) || 3000;
const host = '0.0.0.0';

app.listen(port, host, () => {
  console.log(`agent-hub-backend rodando em http://${host}:${port}`);
});
