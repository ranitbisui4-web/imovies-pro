const express = require("express");
const rateLimit = require("express-rate-limit");
const router = express.Router();
const { protect } = require("../middlewares/authMiddleware");
const {
  signupPasskeyOptions,
  signupPasskeyVerify,
  registerPasskeyOptions,
  registerPasskeyVerify,
  loginPasskeyOptions,
  loginPasskeyVerify,
  listPasskeys,
  renamePasskey,
  deletePasskey,
  regenerateRecoveryCodes,
  recoverWithCode,
  initiateEmailRecovery,
  verifyEmailRecovery,
  initiateVerifyEmail,
  confirmVerifyEmail,
} = require("../controllers/passkeyController");

const challengeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many passkey challenge requests. Please wait a few minutes." },
});

const verifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many verification attempts. Please wait a few minutes." },
});

const recoveryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many recovery attempts. Please wait 15 minutes." },
});

// Passwordless Passkey Signup
router.post("/passkeys/signup/options", challengeLimiter, signupPasskeyOptions);
router.post("/passkeys/signup/verify", verifyLimiter, signupPasskeyVerify);

// Add Passkey to Existing Authenticated Account
router.post("/passkeys/register/options", protect, challengeLimiter, registerPasskeyOptions);
router.post("/passkeys/register/verify", protect, verifyLimiter, registerPasskeyVerify);

// Passkey Login (Conditional UI + Explicit Sign-In)
router.post("/passkeys/login/options", challengeLimiter, loginPasskeyOptions);
router.post("/passkeys/login/verify", verifyLimiter, loginPasskeyVerify);

// Passkey & Recovery Code Management
router.get("/passkeys", protect, listPasskeys);
router.patch("/passkeys/:id", protect, renamePasskey);
router.delete("/passkeys/:id", protect, deletePasskey);
router.post("/passkeys/recovery-codes/regenerate", protect, verifyLimiter, regenerateRecoveryCodes);

// Account Recovery (Tier 1: Recovery Code, Tier 2: 15-min Magic Link / OTP)
router.post("/recovery/code", recoveryLimiter, recoverWithCode);
router.post("/recovery/initiate", recoveryLimiter, initiateEmailRecovery);
router.post("/recovery/verify", verifyLimiter, verifyEmailRecovery);

// Email Verification for Recovery
router.post("/verify-email/initiate", protect, recoveryLimiter, initiateVerifyEmail);
router.post("/verify-email/confirm", protect, verifyLimiter, confirmVerifyEmail);

module.exports = router;
