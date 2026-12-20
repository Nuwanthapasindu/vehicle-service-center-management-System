const joi = require("joi");
const validator = require("./core");
const { MOBILE_REGEX } = require("../util/mobile");

const mobileField = joi
  .string()
  .required()
  .trim()
  .pattern(MOBILE_REGEX)
  .messages({
    "any.required": "Mobile number is required",
    "string.empty": "Mobile number cannot be empty",
    "string.pattern.base": "Please provide a valid mobile number",
  });

const otpField = joi
  .string()
  .required()
  .trim()
  .pattern(/^\d{6}$/)
  .messages({
    "any.required": "OTP is required",
    "string.empty": "OTP is required",
    "string.pattern.base": "OTP must be a 6 digit code",
  });

const passwordField = joi
  .string()
  .min(8)
  .max(30)
  .regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,30}$/)
  .trim()
  .required()
  .messages({
    "any.required": "Password is required",
    "string.empty": "Password is required",
    "string.min": "Password must be at least 8 characters",
    "string.max": "Password must be at most 30 characters",
    "string.pattern.base":
      "Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character",
    "string.trim": "Password must not contain leading or trailing spaces",
  });

// Usernames that look like a mobile number would collide with mobile login.
const registerValidationSchema = joi.object({
  name: joi.string().required().trim().messages({
    "any.required": "Name is required",
    "string.empty": "Name is required",
  }),
  mobile: mobileField,
  address: joi.string().required().trim().messages({
    "any.required": "Address is required",
    "string.empty": "Address is required",
  }),
  userName: joi
    .string()
    .required()
    .trim()
    .alphanum()
    .pattern(MOBILE_REGEX, { invert: true })
    .messages({
      "any.required": "Username is required",
      "string.empty": "Username is required",
      "string.alphanum": "Username must only contain letters and numbers",
      "string.pattern.invert.base":
        "Username must not look like a mobile number",
    }),
  password: passwordField,
});

// `identifier` is a username or a mobile number. `userName` is still accepted
// because mobile app builds already in use send it.
const loginValidationSchema = joi
  .object({
    identifier: joi.string().trim().max(64).messages({
      "string.empty": "Username or mobile number is required",
      "string.max": "Username or mobile number is too long",
    }),
    userName: joi.string().trim().max(64).messages({
      "string.empty": "Username or mobile number is required",
      "string.max": "Username or mobile number is too long",
    }),
    password: joi.string().required().max(128).messages({
      "any.required": "Password is required",
      "string.empty": "Password is required",
      "string.max": "Password is too long",
    }),
  })
  .or("identifier", "userName")
  .messages({
    "object.missing": "Username or mobile number is required",
  });

const accountVerificationValidationSchema = joi.object({
  mobile: mobileField,
  otp: otpField,
});

const resendAccountVerificationValidationSchema = joi.object({
  mobile: mobileField,
});

const resetPasswordValidationSchema = joi.object({
  mobile: mobileField,
  otp: otpField,
  password: passwordField,
});

module.exports.validatedAccountVerification = validator(
  accountVerificationValidationSchema,
);
module.exports.validatedRegister = validator(registerValidationSchema);
module.exports.validatedLogin = validator(loginValidationSchema);
module.exports.validatedResetPassword = validator(
  resetPasswordValidationSchema,
);
module.exports.validatedResendAccountVerification = validator(
  resendAccountVerificationValidationSchema,
);
