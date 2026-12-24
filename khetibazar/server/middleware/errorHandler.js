const { fail } = require('../lib');

function notFound(req, res, next) {
  next(fail(404, 'NOT_FOUND', 'This address does not exist.'));
}

// Central error handler. Every error leaves the API as { error: { code, message, field? } }.
function errorHandler(err, req, res, next) {
  let status = Number(err.status || err.statusCode) || 500;
  let code = typeof err.code === 'string' && /^[A-Z_]+$/.test(err.code) ? err.code : null;
  let message = err.message || 'Something went wrong.';

  if (err.type === 'entity.too.large') {
    status = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'The uploaded data is too large. Use an image smaller than 1.5 MB.';
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    code = 'BAD_REQUEST';
    message = 'The request body is not valid JSON.';
  } else if (!code) {
    code = status === 404 ? 'NOT_FOUND' : status === 500 ? 'SERVER_ERROR' : 'BAD_REQUEST';
  }

  if (status >= 500) {
    console.error('Server error:', err);
    message = 'Something went wrong. Please try again.';
    code = 'SERVER_ERROR';
  }

  if (res.headersSent) return next(err);
  res.status(status).json({
    error: { code, message, ...(err.field ? { field: err.field } : {}) }
  });
}

module.exports = { notFound, errorHandler };
