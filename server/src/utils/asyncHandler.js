// Express 4 does not catch rejected promises from async handlers.
// Wrapping each controller forwards any thrown error to the error middleware.
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

module.exports = asyncHandler;
