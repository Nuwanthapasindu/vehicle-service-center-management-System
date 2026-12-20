const { rateLimit } = require("express-rate-limit");
const AppError = require("../error/AppError");

// Wide per-IP limit for the public auth endpoints. The per-account limits in
// util/authThrottle.js are the ones that stop password and code guessing.
// Behind a reverse proxy, set TRUST_PROXY (see app.js) or every user shares one IP.
module.exports.authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res, next) =>
    next(new AppError("Too many requests. Please try again later.", 429)),
});
