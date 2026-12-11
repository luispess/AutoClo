#!/usr/bin/env node
// Aplica as migrations em migrations/*.sql, em ordem, preferindo a conexão direta (DATABASE_URL_UNPOOLED).
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const { Pool } = require('@neondatabase/serverless');

dotenv.config({ path: path.resolve(__dirname, '..', '.env.local') });
dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

async function main() {
  const dir = path.join(__dirname, '..', 'migrations');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  const connectionString = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('Defina DATABASE_URL_UNPOOLED ou DATABASE_URL no .env / .env.local (string de conexão da Neon).');
  }
  const pool = new Pool({ connectionString });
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
