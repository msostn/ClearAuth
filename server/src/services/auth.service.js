const jwt = require('jsonwebtoken');
const env = require('../config/env');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');

function signToken(user) {
  return jwt.sign({ sub: String(user._id), role: user.role }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN,
  });
}

async function login(email, password) {
  const user = await User.findOne({ email }).select('+passwordHash');
  // Same message for "no such user" and "wrong password", so emails can't be probed.
  const ok = user && (await user.comparePassword(password));
  if (!ok) throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect');

  return { token: signToken(user), user: user.toJSON() };
}

module.exports = { login, signToken };
