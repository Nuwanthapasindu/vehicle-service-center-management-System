const mongoose = require("mongoose");
const Schema = mongoose.Schema;

// One document per throttled subject. `key` is a hash, so no usernames or
// phone numbers are stored here. MongoDB removes the document after `expiresAt`.
const authThrottleSchema = new Schema({
  key: { type: String, required: true, unique: true },
  count: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true },
});

authThrottleSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("AuthThrottle", authThrottleSchema);
