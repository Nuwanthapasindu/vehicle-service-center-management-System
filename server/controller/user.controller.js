const User = require("../model/User");
const Auth = require("../model/Auth");
const AppError = require("../error/AppError");
const { hashPassword, comparePasswordAsync } = require("../util/password");
const { toCanonicalMobile, mobileVariants } = require("../util/mobile");
const authThrottle = require("../util/authThrottle");
const { validatedUpdateProfile } = require("../validation/user.validation");
const { USER_ROLES } = require("../util/constants");
const Vehicle = require("../model/Vehicle");
const Booking = require("../model/Booking");
const JobCard = require("../model/JobCard");
const Invoice = require("../model/Invoice");

module.exports.updateProfile = async (payload, mobile) => {
  const { error } = validatedUpdateProfile(payload);
  if (error) throw new AppError(error.details[0].message, 400);

  const user = await User.findOne({ mobile });
  if (!user) throw new AppError("User not found", 404);

  // A different number counts as a change even if only the format differs from
  // what is stored; the same number in another format does not.
  const newMobile = toCanonicalMobile(payload.phoneNumber);
  const mobileChanged =
    newMobile !== (toCanonicalMobile(user.mobile) ?? user.mobile);

  if (mobileChanged) {
    const mobileExists = await User.findOne({
      mobile: { $in: mobileVariants(newMobile) },
      _id: { $ne: user._id },
    });
    if (mobileExists) throw new AppError("Mobile number already in use", 400);
  }

  // The mobile number is a login ID, so changing it needs the same proof as
  // changing the password.
  let auth = null;
  if (payload.newPassword || mobileChanged) {
    auth = await Auth.findOne({ user: user._id });
    if (!auth) throw new AppError("Auth credentials not found", 404);

    if (!payload.currentPassword) {
      throw new AppError(
        payload.newPassword
          ? "Current password is required to change password"
          : "Current password is required to change mobile number",
        400,
      );
    }

    // Guesses here count against the same limit as login attempts.
    const subject = `account:${user._id}`;
    const throttle = await authThrottle.hit(
      "login",
      subject,
      authThrottle.LOGIN_LIMIT,
    );
    if (throttle.blocked) {
      const tooMany = new AppError(
        "Too many failed attempts. Please try again later.",
        429,
      );
      tooMany.retryAfterSeconds = throttle.retryAfterSeconds;
      throw tooMany;
    }

    const isMatch = await comparePasswordAsync(
      payload.currentPassword,
      auth.password,
    );
    if (!isMatch) throw new AppError("Incorrect current password", 400);
    await authThrottle.reset("login", subject);

    if (payload.newPassword) {
      auth.password = hashPassword(payload.newPassword);
      auth.passwordChangedAt = new Date();
      await auth.save();
    }
  }

  user.name = payload.fullName;
  if (mobileChanged) user.mobile = newMobile;
  user.address = payload.address;
  const savedUser = await user.save();

  const { isDeleted, deletedAt, __v, ...safeUser } = savedUser.toObject();
  return safeUser;
};

module.exports.searchCustomersByMobile = async (mobile) => {
  if (!mobile) throw new AppError("Mobile number is required", 400);

  const customers = await User.find({
    mobile: { $regex: `^${mobile}`, $options: "i" },
    role: USER_ROLES.CUSTOMER,
    isDeleted: false,
  }).select("-__v -createdAt -updatedAt -isDeleted");

  return customers;
};

module.exports.getAllCustomers = async (searchQuery = "") => {
  const query = {
    role: USER_ROLES.CUSTOMER,
    isDeleted: false,
  };

  if (searchQuery) {
    query.$or = [
      { name: { $regex: searchQuery, $options: "i" } },
      { mobile: { $regex: searchQuery, $options: "i" } },
    ];
  }

  const customers = await User.find(query)
    .select("-__v -isDeleted")
    .sort({ createdAt: -1 });

  return customers;
};

module.exports.getCustomerDetails = async (customerId) => {
  const user = await User.findOne({ _id: customerId, role: USER_ROLES.CUSTOMER, isDeleted: false })
    .select("-__v -isDeleted");
  
  if (!user) throw new AppError("Customer not found", 404);

  const vehicles = await Vehicle.find({ ownerId: customerId, isDeleted: false })
    .populate("image")
    .select("-__v -isDeleted");

  const bookings = await Booking.find({ customer: customerId, isDeleted: false })
    .populate("vehicle")
    .populate("slot")
    .sort({ date: -1 })
    .select("-__v -isDeleted");

  const bookingIds = bookings.map(b => b._id);
  const jobCards = await JobCard.find({ booking: { $in: bookingIds }, isDeleted: false })
    .populate("team")
    .populate("selectedPackage")
    .select("-__v -isDeleted");

  const invoices = await Invoice.find({ customer: customerId, isDeleted: false })
    .populate({
      path: "jobCard",
      select: ["booking", "-_id"],
      populate: {
        path: "booking",
        select: ["vehicle", "-_id"],
        populate: {
          path: "vehicle",
          select: ["licensePlate", "-_id"],
        },
      },
    })
    .select("-__v -isDeleted -deletedAt")
    .sort({ createdAt: -1 });

  return {
    user,
    vehicles,
    bookings,
    jobCards,
    invoices,
  };
};
