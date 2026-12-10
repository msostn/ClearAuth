const jwt = require('jsonwebtoken');
const env = require('../config/env');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

// Verifies "Authorization: Bearer <token>" and attaches the current user to req.user.
// The user is re-loaded on every request so a deleted user's old token stops working.
const authenticate = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) throw ApiError.unauthenticated();

  let payload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET);
  } catch {
    throw ApiError.unauthenticated('Session is invalid or has expired');
  }

  const user = await User.findById(payload.sub).lean();
  if (!user) throw ApiError.unauthenticated('Session is invalid or has expired');

  req.user = user;
  next();
});

// Usage: router.post('/x', authenticate, requireRole('doctor'), handler)
const requireRole =
  (...roles) =>
  (req, _res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(ApiError.forbidden('FORBIDDEN_ROLE', `Requires role: ${roles.join(' or ')}`));
    }
    return next();
  };

module.exports = { authenticate, requireRole };
