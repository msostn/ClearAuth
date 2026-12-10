const mongoose = require('mongoose');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');

const notFound = (req, _res, next) => next(ApiError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));

// Every error leaves the API in one shape: { error: { code, message, details? } }
// eslint-disable-next-line no-unused-vars
function errorHandler(err, _req, res, _next) {
  let error = err;

  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
    error = ApiError.badRequest('VALIDATION_ERROR', 'Data validation failed', details);
  } else if (err instanceof mongoose.Error.CastError) {
    // A malformed id can never match a record.
    error = ApiError.notFound();
  } else if (err && err.code === 11000) {
    error = ApiError.conflict('DUPLICATE', 'A record with this value already exists', err.keyValue);
  } else if (err && err.type === 'entity.parse.failed') {
    error = ApiError.badRequest('INVALID_JSON', 'Request body is not valid JSON');
  } else if (err && err.type === 'entity.too.large') {
    error = new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
  }

  if (!(error instanceof ApiError)) {
    // Unexpected: log it, hide internals from the client.
    // eslint-disable-next-line no-console
    if (env.NODE_ENV !== 'test') console.error(err);
    error = new ApiError(500, 'INTERNAL_ERROR', 'Something went wrong');
    if (env.NODE_ENV === 'development') error.details = { message: err.message };
  }

  res.status(error.status).json({
    error: {
      code: error.code,
      message: error.message,
      ...(error.details !== undefined && { details: error.details }),
    },
  });
}

module.exports = { notFound, errorHandler };
