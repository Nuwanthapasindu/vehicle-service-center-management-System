const crypto = require("crypto");
const AuthThrottle = require("../model/AuthThrottle");

const LOGIN_LIMIT = { limit: 5, windowMs: 15 * 60 * 1000 };
const OTP_SMS_LIMIT = { limit: 3, windowMs: 15 * 60 * 1000 };

const toKey = (scope, subject) =>
  crypto.createHash("sha256").update(`${scope}:${subject}`).digest("hex");

/**
 * Counts one attempt for `subject` and says whether it is over the limit.
 * The increment is a single atomic update, so parallel requests cannot slip
 * past the limit. Call it BEFORE the check being protected.
 */
const hit = async (scope, subject, { limit, windowMs }) => {
  const key = toKey(scope, subject);
  const now = new Date();
  const windowEnd = new Date(now.getTime() + windowMs);
  const windowOpen = { $gt: ["$expiresAt", now] };
  const update = [
    {
      $set: {
        count: {
          $cond: [windowOpen, { $add: [{ $ifNull: ["$count", 0] }, 1] }, 1],
        },
        expiresAt: { $cond: [windowOpen, "$expiresAt", windowEnd] },
      },
    },
  ];

  let doc;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      doc = await AuthThrottle.findOneAndUpdate({ key }, update, {
        upsert: true,
        new: true,
      });
      break;
    } catch (error) {
      // Two first-time requests raced to create the same key; retry once.
      if (error.code !== 11000 || attempt === 1) throw error;
    }
  }

  return {
    count: doc.count,
    blocked: doc.count > limit,
    retryAfterSeconds: Math.max(
      1,
      Math.ceil((doc.expiresAt.getTime() - now.getTime()) / 1000),
    ),
  };
};

const reset = async (scope, subject) => {
  await AuthThrottle.deleteOne({ key: toKey(scope, subject) });
};

module.exports = { hit, reset, LOGIN_LIMIT, OTP_SMS_LIMIT };
