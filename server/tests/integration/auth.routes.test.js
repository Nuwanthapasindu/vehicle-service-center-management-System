const request = require("supertest");
const express = require("express");
const fs = require("fs");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");

process.env.JWT_SECRET = "test-jwt-secret";
process.env.REFRESH_TOKEN_SECRET = "test-refresh-secret";

Object.keys(mongoose.models).forEach((key) => {
  delete mongoose.models[key];
});

jest.mock("../../util/smsSender", () => ({
  sendSms: jest.fn().mockResolvedValue({}),
}));

const User = require("../../model/User");
const Auth = require("../../model/Auth");
const AuthThrottle = require("../../model/AuthThrottle");
const { hashPassword } = require("../../util/password");
const authRoutes = require("../../routes/auth.route");
const errorHandling = require("../../middleware/errorHandling");
const log = require("../../middleware/log");

const PASSWORD = "Password@123";
let mongoServer;
let app;
// The log middleware appends to storage/logs; keep tests from writing real files.
let appendSpy;

beforeAll(async () => {
  appendSpy = jest.spyOn(fs, "appendFileSync").mockImplementation(() => {});
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await Promise.all([User.init(), Auth.init(), AuthThrottle.init()]);

  app = express();
  app.use(express.json());
  app.use(log);
  app.use("/api/v1/auth", authRoutes);
  app.use(errorHandling);
});

afterAll(async () => {
  appendSpy.mockRestore();
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  appendSpy.mockClear();
  await Promise.all([
    User.deleteMany({}),
    Auth.deleteMany({}),
    AuthThrottle.deleteMany({}),
  ]);
  const user = await User.create({
    name: "Test User",
    mobile: "0771234567",
    address: "1 Main St",
    isActive: true,
  });
  await Auth.create({
    user: user._id,
    userName: "alice",
    password: hashPassword(PASSWORD),
  });
});

describe("POST /api/v1/auth/login", () => {
  test("logs in with a mobile number", async () => {
    const res = await request(app)
      .post("/api/v1/auth/login")
      .send({ identifier: "+94771234567", password: PASSWORD });
    expect(res.statusCode).toBe(200);
    expect(res.body.payload.accessToken).toBeDefined();
    expect(res.body.payload.refreshToken).toBeDefined();
  });

  test("answers failures with one message and a 400", async () => {
    const wrongPassword = await request(app)
      .post("/api/v1/auth/login")
      .send({ identifier: "alice", password: "Wrong@1234" });
    const unknown = await request(app)
      .post("/api/v1/auth/login")
      .send({ identifier: "0713333333", password: PASSWORD });
    expect(wrongPassword.statusCode).toBe(400);
    expect(unknown.statusCode).toBe(400);
    expect(unknown.body.payload.message).toBe(wrongPassword.body.payload.message);
  });

  test("answers a locked account with 429 and Retry-After", async () => {
    for (let i = 0; i < 5; i++) {
      await request(app)
        .post("/api/v1/auth/login")
        .send({ identifier: "alice", password: "Wrong@1234" });
    }
    const res = await request(app)
      .post("/api/v1/auth/login")
      .send({ identifier: "alice", password: PASSWORD });
    expect(res.statusCode).toBe(429);
    expect(Number(res.headers["retry-after"])).toBeGreaterThan(0);
  });
});

describe("POST /api/v1/auth/forgotPassword", () => {
  test("answers 200 for a number nobody registered", async () => {
    const res = await request(app)
      .post("/api/v1/auth/forgotPassword")
      .send({ mobile: "0713333333" });
    expect(res.statusCode).toBe(200);
  });
});

describe("request log", () => {
  test("does not write tokens from auth responses, but still logs the request", async () => {
    const res = await request(app)
      .post("/api/v1/auth/login")
      .send({ identifier: "alice", password: PASSWORD });
    const { accessToken, refreshToken } = res.body.payload;

    const written = appendSpy.mock.calls.map((call) => call[1]).join("\n");

    expect(written).toContain("/login");
    expect(written).not.toContain(accessToken);
    expect(written).not.toContain(refreshToken);
  });

  test("still logs response bodies for other routes", async () => {
    const other = express();
    other.use(log);
    other.get("/api/v1/health", (req, res) => res.json({ ok: "visible" }));
    await request(other).get("/api/v1/health");
    const written = appendSpy.mock.calls.map((call) => call[1]).join("\n");
    expect(written).toContain("visible");
  });
});
