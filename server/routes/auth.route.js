/**
 * @swagger
 * components:
 *   securitySchemes:
 *     bearerAuth:
 *       type: http
 *       scheme: bearer
 *       bearerFormat: JWT
 */
const router = require("express").Router();
const {
  register,
  login,
  accountVerification,
  authenticatedUser,
  refreshToken,
  resendAccountVerification,
  forgotPassword,
  resetPassword,
} = require("../controller/auth.controller");
const { authTokenMiddleware } = require("../middleware/auth");
const { authRateLimiter } = require("../middleware/rateLimit");
const responseBuild = require("../util/responseBuilder");

/**
 * @swagger
 * /api/v1/auth/register:
 *   post:
 *     summary: Register a new user
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - name
 *               - mobile
 *               - address
 *               - userName
 *               - password
 *             properties:
 *               name:
 *                 type: string
 *               mobile:
 *                 type: string
 *               address:
 *                 type: string
 *               userName:
 *                 type: string
 *               password:
 *                 type: string
 *                 format: password
 *     responses:
 *       201:
 *         description: User registration successful
 *       400:
 *         description: Bad request
 */
router.post("/register", authRateLimiter, (req, res, next) => {
  const responseBuilder = new responseBuild(res);
  const payload = req.body;

  register(payload)
    .then((message) => {
      responseBuilder.setStatus(201);
      responseBuilder.buildResponse({ message });
    })
    .catch((error) => next(error));
});

/**
 * @swagger
 * /api/v1/auth/login:
 *   post:
 *     summary: Log in a user
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - identifier
 *               - password
 *             properties:
 *               identifier:
 *                 type: string
 *                 description: Username or mobile number (userName is accepted as an alias)
 *               password:
 *                 type: string
 *                 format: password
 *     responses:
 *       200:
 *         description: Login successful
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 accessToken:
 *                   type: string
 *                 refreshToken:
 *                   type: string
 *       400:
 *         description: Invalid username/mobile number or password
 *       401:
 *         description: Account not verified
 *       429:
 *         description: Too many failed attempts for this account (see Retry-After)
 */
router.post("/login", authRateLimiter, (req, res, next) => {
  const responseBuilder = new responseBuild(res);
  const payload = req.body;

  login(payload)
    .then((tokens) => {
      responseBuilder.setStatus(200);
      responseBuilder.buildResponse(tokens);
    })
    .catch((error) => next(error));
});

/**
 * @swagger
 * /api/v1/auth/verification:
 *   post:
 *     summary: Verify user account
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - mobile
 *               - otp
 *             properties:
 *               mobile:
 *                 type: string
 *               otp:
 *                 type: string
 *     responses:
 *       200:
 *         description: Account verified
 *       400:
 *         description: Invalid OTP
 */
router.post("/verification", authRateLimiter, (req, res, next) => {
  const responseBuilder = new responseBuild(res);
  const payload = req.body;
  accountVerification(payload)
    .then((message) => {
      responseBuilder.setStatus(200);
      responseBuilder.buildResponse({ message });
    })
    .catch((error) => next(error));
});

/**
 * @swagger
 * /api/v1/auth/verification/resend:
 *   post:
 *     summary: Resend account verification OTP
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - mobile
 *             properties:
 *               mobile:
 *                 type: string
 *     responses:
 *       200:
 *         description: Same response whether or not the number is registered
 *       429:
 *         description: Too many code requests for this number
 */
router.post("/verification/resend", authRateLimiter, (req, res, next) => {
  const responseBuilder = new responseBuild(res);
  const payload = req.body;
  responseBuilder.setStatus(200);
  resendAccountVerification(payload)
    .then((message) => responseBuilder.buildResponse({ message }))
    .catch((e) => next(e));
});
/**
 * @swagger
 * /api/v1/auth/me:
 *   get:
 *     summary: Get authenticated user information
 *     tags: [Authentication]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Authenticated user information
 *       401:
 *         description: Unauthorized
 */
router.get("/me", authTokenMiddleware, (req, res, next) => {
  const responseBuilder = new responseBuild(res);
  const authUser = req?.user || null;
  authenticatedUser(authUser)
    .then((user) => {
      responseBuilder.setStatus(200);
      responseBuilder.buildResponse({ authenticatedUser: user });
    })
    .catch((e) => next(e));
});

/**
 * @swagger
 * /api/v1/auth/token-refresh:
 *   post:
 *     summary: Refresh access token
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - refreshToken
 *             properties:
 *               refreshToken:
 *                 type: string
 *     responses:
 *       200:
 *         description: New access token generated
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 accessToken:
 *                   type: string
 *       400:
 *         description: Invalid refresh token
 */
router.post("/token-refresh", authRateLimiter, (req, res, next) => {
  const responseBuilder = new responseBuild(res);
  const payload = req.body;
  const refreshTokenData = payload.refreshToken || null;
  responseBuilder.setStatus(200);
  refreshToken(refreshTokenData)
    .then((accessToken) => responseBuilder.buildResponse({ accessToken }))
    .catch((e) => next(e));
});

/**
 * @swagger
 * /api/v1/auth/forgotPassword:
 *   post:
 *     summary: Request password reset
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - mobile
 *             properties:
 *               mobile:
 *                 type: string
 *     responses:
 *       200:
 *         description: Same response whether or not the number is registered
 *       429:
 *         description: Too many code requests for this number
 */
router.post("/forgotPassword", authRateLimiter, (req, res, next) => {
  const responseBuilder = new responseBuild(res);
  const payload = req.body;
  responseBuilder.setStatus(200);
  forgotPassword(payload)
    .then((message) =>
      responseBuilder.buildResponse({
        message,
      }),
    )
    .catch((e) => next(e));
});

/**
 * @swagger
 * /api/v1/auth/reset-password:
 *   put:
 *     summary: Reset user password
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - mobile
 *               - otp
 *               - password
 *             properties:
 *               mobile:
 *                 type: string
 *               otp:
 *                 type: string
 *               password:
 *                 type: string
 *                 format: password
 *     responses:
 *       200:
 *         description: Password reset successfully
 *       400:
 *         description: Invalid, expired or already used OTP
 */
router.put("/reset-password", authRateLimiter, (req, res, next) => {
  const responseBuilder = new responseBuild(res);
  const payload = req.body;
  responseBuilder.setStatus(200);
  resetPassword(payload)
    .then((message) => responseBuilder.buildResponse({ message }))
    .catch((e) => next(e));
});

module.exports = router;
