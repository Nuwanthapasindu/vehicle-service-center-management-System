const User = require("../model/User");
const Auth = require("../model/Auth");
const jwt = require("jsonwebtoken");
const AppError = require("../error/AppError");
const {
  hashPassword,
  comparePasswordAsync,
  DUMMY_HASH,
} = require("../util/password");
const {
  validatedRegister,
  validatedLogin,
  validatedAccountVerification,
  validatedResendAccountVerification,
  validatedResetPassword,
} = require("../validation/auth.validation");
const { sendSms } = require("../util/smsSender");
const {
  generateOtp,
  hashOtp,
  hashesMatch,
  OTP_TTL_MS,
  OTP_MAX_ATTEMPTS,
} = require("../util/otp");
const { OTP_PURPOSES } = require("../util/constants");
const {
  isMobile,
  toCanonicalMobile,
  mobileVariants,
} = require("../util/mobile");
const authThrottle = require("../util/authThrottle");

// One message for every login failure, so responses never say which part was wrong.
const INVALID_CREDENTIALS = "Invalid username/mobile number or password";
// One message whether or not the number is registered.
const OTP_REQUEST_MESSAGE =
  "If this mobile number is registered, a verification code has been sent.";

const tooManyRequests = (retryAfterSeconds, message) => {
  const error = new AppError(
    message || "Too many attempts. Please try again later.",
    429,
  );
  error.retryAfterSeconds = retryAfterSeconds;
  return error;
};

const signAccessToken = (user) =>
  jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, {
    algorithm: "HS512",
    expiresIn: "1h",
  });

const signRefreshToken = (user) =>
  jwt.sign({ id: user._id }, process.env.REFRESH_TOKEN_SECRET, {
    algorithm: "HS512",
    expiresIn: "30d",
  });

// SMS is sent after the response is decided, so the response time does not
// reveal whether a number is registered. Failures are logged, not returned.
const sendSmsInBackground = (mobile, message) => {
  Promise.resolve()
    .then(() => sendSms(mobile, message))
    .catch((error) => console.error("SMS delivery failed:", error.message));
};

// The active, non-deleted user for a mobile number in any stored format.
// Returns null when there is none, or when the number is ambiguous.
const findUserByMobile = async (mobile) => {
  const variants = mobileVariants(mobile);
  if (variants.length === 0) return null;
  const users = await User.find({
    mobile: { $in: variants },
    isDeleted: false,
  })
    .limit(2)
    .lean();
  if (users.length > 1) {
    console.warn(
      `Mobile number matches several accounts: ${users.map((u) => u._id).join(", ")}`,
    );
    return null;
  }
  return users[0] || null;
};

// What to store on Auth for a freshly issued code.
const buildOtp = (userId, purpose) => {
  const otp = generateOtp();
  return {
    otp,
    fields: {
      otpHash: hashOtp(userId, purpose, otp),
      otpPurpose: purpose,
      otpExpiresAt: new Date(Date.now() + OTP_TTL_MS),
      otpAttempts: 0,
    },
  };
};

// Issues a code for the user's Auth. Returns null if the user has no Auth.
const issueOtp = async (userId, purpose) => {
  const { otp, fields } = buildOtp(userId, purpose);
  const result = await Auth.updateOne({ user: userId }, { $set: fields });
  return result.matchedCount === 1 ? otp : null;
};

// Checks a code and consumes it. Each try is counted before it is compared,
// codes expire, work once, and only for the purpose they were issued for.
const consumeOtp = async (mobile, purpose, code) => {
  const user = await findUserByMobile(mobile);
  if (!user) return null;

  const auth = await Auth.findOneAndUpdate(
    {
      user: user._id,
      otpHash: { $ne: null },
      otpPurpose: purpose,
      otpExpiresAt: { $gt: new Date() },
      otpAttempts: { $lt: OTP_MAX_ATTEMPTS },
    },
    { $inc: { otpAttempts: 1 } },
    { new: true },
  );
  if (!auth) return null;
  if (!hashesMatch(auth.otpHash, hashOtp(user._id, purpose, code))) return null;

  const cleared = await Auth.updateOne(
    { _id: auth._id, otpHash: auth.otpHash },
    {
      $set: {
        otpHash: null,
        otpPurpose: null,
        otpExpiresAt: null,
        otpAttempts: 0,
      },
    },
  );
  return cleared.modifiedCount === 1 ? { user, auth } : null;
};

// Counts a code request for this number, whether or not it is registered.
const throttleOtpRequest = async (mobile) => {
  const result = await authThrottle.hit(
    "otp-sms",
    toCanonicalMobile(mobile),
    authThrottle.OTP_SMS_LIMIT,
  );
  if (result.blocked) throw tooManyRequests(result.retryAfterSeconds);
};

module.exports.register = async (payload) => {
  //  VALIDATING PAYLOAD
  const { error, value } = validatedRegister(payload);
  if (error) throw new AppError(error.details[0].message, 400);

  const mobile = toCanonicalMobile(value.mobile);

  //   CHECK IF USER ALREADY EXISTS
  const existingAuth = await Auth.findOne({ userName: value.userName });
  if (existingAuth) throw new AppError("Username already exists", 400);

  const existingUser = await User.findOne({
    mobile: { $in: mobileVariants(mobile) },
  });
  if (existingUser) throw new AppError("Mobile number already registered", 400);

  let savedUser = null;
  let savedAuth = null;
  try {
    savedUser = await new User({
      name: value.name,
      mobile,
      address: value.address,
    }).save();

    const { otp, fields } = buildOtp(savedUser._id, OTP_PURPOSES.VERIFY);
    savedAuth = await new Auth({
      user: savedUser._id,
      userName: value.userName,
      password: hashPassword(value.password),
      ...fields,
    }).save();

    // Send OTP via SMS
    try {
      await sendSms(
        savedUser.mobile,
        ` Welcome! Your verification code is:  ${otp}. Use this code to verify your mobile number. Thank you!`,
      );
    } catch (smsError) {
      throw new AppError("Failed to send verification SMS", 500);
    }

    return "User registration success. Please verify your mobile number.";
  } catch (error) {
    // Roll back whatever was created
    await Promise.all([
      savedAuth ? Auth.findByIdAndDelete(savedAuth._id) : null,
      savedUser ? User.findByIdAndDelete(savedUser._id) : null,
    ]).catch((rollbackError) => console.error(rollbackError));
    if (error.code === 11000)
      throw new AppError("Username or mobile number already registered", 400);
    throw new AppError(error.message, error.statusCode || 500);
  }
};

// Finds the account a login identifier (username or mobile number) refers to.
const findLoginAccount = async (identifier) => {
  if (isMobile(identifier)) {
    const user = await findUserByMobile(identifier);
    if (user) {
      const auth = await Auth.findOne({ user: user._id });
      return auth ? { auth, user } : null;
    }
    // Not a registered mobile number: it may still be a username.
  }
  const auth = await Auth.findOne({ userName: identifier }).populate("user");
  if (!auth || !auth.user || auth.user.isDeleted) return null;
  return { auth, user: auth.user };
};

module.exports.login = async (payload) => {
  // VALIDATE PAYLOAD
  const { error, value } = validatedLogin(payload);
  if (error) throw new AppError(error.details[0].message, 400);
  const identifier = value.identifier ?? value.userName;

  const account = await findLoginAccount(identifier);

  // Attempts are counted per account, so a username and a mobile number for
  // the same account share one limit. Unknown identifiers are limited too, so
  // the response does not show which accounts exist.
  const subject = account
    ? `account:${account.user._id}`
    : `unknown:${toCanonicalMobile(identifier) || identifier.toLowerCase()}`;
  const throttle = await authThrottle.hit(
    "login",
    subject,
    authThrottle.LOGIN_LIMIT,
  );
  if (throttle.blocked) {
    throw tooManyRequests(
      throttle.retryAfterSeconds,
      "Too many failed login attempts. Please try again later.",
    );
  }

  // Always compare against a hash, so unknown accounts cost the same time.
  const passwordMatches = await comparePasswordAsync(
    value.password,
    account ? account.auth.password : DUMMY_HASH,
  );
  if (!account || !passwordMatches)
    throw new AppError(INVALID_CREDENTIALS, 400);

  await authThrottle.reset("login", subject);

  // CHECK USER IS VERIFIED (Active)
  if (!account.user.isActive) throw new AppError("Account not verified", 401);

  return {
    accessToken: signAccessToken(account.user),
    refreshToken: signRefreshToken(account.user),
  };
};

module.exports.accountVerification = async (payload) => {
  //  VALIDATE PAYLOAD
  const { error, value } = validatedAccountVerification(payload);
  if (error) throw new AppError(error.details[0].message, 400);

  const result = await consumeOtp(value.mobile, OTP_PURPOSES.VERIFY, value.otp);
  if (!result) throw new AppError("Invalid OTP", 400);

  await User.findByIdAndUpdate(result.user._id, { isActive: true });
  return "Account verified successfully";
};

module.exports.refreshToken = async (refreshToken) => {
  if (!refreshToken || typeof refreshToken !== "string")
    throw new AppError("refresh token required", 400);

  // Failures stay at 400: the clients retry a 401 by refreshing again, which loops.
  let decoded;
  try {
    decoded = jwt.verify(refreshToken, process.env.REFRESH_TOKEN_SECRET, {
      algorithms: ["HS512"],
    });
  } catch (error) {
    throw new AppError("Invalid refresh token", 400);
  }

  const user = await User.findById(decoded.id);
  if (!user || !user.isActive || user.isDeleted)
    throw new AppError("Invalid refresh token", 400);

  // A password change ends every refresh token issued before it.
  const auth = await Auth.findOne({ user: user._id }).select(
    "passwordChangedAt",
  );
  if (
    auth?.passwordChangedAt &&
    decoded.iat < Math.floor(auth.passwordChangedAt.getTime() / 1000)
  )
    throw new AppError("Invalid refresh token", 400);

  return signAccessToken(user);
};

module.exports.resendAccountVerification = async (payload) => {
  // VALIDATE PAYLOAD
  const { error, value } = validatedResendAccountVerification(payload);
  if (error) throw new AppError(error.details[0].message, 400);

  await throttleOtpRequest(value.mobile);

  // Only accounts still waiting for verification get a code, but the
  // response is the same for every number.
  const user = await findUserByMobile(value.mobile);
  if (user && !user.isActive) {
    const otp = await issueOtp(user._id, OTP_PURPOSES.VERIFY);
    if (otp) {
      sendSmsInBackground(
        user.mobile,
        ` Welcome! Your verification code is: ${otp}. Use this code to verify your mobile number. Thank you!`,
      );
    }
  }
  return OTP_REQUEST_MESSAGE;
};

module.exports.authenticatedUser = async (authUser) => {
  if (!authUser) throw new AppError("Unauthorized", 401);
  return authUser;
};

module.exports.forgotPassword = async (payload) => {
  // VALIDATE PAYLOAD
  const { error, value } = validatedResendAccountVerification(payload);
  if (error) throw new AppError(error.details[0].message, 400);

  await throttleOtpRequest(value.mobile);

  // The account stays usable while a reset is pending; the response is the
  // same for every number.
  const user = await findUserByMobile(value.mobile);
  if (user) {
    const otp = await issueOtp(user._id, OTP_PURPOSES.RESET);
    if (otp) {
      sendSmsInBackground(
        user.mobile,
        ` Hi! A password reset was requested. Your verification code is: ${otp}. If this wasn't you, please ignore this.`,
      );
    }
  }
  return OTP_REQUEST_MESSAGE;
};

module.exports.resetPassword = async (payload) => {
  // VALIDATE PAYLOAD
  const { error, value } = validatedResetPassword(payload);
  if (error) throw new AppError(error.details[0].message, 400);

  const result = await consumeOtp(value.mobile, OTP_PURPOSES.RESET, value.otp);
  if (!result) throw new AppError("Invalid OTP", 400);
  const { user, auth } = result;

  await Auth.updateOne(
    { _id: auth._id },
    {
      $set: {
        password: hashPassword(value.password),
        passwordChangedAt: new Date(),
      },
    },
  );

  // Receiving the code proves the number is theirs, so this also activates
  // accounts that never completed verification.
  if (!user.isActive) {
    await User.findByIdAndUpdate(user._id, { isActive: true });
  }

  // A reset clears any login lockout on the account.
  await authThrottle.reset("login", `account:${user._id}`);

  sendSmsInBackground(
    user.mobile,
    " Success! Your password has been reset. If you did not make this change, please contact us immediately.",
  );

  return "Password reset successfully";
};
