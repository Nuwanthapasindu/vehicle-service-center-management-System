const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");

process.env.JWT_SECRET = "test-jwt-secret";

Object.keys(mongoose.models).forEach((key) => {
  delete mongoose.models[key];
});

const User = require("../../model/User");
const Auth = require("../../model/Auth");
const AuthThrottle = require("../../model/AuthThrottle");
const { hashPassword } = require("../../util/password");
const { updateProfile } = require("../../controller/user.controller");

const PASSWORD = "Password@123";
let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await Promise.all([User.init(), Auth.init(), AuthThrottle.init()]);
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
});

const createAccount = async (mobile = "0771234567", userName = "alice") => {
  const user = await User.create({
    name: "Test User",
    mobile,
    address: "1 Main St",
    isActive: true,
  });
  await Auth.create({
    user: user._id,
    userName,
    password: hashPassword(PASSWORD),
  });
  return user;
};

const payload = (overrides = {}) => ({
  fullName: "Test User",
  phoneNumber: "0771234567",
  address: "1 Main St",
  ...overrides,
});

const rejection = async (promise) => {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("expected the call to be rejected");
};

describe("updateProfile", () => {
  test("changing name and address needs no password", async () => {
    await createAccount();
    const saved = await updateProfile(
      payload({ fullName: "Renamed User", address: "2 Side St" }),
      "0771234567",
    );
    expect(saved.name).toBe("Renamed User");
    expect(saved.address).toBe("2 Side St");
  });

  test("sending the same number in another format is not a change", async () => {
    await createAccount("+94771234567");
    const saved = await updateProfile(
      payload({ phoneNumber: "0771234567" }),
      "+94771234567",
    );
    // The stored value is left as it was
    expect(saved.mobile).toBe("+94771234567");
  });

  test("changing the number without the current password is refused", async () => {
    await createAccount();
    const error = await rejection(
      updateProfile(payload({ phoneNumber: "0712345678" }), "0771234567"),
    );
    expect(error.statusCode).toBe(400);
    expect(error.message).toBe(
      "Current password is required to change mobile number",
    );
    expect((await User.findOne()).mobile).toBe("0771234567");
  });

  test("changing the number with a wrong password is refused", async () => {
    await createAccount();
    const error = await rejection(
      updateProfile(
        payload({ phoneNumber: "0712345678", currentPassword: "Wrong@1234" }),
        "0771234567",
      ),
    );
    expect(error.message).toBe("Incorrect current password");
    expect((await User.findOne()).mobile).toBe("0771234567");
  });

  test("changing the number with the right password stores the canonical format", async () => {
    await createAccount();
    const saved = await updateProfile(
      payload({ phoneNumber: "+94712345678", currentPassword: PASSWORD }),
      "0771234567",
    );
    expect(saved.mobile).toBe("0712345678");
  });

  test("a number already used, in any format, is refused", async () => {
    await createAccount();
    await createAccount("94712345678", "bob");
    const error = await rejection(
      updateProfile(
        payload({ phoneNumber: "0712345678", currentPassword: PASSWORD }),
        "0771234567",
      ),
    );
    expect(error.message).toBe("Mobile number already in use");
  });

  test("guessing the current password is limited like login", async () => {
    await createAccount();
    const wrong = payload({
      phoneNumber: "0712345678",
      currentPassword: "Wrong@1234",
    });
    for (let i = 0; i < 5; i++) {
      expect((await rejection(updateProfile(wrong, "0771234567"))).statusCode).toBe(
        400,
      );
    }
    const locked = await rejection(
      updateProfile(
        payload({ phoneNumber: "0712345678", currentPassword: PASSWORD }),
        "0771234567",
      ),
    );
    expect(locked.statusCode).toBe(429);
  });

  test("changing the password records when, so old refresh tokens stop working", async () => {
    await createAccount();
    await updateProfile(
      payload({ currentPassword: PASSWORD, newPassword: "NewPassword@456" }),
      "0771234567",
    );
    const auth = await Auth.findOne().lean();
    expect(auth.passwordChangedAt).toBeInstanceOf(Date);
  });

  test("changing the password still needs the current one", async () => {
    await createAccount();
    const error = await rejection(
      updateProfile(payload({ newPassword: "NewPassword@456" }), "0771234567"),
    );
    expect(error.message).toBe("Current password is required to change password");
  });
});
