const { Pool } = require('@neondatabase/serverless');
const env = require('../config/env');

let pool;

// Reutiliza o pool entre invocações "quentes" da função serverless da Vercel.
function getPool() {
  if (!pool) {
    if (!env.databaseUrl) {
      throw new Error(
        'DATABASE_URL não configurada. Defina a connection string do Neon (veja .env.example).'
      );
    }
    pool = new Pool({ connectionString: env.databaseUrl });
  }
  return pool;
}

async function query(text, params) {
  const p = getPool();
  return p.query(text, params);
}

// Executa uma função dentro de uma transação, com COMMIT/ROLLBACK automáticos.
async function withTransaction(fn) {
  const p = getPool();
  const client = await p.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { getPool, query, withTransaction };
