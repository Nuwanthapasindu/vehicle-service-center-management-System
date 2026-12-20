// Sri Lankan mobile numbers. Same pattern the validators already use.
const MOBILE_REGEX = /^(?:\+94|94|0)?7[0-8]\d{7}$/;

const isMobile = (value) =>
  typeof value === "string" && MOBILE_REGEX.test(value.trim());

// "0771234567" for any accepted input, or null if it is not a mobile number.
const toCanonicalMobile = (value) => {
  if (!isMobile(value)) return null;
  const digits = value.trim().replace(/^(?:\+94|94|0)/, "");
  return `0${digits}`;
};

// Every format a number may have been stored in (accounts are not rewritten).
const mobileVariants = (value) => {
  const canonical = toCanonicalMobile(value);
  if (!canonical) return [];
  const national = canonical.slice(1);
  return [canonical, `+94${national}`, `94${national}`, national];
};

module.exports = { MOBILE_REGEX, isMobile, toCanonicalMobile, mobileVariants };
