function errorHandler(err, req, res, next) { // eslint-disable-line no-unused-vars
  console.error(err);
  const status = err.status || 500;
  res.status(status).json({
    error: err.publicMessage || 'Erro interno no servidor.',
    detail: process.env.NODE_ENV === 'production' ? undefined : String(err.message || err),
  });
}

module.exports = { errorHandler };
