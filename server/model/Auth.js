const mongoose = require("mongoose");
const Schema = mongoose.Schema;
const { OTP_PURPOSES } = require("../util/constants");

const authSchema = new Schema(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    userName: {
      type: String,
      required: true,
      unique: true,
    },
    password: {
      type: String,
      required: true,
    },
    // One-time code state (account verification or password reset).
    // Only an HMAC of the code is stored, never the code itself.
    otpHash: { type: String, default: null },
    otpPurpose: {
      type: String,
      enum: Object.values(OTP_PURPOSES),
      default: null,
    },
    otpExpiresAt: { type: Date, default: null },
    otpAttempts: { type: Number, default: 0 },
    // Refresh tokens issued before this moment are rejected.
    passwordChangedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
  },
);

module.exports = mongoose.model("Auth", authSchema);
