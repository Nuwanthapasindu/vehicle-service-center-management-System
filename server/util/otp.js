const crypto = require("crypto");

const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;

// 000000 - 999999 (randomInt's upper bound is exclusive)
const generateOtp = () =>
  crypto.randomInt(0, 1000000).toString().padStart(6, "0");

// Codes are stored as an HMAC bound to the user and purpose, never in plain text.
const hashOtp = (userId, purpose, otp) => {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET is not configured");
  return crypto
    .createHmac("sha256", secret)
    .update(`otp:${userId}:${purpose}:${otp}`)
    .digest("hex");
};

const hashesMatch = (a, b) => {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
};

module.exports = generateOtp;
module.exports.generateOtp = generateOtp;
module.exports.hashOtp = hashOtp;
module.exports.hashesMatch = hashesMatch;
module.exports.OTP_TTL_MS = OTP_TTL_MS;
module.exports.OTP_MAX_ATTEMPTS = OTP_MAX_ATTEMPTS;
