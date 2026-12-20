// Sri Lankan mobile numbers. Mirrors server/util/mobile.js.
export const MOBILE_REGEX = /^(?:\+94|94|0)?7[0-8]\d{7}$/;

export const isMobile = (value) =>
  typeof value === "string" && MOBILE_REGEX.test(value.trim());

// "0771234567" for any accepted format, or null if it is not a mobile number.
export const toCanonicalMobile = (value) =>
  isMobile(value) ? `0${value.trim().replace(/^(?:\+94|94|0)/, "")}` : null;
