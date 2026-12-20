const bcrypt = require("bcryptjs");

module.exports.hashPassword = (password) => {
  const salt = bcrypt.genSaltSync(10);
  const hashPassword = bcrypt.hashSync(password, salt);

  return hashPassword;
};
// Non-blocking compare for request handlers. Always `await` it: the result is
// a Promise, which is truthy even when the password is wrong.
module.exports.comparePasswordAsync = (password, hashedPassword) =>
  bcrypt.compare(password, hashedPassword);

// Compared against when no account matched a login, so unknown accounts take
// about as long to reject as wrong passwords do.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);
module.exports.DUMMY_HASH = DUMMY_HASH;
