// Entry point para a Vercel: toda requisição HTTP é roteada para cá
// (veja vercel.json) e tratada pelo mesmo app Express usado localmente.
const { createApp } = require('../src/app');

const app = createApp();

module.exports = app;
