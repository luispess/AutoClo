// Entry point para rodar localmente (node src/server.js / npm run dev).
const { createApp } = require('./app');

const app = createApp();
const port = process.env.PORT || 3000;

app.listen(port, () => {
  console.log(`agent-hub-backend rodando em http://localhost:${port}`);
});
