const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const { MongoMemoryServer } = require("mongodb-memory-server");

process.env.JWT_SECRET = "test-jwt-secret";
process.env.REFRESH_TOKEN_SECRET = "test-refresh-secret";

// Clear existing models to prevent OverwriteModelError in watch mode
Object.keys(mongoose.models).forEach((key) => {
  delete mongoose.models[key];
});

jest.mock("../../util/smsSender", () => ({
  sendSms: jest.fn().mockResolvedValue({}),
}));

const User = require("../../model/User");
const Auth = require("../../model/Auth");
const AuthThrottle = require("../../model/AuthThrottle");
const { sendSms } = require("../../util/smsSender");
const { hashPassword } = require("../../util/password");
const {
  register,
  login,
  accountVerification,
  refreshToken,
  resendAccountVerification,
  forgotPassword,
  resetPassword,
} = require("../../controller/auth.controller");

const GENERIC_LOGIN_ERROR = "Invalid username/mobile number or password";
const PASSWORD = "Password@123";
const NEW_PASSWORD = "NewPassword@456";

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await Promise.all([
    User.init(),
    Auth.init(),
    AuthThrottle.init(),
  ]);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Auth.deleteMany({}),
    AuthThrottle.deleteMany({}),
  ]);
  sendSms.mockClear();
  sendSms.mockResolvedValue({});
});

const flush = () => new Promise((resolve) => setImmediate(resolve));

const createAccount = async ({
  mobile = "0771234567",
  userName = "alice",
  password = PASSWORD,
  isActive = true,
  isDeleted = false,
  role = "CUSTOMER",
} = {}) => {
  const user = await User.create({
    name: "Test User",
    mobile,
    address: "1 Main St",
    role,
    isActive,
    isDeleted,
  });
  const auth = await Auth.create({
    user: user._id,
    userName,
    password: hashPassword(password),
  });
  return { user, auth };
};

const lastSmsCode = () => {
  const message = sendSms.mock.calls.at(-1)[1];
  return message.match(/\b(\d{6})\b/)[1];
};

const rejection = async (promise) => {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("expected the call to be rejected");
};

describe("login by username or mobile number", () => {
  test("logs in with a username", async () => {
    await createAccount();
    const tokens = await login({ identifier: "alice", password: PASSWORD });
    expect(tokens.accessToken).toBeDefined();
    expect(tokens.refreshToken).toBeDefined();
  });

  test("still accepts the userName field sent by installed mobile builds", async () => {
    await createAccount();
    const tokens = await login({ userName: "alice", password: PASSWORD });
    expect(tokens.accessToken).toBeDefined();
  });

  test.each([
    ["0771234567", "0771234567"],
    ["0771234567", "+94771234567"],
    ["0771234567", "94771234567"],
    ["0771234567", "771234567"],
    ["+94771234567", "0771234567"],
    ["94771234567", "+94771234567"],
    ["771234567", "94771234567"],
  ])(
    "finds a number stored as %s when the user types %s",
    async (stored, typed) => {
      const { user } = await createAccount({ mobile: stored });
      const { accessToken } = await login({
        identifier: typed,
        password: PASSWORD,
      });
      expect(jwt.decode(accessToken).id).toBe(String(user._id));
    },
  );

  test("issues an access token that carries the role", async () => {
    await createAccount({ role: "ADMIN" });
    const { accessToken } = await login({
      identifier: "alice",
      password: PASSWORD,
    });
    const decoded = jwt.verify(accessToken, process.env.JWT_SECRET);
    expect(decoded.role).toBe("ADMIN");
  });

  test("a username and a mobile number reach the same account", async () => {
    const { user } = await createAccount();
    const byName = await login({ identifier: "alice", password: PASSWORD });
    const byMobile = await login({
      identifier: "0771234567",
      password: PASSWORD,
    });
    expect(jwt.decode(byName.accessToken).id).toBe(String(user._id));
    expect(jwt.decode(byMobile.accessToken).id).toBe(String(user._id));
  });

  test("a mobile-like username still works when no account has that number", async () => {
    // Created before usernames like this were rejected
    await createAccount({ userName: "0712345678", mobile: "0779999999" });
    const tokens = await login({
      identifier: "0712345678",
      password: PASSWORD,
    });
    expect(tokens.accessToken).toBeDefined();
  });

  test("a number registered to someone else wins over a mobile-like username", async () => {
    const owner = await createAccount({
      userName: "owner",
      mobile: "0712345678",
    });
    await createAccount({ userName: "0712345678", mobile: "0779999999" });
    const { accessToken } = await login({
      identifier: "0712345678",
      password: PASSWORD,
    });
    expect(jwt.decode(accessToken).id).toBe(String(owner.user._id));
  });

  test("refuses a number that matches two accounts", async () => {
    await createAccount({ userName: "first", mobile: "0771234567" });
    await createAccount({ userName: "second", mobile: "+94771234567" });
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    const error = await rejection(
      login({ identifier: "0771234567", password: PASSWORD }),
    );
    expect(error.message).toBe(GENERIC_LOGIN_ERROR);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
    // The usernames still work
    expect(
      (await login({ identifier: "first", password: PASSWORD })).accessToken,
    ).toBeDefined();
  });

  describe("failures all look the same", () => {
    test("wrong password, unknown user, unknown number and deleted account", async () => {
      await createAccount();
      await createAccount({
        userName: "gone",
        mobile: "0772222222",
        isDeleted: true,
        isActive: false,
      });

      const attempts = [
        { identifier: "alice", password: "Wrong@1234" },
        { identifier: "0771234567", password: "Wrong@1234" },
        { identifier: "nobody", password: PASSWORD },
        { identifier: "0713333333", password: PASSWORD },
        { identifier: "gone", password: PASSWORD },
        { identifier: "0772222222", password: PASSWORD },
      ];
      for (const attempt of attempts) {
        const error = await rejection(login(attempt));
        expect(error.message).toBe(GENERIC_LOGIN_ERROR);
        expect(error.statusCode).toBe(400);
      }
    });
  });

  test("rejects an unverified account, but only once the password is right", async () => {
    await createAccount({ isActive: false });
    const wrong = await rejection(
      login({ identifier: "alice", password: "Wrong@1234" }),
    );
    expect(wrong.message).toBe(GENERIC_LOGIN_ERROR);

    const error = await rejection(
      login({ identifier: "alice", password: PASSWORD }),
    );
    expect(error.message).toBe("Account not verified");
    expect(error.statusCode).toBe(401);
  });

  test("rejects operator objects instead of querying with them", async () => {
    await createAccount();
    const error = await rejection(
      login({ identifier: { $ne: "" }, password: { $ne: "" } }),
    );
    expect(error.statusCode).toBe(400);
  });
});

describe("login attempt limits", () => {
  test("locks an account after 5 failures, across username and mobile", async () => {
    await createAccount();
    for (let i = 0; i < 3; i++) {
      await rejection(login({ identifier: "alice", password: "Wrong@1234" }));
    }
    for (let i = 0; i < 2; i++) {
      await rejection(
        login({ identifier: "0771234567", password: "Wrong@1234" }),
      );
    }
    // Even the right password is refused while locked
    for (const identifier of ["alice", "0771234567", "+94771234567"]) {
      const error = await rejection(login({ identifier, password: PASSWORD }));
      expect(error.statusCode).toBe(429);
      expect(error.retryAfterSeconds).toBeGreaterThan(0);
    }
  });

  test("a successful login clears the count", async () => {
    await createAccount();
    for (let i = 0; i < 4; i++) {
      await rejection(login({ identifier: "alice", password: "Wrong@1234" }));
    }
    await login({ identifier: "alice", password: PASSWORD });
    for (let i = 0; i < 4; i++) {
      await rejection(login({ identifier: "alice", password: "Wrong@1234" }));
    }
    expect((await login({ identifier: "alice", password: PASSWORD })).accessToken)
      .toBeDefined();
  });

  test("unknown identifiers are limited the same way", async () => {
    for (let i = 0; i < 5; i++) {
      const error = await rejection(
        login({ identifier: "nobody", password: PASSWORD }),
      );
      expect(error.statusCode).toBe(400);
    }
    const error = await rejection(
      login({ identifier: "nobody", password: PASSWORD }),
    );
    expect(error.statusCode).toBe(429);
  });

  test("parallel guesses cannot get past the limit", async () => {
    await createAccount();
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () =>
        login({ identifier: "alice", password: "Wrong@1234" }),
      ),
    );
    const codes = results.map((r) => r.reason.statusCode);
    expect(codes.filter((c) => c === 400)).toHaveLength(5);
    expect(codes.filter((c) => c === 429)).toHaveLength(15);
  });

  test("the lock lifts when the window has passed", async () => {
    await createAccount();
    for (let i = 0; i < 6; i++) {
      await rejection(login({ identifier: "alice", password: "Wrong@1234" }));
    }
    await AuthThrottle.updateMany({}, { expiresAt: new Date(Date.now() - 1000) });
    expect((await login({ identifier: "alice", password: PASSWORD })).accessToken)
      .toBeDefined();
  });

  test("stores no usernames or numbers in the throttle collection", async () => {
    await createAccount();
    await rejection(login({ identifier: "alice", password: "Wrong@1234" }));
    const docs = await AuthThrottle.find().lean();
    expect(docs).toHaveLength(1);
    expect(JSON.stringify(docs)).not.toMatch(/alice|0771234567/);
  });
});

describe("register", () => {
  const payload = {
    name: "New User",
    mobile: "+94771234567",
    address: "1 Main St",
    userName: "newuser",
    password: PASSWORD,
  };

  test("stores the canonical number and a hashed code", async () => {
    await register(payload);
    const user = await User.findOne({ mobile: "0771234567" });
    expect(user).not.toBeNull();
    expect(user.isActive).toBe(false);

    const auth = await Auth.findOne({ user: user._id }).lean();
    const code = lastSmsCode();
    expect(auth.otpHash).toMatch(/^[0-9a-f]{64}$/);
    expect(auth.otpHash).not.toContain(code);
    expect(auth.otpPurpose).toBe("VERIFY");
    expect(auth.otpExpiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  test("rejects a number already stored in another format", async () => {
    await createAccount({ mobile: "94771234567" });
    const error = await rejection(register(payload));
    expect(error.message).toBe("Mobile number already registered");
  });

  test("rejects a username that looks like a mobile number", async () => {
    const error = await rejection(register({ ...payload, userName: "0712345678" }));
    expect(error.statusCode).toBe(400);
    expect(await User.countDocuments()).toBe(0);
  });

  test("rolls everything back when the SMS cannot be sent", async () => {
    sendSms.mockRejectedValueOnce(new Error("gateway down"));
    const error = await rejection(register(payload));
    expect(error.message).toBe("Failed to send verification SMS");
    expect(await User.countDocuments()).toBe(0);
    expect(await Auth.countDocuments()).toBe(0);
  });

  test("a new user can verify, then log in by mobile number", async () => {
    await register(payload);
    const notVerified = await rejection(
      login({ identifier: "0771234567", password: PASSWORD }),
    );
    expect(notVerified.statusCode).toBe(401);

    await accountVerification({ mobile: "0771234567", otp: lastSmsCode() });
    const tokens = await login({ identifier: "0771234567", password: PASSWORD });
    expect(tokens.accessToken).toBeDefined();
  });
});

describe("one-time codes", () => {
  const requestResetCode = async (mobile = "0771234567") => {
    await forgotPassword({ mobile });
    await flush();
    return lastSmsCode();
  };

  test("reset works with the right number and code, and logs the user in with the new password", async () => {
    await createAccount();
    const otp = await requestResetCode();
    expect(
      await resetPassword({
        mobile: "0771234567",
        otp,
        password: NEW_PASSWORD,
      }),
    ).toBe("Password reset successfully");

    expect(
      (await login({ identifier: "alice", password: NEW_PASSWORD })).accessToken,
    ).toBeDefined();
    const old = await rejection(
      login({ identifier: "alice", password: PASSWORD }),
    );
    expect(old.message).toBe(GENERIC_LOGIN_ERROR);
  });

  test("the number may be typed in another format than it is stored in", async () => {
    await createAccount({ mobile: "+94771234567" });
    const otp = await requestResetCode("0771234567");
    await resetPassword({ mobile: "771234567", otp, password: NEW_PASSWORD });
    expect(
      (await login({ identifier: "alice", password: NEW_PASSWORD })).accessToken,
    ).toBeDefined();
  });

  test("a code only works with the number it was sent to", async () => {
    await createAccount();
    await createAccount({ userName: "bob", mobile: "0772222222" });
    const otp = await requestResetCode("0771234567");
    const error = await rejection(
      resetPassword({ mobile: "0772222222", otp, password: NEW_PASSWORD }),
    );
    expect(error.message).toBe("Invalid OTP");
    expect(
      (await login({ identifier: "bob", password: PASSWORD })).accessToken,
    ).toBeDefined();
  });

  test("a code works once", async () => {
    await createAccount();
    const otp = await requestResetCode();
    await resetPassword({ mobile: "0771234567", otp, password: NEW_PASSWORD });
    const error = await rejection(
      resetPassword({ mobile: "0771234567", otp, password: "Another@789" }),
    );
    expect(error.message).toBe("Invalid OTP");
  });

  test("two requests using the same code cannot both succeed", async () => {
    await createAccount();
    const otp = await requestResetCode();
    const results = await Promise.allSettled([
      resetPassword({ mobile: "0771234567", otp, password: NEW_PASSWORD }),
      resetPassword({ mobile: "0771234567", otp, password: "Another@789" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  test("an expired code is refused", async () => {
    await createAccount();
    const otp = await requestResetCode();
    await Auth.updateOne({}, { otpExpiresAt: new Date(Date.now() - 1000) });
    const error = await rejection(
      resetPassword({ mobile: "0771234567", otp, password: NEW_PASSWORD }),
    );
    expect(error.message).toBe("Invalid OTP");
  });

  test("a verification code cannot reset a password, nor the reverse", async () => {
    await createAccount({ isActive: false });
    await resendAccountVerification({ mobile: "0771234567" });
    await flush();
    const verifyCode = lastSmsCode();
    const error = await rejection(
      resetPassword({
        mobile: "0771234567",
        otp: verifyCode,
        password: NEW_PASSWORD,
      }),
    );
    expect(error.message).toBe("Invalid OTP");

    const resetCode = await requestResetCode();
    const wrongWay = await rejection(
      accountVerification({ mobile: "0771234567", otp: resetCode }),
    );
    expect(wrongWay.message).toBe("Invalid OTP");
  });

  test("locks a code after 5 wrong guesses, even if the next guess is right", async () => {
    await createAccount();
    const otp = await requestResetCode();
    const wrong = otp === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) {
      const error = await rejection(
        resetPassword({
          mobile: "0771234567",
          otp: wrong,
          password: NEW_PASSWORD,
        }),
      );
      expect(error.message).toBe("Invalid OTP");
    }
    const error = await rejection(
      resetPassword({ mobile: "0771234567", otp, password: NEW_PASSWORD }),
    );
    expect(error.message).toBe("Invalid OTP");
  });

  test("a new code replaces the old one and resets the attempt count", async () => {
    await createAccount();
    const first = await requestResetCode();
    await rejection(
      resetPassword({
        mobile: "0771234567",
        otp: first === "000000" ? "111111" : "000000",
        password: NEW_PASSWORD,
      }),
    );
    const second = await requestResetCode();
    const auth = await Auth.findOne().lean();
    expect(auth.otpAttempts).toBe(0);
    if (second !== first) {
      const stale = await rejection(
        resetPassword({ mobile: "0771234567", otp: first, password: NEW_PASSWORD }),
      );
      expect(stale.message).toBe("Invalid OTP");
    }
  });

  test("stores only a hash of the code", async () => {
    await createAccount();
    const otp = await requestResetCode();
    const auth = await Auth.findOne().lean();
    expect(JSON.stringify(auth)).not.toContain(`"${otp}"`);
    expect(auth.otpHash).toMatch(/^[0-9a-f]{64}$/);
  });

  test("a reset clears a login lockout and reactivates the account", async () => {
    await createAccount({ isActive: false });
    // Locked out
    for (let i = 0; i < 6; i++) {
      await rejection(login({ identifier: "alice", password: "Wrong@1234" }));
    }
    const otp = await requestResetCode();
    await resetPassword({ mobile: "0771234567", otp, password: NEW_PASSWORD });
    expect((await User.findOne()).isActive).toBe(true);
    expect(
      (await login({ identifier: "alice", password: NEW_PASSWORD })).accessToken,
    ).toBeDefined();
  });

  test("requesting a reset does not deactivate the account", async () => {
    const { user } = await createAccount();
    await requestResetCode();
    expect((await User.findById(user._id)).isActive).toBe(true);
    // ...so the owner can keep logging in while someone else spams their number
    expect(
      (await login({ identifier: "alice", password: PASSWORD })).accessToken,
    ).toBeDefined();
  });

  describe("requests do not reveal which numbers are registered", () => {
    test("forgot password answers the same and sends nothing for unknown, deleted or unverified lookups", async () => {
      await createAccount();
      await createAccount({
        userName: "gone",
        mobile: "0772222222",
        isDeleted: true,
        isActive: false,
      });

      const known = await forgotPassword({ mobile: "0771234567" });
      const unknown = await forgotPassword({ mobile: "0713333333" });
      const deleted = await forgotPassword({ mobile: "0772222222" });
      await flush();

      expect(unknown).toBe(known);
      expect(deleted).toBe(known);
      expect(sendSms).toHaveBeenCalledTimes(1);
      expect(sendSms.mock.calls[0][0]).toBe("0771234567");
    });

    test("resend answers the same for verified, unverified and unknown numbers", async () => {
      await createAccount({ mobile: "0771234567" });
      await createAccount({
        userName: "pending",
        mobile: "0772222222",
        isActive: false,
      });
      const verified = await resendAccountVerification({ mobile: "0771234567" });
      const pending = await resendAccountVerification({ mobile: "0772222222" });
      const unknown = await resendAccountVerification({ mobile: "0713333333" });
      await flush();
      expect(pending).toBe(verified);
      expect(unknown).toBe(verified);
      expect(sendSms).toHaveBeenCalledTimes(1);
      expect(sendSms.mock.calls[0][0]).toBe("0772222222");
    });

    test("an SMS failure does not change the response", async () => {
      await createAccount();
      sendSms.mockRejectedValue(new Error("gateway down"));
      const error = jest.spyOn(console, "error").mockImplementation(() => {});
      const result = await forgotPassword({ mobile: "0771234567" });
      await flush();
      expect(result).toMatch(/If this mobile number is registered/);
      error.mockRestore();
    });
  });

  test("allows 3 code requests per number per window, whether or not it is registered", async () => {
    await createAccount();
    for (const mobile of ["0771234567", "0713333333"]) {
      for (let i = 0; i < 3; i++) await forgotPassword({ mobile });
      const error = await rejection(forgotPassword({ mobile }));
      expect(error.statusCode).toBe(429);
    }
    // The number is counted in every format
    const other = await rejection(forgotPassword({ mobile: "+94771234567" }));
    expect(other.statusCode).toBe(429);
    const resend = await rejection(
      resendAccountVerification({ mobile: "771234567" }),
    );
    expect(resend.statusCode).toBe(429);
  });

  test("does not touch deleted accounts", async () => {
    await createAccount({ isDeleted: true, isActive: false });
    await forgotPassword({ mobile: "0771234567" });
    await flush();
    expect(sendSms).not.toHaveBeenCalled();
  });

  test("requires the mobile number to verify or reset", async () => {
    expect(
      (await rejection(accountVerification({ otp: "123456" }))).message,
    ).toBe("Mobile number is required");
    expect(
      (
        await rejection(
          resetPassword({ otp: "123456", password: NEW_PASSWORD }),
        )
      ).message,
    ).toBe("Mobile number is required");
  });
});

describe("refresh tokens", () => {
  const sign = (payload, secret, options = {}) =>
    jwt.sign(payload, secret, { algorithm: "HS512", expiresIn: "30d", ...options });

  test("a token from login is exchanged for an access token", async () => {
    await createAccount();
    const { refreshToken: token } = await login({
      identifier: "alice",
      password: PASSWORD,
    });
    const accessToken = await refreshToken(token);
    expect(jwt.verify(accessToken, process.env.JWT_SECRET).role).toBe(
      "CUSTOMER",
    );
  });

  test("a token signed with the wrong secret is rejected, with a 400", async () => {
    const { user } = await createAccount();
    const forged = sign({ id: user._id }, "not-the-secret");
    const error = await rejection(refreshToken(forged));
    expect(error.statusCode).toBe(400);
    expect(error.message).toBe("Invalid refresh token");
  });

  test("an unsigned token (alg none) is rejected", async () => {
    const { user } = await createAccount();
    const header = Buffer.from('{"alg":"none","typ":"JWT"}').toString("base64url");
    const body = Buffer.from(JSON.stringify({ id: String(user._id) })).toString(
      "base64url",
    );
    const error = await rejection(refreshToken(`${header}.${body}.`));
    expect(error.statusCode).toBe(400);
  });

  test("a token signed with another algorithm is rejected", async () => {
    const { user } = await createAccount();
    const token = jwt.sign({ id: user._id }, process.env.REFRESH_TOKEN_SECRET, {
      algorithm: "HS256",
    });
    expect((await rejection(refreshToken(token))).statusCode).toBe(400);
  });

  test("garbage and missing tokens are rejected, not crashed on", async () => {
    expect((await rejection(refreshToken("abc"))).statusCode).toBe(400);
    expect((await rejection(refreshToken(undefined))).statusCode).toBe(400);
    expect((await rejection(refreshToken({ a: 1 }))).statusCode).toBe(400);
  });

  test("a token for a deleted or inactive user is rejected", async () => {
    const { user } = await createAccount();
    const { refreshToken: token } = await login({
      identifier: "alice",
      password: PASSWORD,
    });
    await User.updateOne({ _id: user._id }, { isDeleted: true });
    expect((await rejection(refreshToken(token))).statusCode).toBe(400);
    await User.updateOne({ _id: user._id }, { isDeleted: false, isActive: false });
    expect((await rejection(refreshToken(token))).statusCode).toBe(400);
  });

  test("tokens issued before a password reset stop working, new ones work", async () => {
    await createAccount();
    const old = await login({ identifier: "alice", password: PASSWORD });
    await AuthThrottle.deleteMany({});

    // Make sure the reset lands in a later second than the old token
    await new Promise((resolve) => setTimeout(resolve, 1100));
    await forgotPassword({ mobile: "0771234567" });
    await flush();
    await resetPassword({
      mobile: "0771234567",
      otp: lastSmsCode(),
      password: NEW_PASSWORD,
    });

    expect((await rejection(refreshToken(old.refreshToken))).statusCode).toBe(400);

    const fresh = await login({ identifier: "alice", password: NEW_PASSWORD });
    expect(await refreshToken(fresh.refreshToken)).toBeDefined();
  });
});
