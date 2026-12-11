#!/usr/bin/env node
// Aplica as migrations em migrations/*.sql, em ordem, no banco apontado por DATABASE_URL.
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Pool } = require('@neondatabase/serverless');

async function main() {
  const dir = path.join(__dirname, '..', 'migrations');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  if (!process.env.DATABASE_URL) {
    throw new Error('Defina DATABASE_URL no .env (string de conexão da Neon).');
  }
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    for (const file of files) {
      const sql = fs.readFileSync(path.join(dir, file), 'utf8');
      console.log(`Aplicando migration: ${file}`);
      await pool.query(sql);
    }
    console.log('Migrations aplicadas com sucesso.');
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Falha ao migrar:', err);
  process.exit(1);
});
