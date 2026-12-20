const {
  isMobile,
  toCanonicalMobile,
  mobileVariants,
} = require("../../util/mobile");
const { validatedRegister, validatedLogin } = require("../../validation/auth.validation");
const { validatedCreateEmployee } = require("../../validation/employee.validation");
const generateOtp = require("../../util/otp");

describe("mobile helpers", () => {
  test.each(["0771234567", "+94771234567", "94771234567", "771234567"])(
    "accepts %s and normalises it to 0771234567",
    (input) => {
      expect(isMobile(input)).toBe(true);
      expect(toCanonicalMobile(input)).toBe("0771234567");
    },
  );

  test("lists every stored format", () => {
    expect(mobileVariants("+94771234567").sort()).toEqual(
      ["0771234567", "+94771234567", "94771234567", "771234567"].sort(),
    );
  });

  test.each(["alice", "0661234567", "07712345", "", null, undefined, 771234567])(
    "rejects %p",
    (input) => {
      expect(isMobile(input)).toBe(false);
      expect(toCanonicalMobile(input)).toBeNull();
      expect(mobileVariants(input)).toEqual([]);
    },
  );
});

describe("usernames that look like a mobile number", () => {
  const registerBase = {
    name: "Test User",
    mobile: "0771234567",
    address: "1 Main St",
    password: "Password@123",
  };

  test.each(["0712345678", "94712345678", "712345678"])(
    "registration rejects %s",
    (userName) => {
      const { error } = validatedRegister({ ...registerBase, userName });
      expect(error.details[0].message).toBe(
        "Username must not look like a mobile number",
      );
    },
  );

  test("registration still allows ordinary usernames, including digits", () => {
    expect(
      validatedRegister({ ...registerBase, userName: "alice99" }).error,
    ).toBeUndefined();
    expect(
      validatedRegister({ ...registerBase, userName: "12345" }).error,
    ).toBeUndefined();
  });

  test("employee creation rejects them too", () => {
    const { error } = validatedCreateEmployee({
      name: "Some Mechanic",
      mobile: "0771234567",
      address: "1 Main Street",
      role: "MECHANIC",
      userName: "0712345678",
      password: "Password@123",
      dob: "1990-01-01",
      nic: "900001234V",
      skills: ["x"],
      gender: "MALE",
    });
    expect(error.details.map((d) => d.message)).toContain(
      "Username must not look like a mobile number",
    );
  });
});

describe("login validation", () => {
  test("accepts identifier, and userName as an alias", () => {
    expect(
      validatedLogin({ identifier: "0771234567", password: "x" }).error,
    ).toBeUndefined();
    expect(
      validatedLogin({ userName: "alice", password: "x" }).error,
    ).toBeUndefined();
  });

  test("requires an identifier and a password", () => {
    expect(validatedLogin({ password: "x" }).error.details[0].message).toBe(
      "Username or mobile number is required",
    );
    expect(validatedLogin({ identifier: "alice" }).error.details[0].message).toBe(
      "Password is required",
    );
  });

  test("rejects non-string values (query operator injection)", () => {
    expect(
      validatedLogin({ identifier: { $ne: "" }, password: "x" }).error,
    ).toBeDefined();
    expect(
      validatedLogin({ identifier: "alice", password: { $ne: "" } }).error,
    ).toBeDefined();
  });
});

describe("OTP generator", () => {
  test("always returns six digits and can reach 999999", () => {
    const crypto = require("crypto");
    const spy = jest.spyOn(crypto, "randomInt").mockReturnValue(999999);
    expect(generateOtp()).toBe("999999");
    spy.mockReturnValue(7);
    expect(generateOtp()).toBe("000007");
    expect(spy).toHaveBeenLastCalledWith(0, 1000000);
    spy.mockRestore();
    expect(generateOtp()).toMatch(/^\d{6}$/);
  });
});
