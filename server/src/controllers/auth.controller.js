const asyncHandler = require('../utils/asyncHandler');
const authService = require('../services/auth.service');

const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  res.json(await authService.login(email, password));
});

const me = (req, res) => {
  const { passwordHash, __v, ...user } = req.user;
  res.json({ user });
};

module.exports = { login, me };
