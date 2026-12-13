// =====================================================================
// Avanço automático de execuções.
//
// A Vercel não mantém processo em segundo plano; este endpoint é o
// "worker" acionado por um cron externo (GitHub Actions agendado ou
// Vercel Cron em planos que suportam intervalos curtos). Ele pega runs
// 'running' com lease livre, avança alguns passos e devolve o resultado.
// =====================================================================
const express = require('express');
const engine = require('../agents/engine');
const { query } = require('../db/pool');
const { requireCronSecret } = require('../middleware/auth');

const router = express.Router();

async function advanceHandler(req, res, next) {
  try {
    const limit = Math.min(5, Math.max(1, Number(req.query.limit) || 3));
    const steps = Math.min(6, Math.max(1, Number(req.query.steps) || 2));

    const { rows } = await query(
      `SELECT id FROM runs
        WHERE status = 'running'
          AND (lease_expires_at IS NULL OR lease_expires_at < now())
        ORDER BY updated_at ASC
        LIMIT $1`,
      [limit]
    );

    const results = [];
    for (const row of rows) {
      try {
        const run = await engine.advanceRun(row.id, { maxSteps: steps });
        results.push({ id: row.id, status: run.status, stepCount: run.step_count });
      } catch (err) {
        results.push({ id: row.id, error: err.message });
      }
    }

    res.json({ ok: true, picked: rows.length, advanced: results });
  } catch (err) {
    next(err);
  }
}

router.get('/advance', requireCronSecret, advanceHandler);
router.post('/advance', requireCronSecret, advanceHandler);

module.exports = router;
