# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Vehicle service center management system (brand: Shine Depot / AutoMate). Three independent packages with no root `package.json` or workspace; run commands inside each one.

| Package | What it is | Who can log in |
|---|---|---|
| `server/` | Express 5 + Mongoose REST API (CommonJS), Socket.io, cron | all roles |
| `webapp/` | React 19 + Vite: public marketing site and customer portal | `CUSTOMER` only |
| `mobileApp/` | Expo 54 / Expo Router staff app | `ADMIN` and `MECHANIC` only |

The role split is enforced on the client, in each app's `store/slices/authSlice.js` (`fetchUser`). All admin features live in the mobile app, not the webapp. An API change usually affects both clients.

## Commands

```bash
# server/
npm run dev                                          # nodemon, port 4000 by default
npm run test:all                                     # unit + integration
npm run test:unit
npm run test:integration
npx jest tests/unit/category.test.js                 # one file
npx jest tests/unit/category.test.js -t "create"     # tests matching a name
node db/seed.js                                      # seed admin user + timeslots (needs ADMIN_PASSWORD)
docker-compose up --build                            # API + MongoDB (this is the only compose file)

# webapp/
npm run dev
npm run build
npm run lint

# mobileApp/
npm start                                            # also: npm run android | ios | web
npx expo-doctor
eas build --platform android --profile preview       # internal APK
```

Only the server has automated tests. Known failures that predate your changes:
- **Server:** `getMyVehicles` in `tests/unit/vehicle.test.js` and `GET /vehicles/my-vehicles` in `tests/integration/vehicle.routes.test.js`, because their mocks don't match the current query chain.
- **Webapp lint:** `no-unused-vars` errors in `Dashboard.jsx`, `MyGarage.jsx` and `ServiceBooking.jsx`.

Env templates: `server/.env.copy`, `webapp/env.example` (`VITE_SERVER_URL`), `mobileApp/.env.example` (`EXPO_PUBLIC_API_URL`). Both client URLs include the `/api/v1` prefix. Lockfiles are not committed.

Swagger UI is at `/api/v1/docs`, outside production only (the README's `/api-docs` is out of date). It is generated from the `@swagger` comments in `server/routes/*.js`.

## Server architecture

Request flow: `routes/*.route.js` → `controller/*.controller.js` → `model/*.js`.

- **Controllers don't receive `req` or `res`.** They are async functions that take plain arguments, validate with Joi, return data or a message, and throw `AppError(message, statusCode)`. The route passes the result to `util/responseBuilder.js` and sends errors to `next`.
- **Every response is wrapped** as `{ status, payload }`, errors included, so clients read `response.data.payload` and `error.response.data.payload.message`.
- **Validation** lives in `validation/`. Some files export wrapped validators (`validatedX(payload)`, via `validation/core`), others export raw Joi schemas. Use the returned `value`, because Joi trims and applies defaults there.
- **Enums** belong in `util/constants.js`. Each client keeps its own copy (`webapp/src/constants/enum.js`, `mobileApp/constants/enums.js`). The webapp's inventory enums have already drifted from the server, so check all three when changing one.

**Auth:**
- `User` holds the profile, role and mobile number. `Auth` holds the username, password hash and OTP. `Employee` adds staff details. Creating staff writes all three.
- Protect routes with `authTokenMiddleware` then `accessControl([USER_ROLES.X])`.
- **`req.user` has no `_id`**: the middleware strips it. Controllers look the user up again by `req.user.mobile` (or by `nic` for mechanics).
- Both clients try a token refresh on any 401, so `/auth/token-refresh` itself must not return 401 or it will loop.
- **Login takes a username or a mobile number** (`identifier`; `userName` is still accepted for old mobile builds). Older accounts store the number in whatever format was typed (`07…`, `+94…`, `94…`, `7…`), so never look up a user-supplied number with an exact match: use `mobileVariants()` from `util/mobile.js`, and save new numbers with `toCanonicalMobile()`.
- Failed logins are counted per account in `AuthThrottle` (`util/authThrottle.js`), and one-time codes are stored hashed with an expiry and an attempt limit (`Auth.otp*`). Auth responses are not written to the request log.

**Soft deletes:** most domain models (not `Auth`, `File`, `Gallery`, `InventoryLog`, `Notification` or `SmsCampaign`) use `isDeleted` and `deletedAt`. Filter with `isDeleted: false`, and set the flags instead of removing documents.

**Service workflow** (spans several controllers):
1. **Booking:** the customer books a timeslot between 1 and 30 days ahead, limited by the slot's `maxCapacity`. Dates are normalized to UTC midnight. Admins get a `Notification` document and a Socket.io event; the customer gets an SMS.
2. **Job card:** one per booking, created as `PENDING`. Assigning a team moves it to `START` and marks the team's employees unavailable. Nothing makes them available again automatically; an admin does that by hand.
3. **Invoice:** belongs to either a job card or a walk-in customer, never both. `completeInvoice` reduces stock, sets the job card to `FINISH` and locks the invoice, with manual rollback (there are no Mongo transactions).
4. **Reminder:** `cron/reminderCron.js` runs daily at 08:00 and texts customers whose `nextServiceDate` is 7 days away.

**Invoice total** is a virtual on `Invoice`. Items with type `OIL` are left out because the package price already covers them.

**Stock:** change quantities through `adjustStockInternal` in `inventory.controller.js` (exported as `adjustStockHelper`), which also writes the `InventoryLog` entry. Receiving a purchase order's stock is a separate inventory endpoint; `purchaseOrder.controller.js` does not change stock.

**SMS** goes through `util/smsSender.js`. For bookings, an SMS failure is logged and does not fail the request. Uploads and daily request logs are written to `server/storage/`, which is gitignored.

**Tests:** most mock the Mongoose models. Some controller tests use `mongodb-memory-server` instead. Integration tests usually mount a single router on a small Express app with the auth middleware mocked, rather than loading `app.js`.

## Client architecture

Both clients share one pattern: Formik + Yup forms, Redux Toolkit for auth state only, axios defaults and interceptors set in `services/axios.defaults.js`, and per-feature API modules in `services/`. Some webapp pages call axios directly.

- **Webapp:** routes are in `src/Router.jsx`, wrapped in `AuthGuard` or `PublicAuthGuard`. Styling is plain CSS next to each component. The refresh token is in `localStorage`, the access token in `sessionStorage`.
- **Mobile app:** file-based routes in `app/`, grouped into `(onboarding)`, `(auth)`, `(protected)/(admin)` and `(protected)/(mechanic)`. Tokens are in SecureStore. The Socket.io connection is admin only. PDFs are HTML templates in `templates/pdf/`. See `mobileApp/README.md` for screens and modules, and `mobileApp/AGENTS.md` for conventions.

## Conventions

- Commits use Conventional Commit prefixes with an optional scope, such as `fix(booking): handle deleted vehicles`. Branch from `dev`, which is merged into `main` by pull request.
- Implementation plans that have been agreed but not built are saved in `plans/`.
