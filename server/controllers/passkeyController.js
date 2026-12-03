const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} = require("@simplewebauthn/server");
const User = require("../models/User");
const Authenticator = require("../models/Authenticator");
const RecoveryCode = require("../models/RecoveryCode");
const RecoveryToken = require("../models/RecoveryToken");
const WebAuthnChallenge = require("../models/WebAuthnChallenge");
const { sendMail } = require("../utils/mailer");
const { signToken, formatUser } = require("./authController");

const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const RECOVERY_TTL_MS = 15 * 60 * 1000;
const CHALLENGE_COOKIE = "imovies_webauthn_cid";
const getSecret = () => process.env.JWT_SECRET || "imovies_fallback_secret";

const getRpConfig = (req) => {
  const rawOrigin = String(req.headers.origin || "").replace(/\/$/, "");
  const envOrigins = [process.env.WEBAUTHN_ORIGIN, process.env.CLIENT_URL, "http://localhost:5173"]
    .flatMap((val) => String(val || "").split(","))
    .map((s) => s.trim().replace(/\/$/, ""))
    .filter(Boolean);

  const expectedOrigin = Array.from(
    new Set([...(rawOrigin ? [rawOrigin] : []), ...envOrigins])
  );

  let rpID = String(process.env.WEBAUTHN_RP_ID || "").trim();
  if (!rpID) {
    try {
      const refUrl = rawOrigin || envOrigins[0] || "http://localhost:5173";
      rpID = new URL(refUrl).hostname;
    } catch {
      rpID = "localhost";
    }
  }

  return {
    rpName: process.env.WEBAUTHN_RP_NAME || "iMovies Pro",
    rpID,
    expectedOrigin,
    primaryOrigin: rawOrigin || envOrigins[0] || "http://localhost:5173",
  };
};

const hashValue = (val) =>
  crypto.createHmac("sha256", getSecret()).update(String(val || "")).digest("hex");

const normalizeRecoveryCode = (code) =>
  String(code || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");

const generateRecoveryCodesForUser = async (userId, count = 8) => {
  await RecoveryCode.deleteMany({ userId, usedAt: null });
  const plaintextCodes = [];
  const docs = [];

  for (let i = 0; i < count; i += 1) {
    const raw = crypto.randomBytes(4).toString("hex").toUpperCase();
    const formatted = `${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
    plaintextCodes.push(formatted);
    docs.push({
      userId,
      codeHash: hashValue(raw),
      usedAt: null,
    });
  }

  await RecoveryCode.insertMany(docs);
  return plaintextCodes;
};

const issueChallengeSession = async (res, payload) => {
  const challengeId = crypto.randomBytes(24).toString("hex");
  const expiresAt = new Date(Date.now() + CHALLENGE_TTL_MS);

  await WebAuthnChallenge.create({
    challengeId,
    challenge: payload.challenge,
    userId: payload.userId || null,
    purpose: payload.purpose,
    pendingUser: payload.pendingUser || {},
    expiresAt,
  });

  const isProd = process.env.NODE_ENV === "production";
  res.cookie(CHALLENGE_COOKIE, challengeId, {
    httpOnly: true,
    sameSite: isProd ? "none" : "lax",
    secure: isProd,
    maxAge: CHALLENGE_TTL_MS,
  });

  const challengeToken = jwt.sign({ cid: challengeId, purpose: payload.purpose }, getSecret(), {
    expiresIn: "5m",
  });
  return challengeToken;
};

const consumeChallengeSession = async (req, res, expectedPurpose) => {
  let cid = req.cookies?.[CHALLENGE_COOKIE] || "";
  if (!cid && req.body?.challengeToken) {
    try {
      const decoded = jwt.verify(String(req.body.challengeToken), getSecret());
      if (decoded?.purpose === expectedPurpose) {
        cid = String(decoded.cid || "");
      }
    } catch {
      cid = "";
    }
  }
  res.clearCookie(CHALLENGE_COOKIE);

  if (!cid) return null;
  const doc = await WebAuthnChallenge.findOneAndDelete({
    challengeId: cid,
    purpose: expectedPurpose,
    expiresAt: { $gt: new Date() },
  });
  return doc;
};

const checkHasFallbackMethod = async (user) => {
  const remainingCodes = await RecoveryCode.countDocuments({ userId: user._id, usedAt: null });
  const hasLocalPassword = Boolean(user.authProvider === "local" && user.password);
  const hasGoogle = Boolean(user.googleId || user.authProvider === "google");
  const hasVerifiedRecovery = Boolean(user.emailVerified && remainingCodes > 0);
  return {
    hasFallback: hasLocalPassword || hasGoogle || hasVerifiedRecovery,
    remainingRecoveryCodes: remainingCodes,
  };
};

// 1. Passwordless Signup with Passkey — Step 1: Options
exports.signupPasskeyOptions = async (req, res) => {
  try {
    const { username, email, phone = "" } = req.body;
    const cleanName = String(username || "").trim();
    const cleanEmail = String(email || "").trim().toLowerCase();

    if (!cleanName || !cleanEmail || !cleanEmail.includes("@")) {
      return res.status(400).json({ message: "Full name and a valid email address are required." });
    }

    const existing = await User.findOne({ email: cleanEmail }).select("_id").lean();
    if (existing) {
      return res.status(400).json({
        message: "An account with this email already exists. Sign in with your passkey instead.",
      });
    }

    const { rpName, rpID } = getRpConfig(req);
    const tempUserId = new Uint8Array(crypto.randomBytes(16));

    const options = await generateRegistrationOptions({
      rpName,
      rpID,
      userName: cleanEmail,
      userID: tempUserId,
      userDisplayName: cleanName,
      timeout: CHALLENGE_TTL_MS,
      attestationType: "none",
      authenticatorSelection: {
        residentKey: "preferred",
        userVerification: "preferred",
      },
    });

    const challengeToken = await issueChallengeSession(res, {
      challenge: options.challenge,
      purpose: "signup",
      pendingUser: {
        username: cleanName,
        email: cleanEmail,
        phone: String(phone || "").trim(),
      },
    });

    res.json({ options, challengeToken });
  } catch (err) {
    res.status(500).json({ message: err.message || "Failed to initiate passkey registration." });
  }
};

// 2. Passwordless Signup with Passkey — Step 2: Verify & Create User + Recovery Codes
exports.signupPasskeyVerify = async (req, res) => {
  try {
    const { credential, friendlyName = "Primary Passkey" } = req.body;
    if (!credential) {
      return res.status(400).json({ message: "WebAuthn credential response is required." });
    }

    const challengeDoc = await consumeChallengeSession(req, res, "signup");
    if (!challengeDoc) {
      return res.status(400).json({ message: "Passkey registration challenge expired. Please try again." });
    }

    const { rpID, expectedOrigin } = getRpConfig(req);
    const verification = await verifyRegistrationResponse({
      response: credential,
      expectedChallenge: challengeDoc.challenge,
      expectedOrigin,
      expectedRPID: rpID,
      requireUserVerification: false,
    });

    if (!verification.verified || !verification.registrationInfo) {
      return res.status(400).json({ message: "Passkey verification failed." });
    }

    const { email, username, phone } = challengeDoc.pendingUser || {};
    const existing = await User.findOne({ email });
    if (existing) {
      return res.status(400).json({ message: "Email is already registered." });
    }

    const user = await User.create({
      username,
      email,
      phone: phone || "",
      password: "",
      authProvider: "passkey",
      emailVerified: false,
      role: "user",
      isApproved: true,
    });

    const { credential: cred, credentialDeviceType, credentialBackedUp } =
      verification.registrationInfo;

    const authenticator = await Authenticator.create({
      userId: user._id,
      credentialID: cred.id,
      publicKey: Buffer.from(cred.publicKey).toString("base64url"),
      counter: cred.counter || 0,
      deviceType: credentialDeviceType || "singleDevice",
      backedUp: Boolean(credentialBackedUp),
      transports: Array.isArray(cred.transports) ? cred.transports : [],
      friendlyName: String(friendlyName || "Primary Passkey").trim() || "Primary Passkey",
      lastUsedAt: new Date(),
    });

    const recoveryCodes = await generateRecoveryCodesForUser(user._id, 8);
    const token = signToken(user);

    res.status(201).json({
      token,
      user: formatUser(user),
      authenticator: {
        _id: authenticator._id,
        friendlyName: authenticator.friendlyName,
        deviceType: authenticator.deviceType,
        backedUp: authenticator.backedUp,
        createdAt: authenticator.createdAt,
      },
      recoveryCodes,
    });
  } catch (err) {
    res.status(400).json({ message: err.message || "Passkey registration failed." });
  }
};

// 3. Add Passkey to Existing Authenticated Account — Options
exports.registerPasskeyOptions = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ message: "User not found." });

    const existingAuths = await Authenticator.find({ userId: user._id }).lean();
    const { rpName, rpID } = getRpConfig(req);

    const options = await generateRegistrationOptions({
      rpName,
      rpID,
      userName: user.email,
      userID: new Uint8Array(Buffer.from(String(user._id), "utf8")),
      userDisplayName: user.username,
      timeout: CHALLENGE_TTL_MS,
      attestationType: "none",
      excludeCredentials: existingAuths.map((a) => ({
        id: a.credentialID,
        transports: a.transports || [],
      })),
      authenticatorSelection: {
        residentKey: "preferred",
        userVerification: "preferred",
      },
    });

    const challengeToken = await issueChallengeSession(res, {
      challenge: options.challenge,
      userId: user._id,
      purpose: "register",
    });

    res.json({ options, challengeToken });
  } catch (err) {
    res.status(500).json({ message: err.message || "Could not create passkey registration options." });
  }
};

// 4. Add Passkey to Existing Authenticated Account — Verify
exports.registerPasskeyVerify = async (req, res) => {
  try {
    const { credential, friendlyName = "My Device Passkey" } = req.body;
    if (!credential) {
      return res.status(400).json({ message: "WebAuthn credential response is required." });
    }

    const challengeDoc = await consumeChallengeSession(req, res, "register");
    if (!challengeDoc || String(challengeDoc.userId) !== String(req.user._id)) {
      return res.status(400).json({ message: "Passkey registration challenge expired or invalid." });
    }

    const { rpID, expectedOrigin } = getRpConfig(req);
    const verification = await verifyRegistrationResponse({
      response: credential,
      expectedChallenge: challengeDoc.challenge,
      expectedOrigin,
      expectedRPID: rpID,
      requireUserVerification: false,
    });

    if (!verification.verified || !verification.registrationInfo) {
      return res.status(400).json({ message: "Passkey verification failed." });
    }

    const { credential: cred, credentialDeviceType, credentialBackedUp } =
      verification.registrationInfo;

    const duplicate = await Authenticator.findOne({ credentialID: cred.id }).lean();
    if (duplicate) {
      return res.status(409).json({ message: "This passkey is already registered." });
    }

    const authenticator = await Authenticator.create({
      userId: req.user._id,
      credentialID: cred.id,
      publicKey: Buffer.from(cred.publicKey).toString("base64url"),
      counter: cred.counter || 0,
      deviceType: credentialDeviceType || "singleDevice",
      backedUp: Boolean(credentialBackedUp),
      transports: Array.isArray(cred.transports) ? cred.transports : [],
      friendlyName: String(friendlyName || "My Device Passkey").trim() || "My Device Passkey",
      lastUsedAt: new Date(),
    });

    const existingUnused = await RecoveryCode.countDocuments({
      userId: req.user._id,
      usedAt: null,
    });
    const recoveryCodes =
      existingUnused === 0 ? await generateRecoveryCodesForUser(req.user._id, 8) : null;

    res.status(201).json({
      message: "Passkey added successfully.",
      authenticator: {
        _id: authenticator._id,
        friendlyName: authenticator.friendlyName,
        deviceType: authenticator.deviceType,
        backedUp: authenticator.backedUp,
        transports: authenticator.transports,
        createdAt: authenticator.createdAt,
        lastUsedAt: authenticator.lastUsedAt,
      },
      recoveryCodes,
    });
  } catch (err) {
    res.status(400).json({ message: err.message || "Failed to register passkey." });
  }
};

// 5. Passkey Authentication (Login) — Options (Supports Conditional UI + Explicit Button)
exports.loginPasskeyOptions = async (req, res) => {
  try {
    const cleanEmail = String(req.body?.email || "").trim().toLowerCase();
    const { rpID } = getRpConfig(req);

    let allowCredentials = [];
    let userId = null;

    if (cleanEmail) {
      const user = await User.findOne({ email: cleanEmail }).select("_id").lean();
      if (user) {
        userId = user._id;
        const auths = await Authenticator.find({ userId: user._id }).lean();
        allowCredentials = auths.map((a) => ({
          id: a.credentialID,
          transports: a.transports || [],
        }));
      }
    }

    const options = await generateAuthenticationOptions({
      rpID,
      ...(allowCredentials.length > 0 ? { allowCredentials } : {}),
      timeout: CHALLENGE_TTL_MS,
      userVerification: "preferred",
    });

    const challengeToken = await issueChallengeSession(res, {
      challenge: options.challenge,
      userId,
      purpose: "login",
    });

    res.json({ options, challengeToken });
  } catch (err) {
    res.status(500).json({ message: err.message || "Failed to generate passkey login options." });
  }
};

// 6. Passkey Authentication (Login) — Verify Signature & Increment Counter
exports.loginPasskeyVerify = async (req, res) => {
  try {
    const { credential } = req.body;
    if (!credential || !credential.id) {
      return res.status(400).json({ message: "Passkey assertion response is required." });
    }

    const challengeDoc = await consumeChallengeSession(req, res, "login");
    if (!challengeDoc) {
      return res.status(400).json({ message: "Passkey challenge expired. Please try again." });
    }

    const authRecord = await Authenticator.findOne({ credentialID: String(credential.id) });
    if (!authRecord) {
      return res.status(401).json({ message: "Passkey not recognized. Try another passkey or account recovery." });
    }

    if (challengeDoc.userId && String(challengeDoc.userId) !== String(authRecord.userId)) {
      return res.status(401).json({ message: "Passkey does not match the requested account." });
    }

    const user = await User.findById(authRecord.userId);
    if (!user) {
      return res.status(401).json({ message: "Account not found." });
    }

    const { rpID, expectedOrigin } = getRpConfig(req);
    const verification = await verifyAuthenticationResponse({
      response: credential,
      expectedChallenge: challengeDoc.challenge,
      expectedOrigin,
      expectedRPID: rpID,
      credential: {
        id: authRecord.credentialID,
        publicKey: new Uint8Array(Buffer.from(authRecord.publicKey, "base64url")),
        counter: authRecord.counter || 0,
        transports: authRecord.transports || [],
      },
      requireUserVerification: false,
    });

    if (!verification.verified || !verification.authenticationInfo) {
      return res.status(401).json({ message: "Passkey signature verification failed." });
    }

    authRecord.counter = verification.authenticationInfo.newCounter;
    authRecord.deviceType =
      verification.authenticationInfo.credentialDeviceType || authRecord.deviceType;
    authRecord.backedUp = Boolean(verification.authenticationInfo.credentialBackedUp);
    authRecord.lastUsedAt = new Date();
    await authRecord.save();

    const token = signToken(user);
    res.json({
      token,
      user: formatUser(user),
    });
  } catch (err) {
    res.status(401).json({ message: err.message || "Passkey authentication failed." });
  }
};

// 7. Passkey Management (List, Rename, Delete, Regenerate Recovery Codes)
exports.listPasskeys = async (req, res) => {
  try {
    const [passkeys, fallbackInfo] = await Promise.all([
      Authenticator.find({ userId: req.user._id })
        .select("friendlyName deviceType backedUp transports createdAt lastUsedAt")
        .sort({ createdAt: -1 })
        .lean(),
      checkHasFallbackMethod(req.user),
    ]);

    res.json({
      passkeys,
      remainingRecoveryCodes: fallbackInfo.remainingRecoveryCodes,
      hasFallbackMethod: fallbackInfo.hasFallback,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.renamePasskey = async (req, res) => {
  try {
    const cleanName = String(req.body?.friendlyName || "").trim();
    if (!cleanName) {
      return res.status(400).json({ message: "Passkey name cannot be empty." });
    }
    const updated = await Authenticator.findOneAndUpdate(
      { _id: req.params.id, userId: req.user._id },
      { $set: { friendlyName: cleanName.slice(0, 60) } },
      { new: true }
    ).select("friendlyName deviceType backedUp transports createdAt lastUsedAt");

    if (!updated) return res.status(404).json({ message: "Passkey not found." });
    res.json({ passkey: updated });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.deletePasskey = async (req, res) => {
  try {
    const target = await Authenticator.findOne({ _id: req.params.id, userId: req.user._id });
    if (!target) return res.status(404).json({ message: "Passkey not found." });

    const total = await Authenticator.countDocuments({ userId: req.user._id });
    if (total <= 1) {
      const user = await User.findById(req.user._id);
      const { hasFallback } = await checkHasFallbackMethod(user);
      if (!hasFallback) {
        return res.status(400).json({
          message:
            "Cannot remove your last passkey unless you have another verified sign-in/recovery method (password, Google login, or verified email with recovery codes).",
        });
      }
    }

    await Authenticator.deleteOne({ _id: target._id });
    res.json({ message: "Passkey removed." });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.regenerateRecoveryCodes = async (req, res) => {
  try {
    const recoveryCodes = await generateRecoveryCodesForUser(req.user._id, 8);
    res.json({
      message: "Generated 8 new single-use recovery codes. Previous unused codes are invalidated.",
      recoveryCodes,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// 8. Account Recovery — Tier 1: Single-Use Recovery Code
exports.recoverWithCode = async (req, res) => {
  try {
    const cleanEmail = String(req.body?.email || "").trim().toLowerCase();
    const normalizedCode = normalizeRecoveryCode(req.body?.recoveryCode);

    if (!cleanEmail || !normalizedCode) {
      return res.status(400).json({ message: "Email and recovery code are required." });
    }

    const user = await User.findOne({ email: cleanEmail });
    if (!user) {
      return res.status(401).json({ message: "Invalid email or recovery code." });
    }

    const codeHash = hashValue(normalizedCode);
    const consumed = await RecoveryCode.findOneAndUpdate(
      { userId: user._id, codeHash, usedAt: null },
      { $set: { usedAt: new Date() } },
      { new: true }
    );

    if (!consumed) {
      return res.status(401).json({ message: "Invalid or already used recovery code." });
    }

    const remainingCodes = await RecoveryCode.countDocuments({
      userId: user._id,
      usedAt: null,
    });

    const token = signToken(user);
    res.json({
      message: "Recovery code verified. Please register a new passkey for this device.",
      token,
      user: formatUser(user),
      needsPasskeySetup: true,
      remainingRecoveryCodes: remainingCodes,
    });
  } catch (err) {
    res.status(500).json({ message: err.message || "Recovery failed." });
  }
};

// 9. Account Recovery — Tier 2: Initiate 15-min Magic Link & OTP (Never leaks email existence)
exports.initiateEmailRecovery = async (req, res) => {
  const GENERIC_MSG =
    "If an account with a verified email exists, a recovery link and 6-digit verification code have been sent.";
  try {
    const cleanEmail = String(req.body?.email || "").trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      return res.json({ message: GENERIC_MSG });
    }

    const user = await User.findOne({
      $or: [{ email: cleanEmail }, { recoveryEmail: cleanEmail }],
    });

    if (!user || (!user.emailVerified && !user.recoveryEmail)) {
      return res.json({ message: GENERIC_MSG });
    }

    const destinationEmail = user.recoveryEmail || user.email;
    const rawToken = crypto.randomBytes(32).toString("hex");
    const otp = String(crypto.randomInt(100000, 999999));

    await RecoveryToken.deleteMany({ userId: user._id, purpose: "recovery", usedAt: null });
    await RecoveryToken.create({
      userId: user._id,
      tokenHash: hashValue(rawToken),
      otpHash: hashValue(otp),
      purpose: "recovery",
      expiresAt: new Date(Date.now() + RECOVERY_TTL_MS),
    });

    const { primaryOrigin } = getRpConfig(req);
    const magicLink = `${primaryOrigin}/login?recoveryToken=${encodeURIComponent(rawToken)}`;

    const mailRes = await sendMail({
      to: destinationEmail,
      subject: "iMovies Pro — Account & Passkey Recovery (Valid 15 Minutes)",
      text: `Use this 6-digit recovery code: ${otp}\nOr open this single-use link within 15 minutes:\n${magicLink}`,
      html: `
        <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #111827;">
          <h2>iMovies Pro Account Recovery</h2>
          <p>Use this 6-digit verification code (valid for <strong>15 minutes</strong>):</p>
          <p style="font-size: 24px; font-weight: bold; letter-spacing: 4px; color: #dc2626;">${otp}</p>
          <p>Or click the single-use recovery link below:</p>
          <p><a href="${magicLink}" style="display:inline-block;padding:10px 18px;background:#dc2626;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold;">Recover Account &amp; Register Passkey</a></p>
          <p style="font-size: 12px; color: #6b7280;">If you did not request this, you can safely ignore this email.</p>
        </div>
      `,
    }).catch((err) => {
      console.error("Recovery email send error:", err.message);
      return { skipped: true };
    });

    if (mailRes?.skipped) {
      console.warn(
        `[Recovery Email Skipped - SMTP not configured] User=${user.email} OTP=${otp}`
      );
    }

    return res.json({ message: GENERIC_MSG });
  } catch (err) {
    return res.json({ message: GENERIC_MSG });
  }
};

// 10. Account Recovery — Tier 2: Verify Magic Link Token OR 6-Digit OTP
exports.verifyEmailRecovery = async (req, res) => {
  try {
    const rawToken = String(req.body?.token || "").trim();
    const cleanEmail = String(req.body?.email || "").trim().toLowerCase();
    const cleanOtp = String(req.body?.otp || "").trim();

    let consumed = null;
    if (rawToken) {
      consumed = await RecoveryToken.findOneAndUpdate(
        {
          tokenHash: hashValue(rawToken),
          purpose: "recovery",
          usedAt: null,
          expiresAt: { $gt: new Date() },
        },
        { $set: { usedAt: new Date() } },
        { new: true }
      );
    } else if (cleanEmail && cleanOtp) {
      const user = await User.findOne({
        $or: [{ email: cleanEmail }, { recoveryEmail: cleanEmail }],
      });
      if (user) {
        consumed = await RecoveryToken.findOneAndUpdate(
          {
            userId: user._id,
            otpHash: hashValue(cleanOtp),
            purpose: "recovery",
            usedAt: null,
            expiresAt: { $gt: new Date() },
          },
          { $set: { usedAt: new Date() } },
          { new: true }
        );
      }
    } else {
      return res.status(400).json({ message: "Provide a recovery token or email with 6-digit OTP." });
    }

    if (!consumed) {
      return res.status(401).json({ message: "Invalid, expired, or already used recovery verification." });
    }

    const user = await User.findByIdAndUpdate(
      consumed.userId,
      { $set: { emailVerified: true } },
      { new: true }
    );
    if (!user) return res.status(404).json({ message: "Account not found." });

    const token = signToken(user);
    res.json({
      message: "Email verified! Register a new passkey for this device and revoke lost passkeys.",
      token,
      user: formatUser(user),
      needsPasskeySetup: true,
    });
  } catch (err) {
    res.status(500).json({ message: err.message || "Recovery verification failed." });
  }
};

// 11. Authenticated Email Verification (so passkey users can verify primary/recovery email)
exports.initiateVerifyEmail = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ message: "User not found." });

    const targetEmail = String(req.body?.recoveryEmail || user.recoveryEmail || user.email)
      .trim()
      .toLowerCase();
    if (!targetEmail || !targetEmail.includes("@")) {
      return res.status(400).json({ message: "Valid email address required." });
    }

    if (req.body?.recoveryEmail !== undefined) {
      user.recoveryEmail = targetEmail === user.email ? "" : targetEmail;
      await user.save();
    }

    const rawToken = crypto.randomBytes(32).toString("hex");
    const otp = String(crypto.randomInt(100000, 999999));

    await RecoveryToken.deleteMany({ userId: user._id, purpose: "verify_email", usedAt: null });
    await RecoveryToken.create({
      userId: user._id,
      tokenHash: hashValue(rawToken),
      otpHash: hashValue(otp),
      purpose: "verify_email",
      expiresAt: new Date(Date.now() + RECOVERY_TTL_MS),
    });

    const mailRes = await sendMail({
      to: targetEmail,
      subject: "iMovies Pro — Verify Your Recovery Email",
      text: `Your iMovies Pro email verification code is: ${otp} (valid for 15 minutes).`,
      html: `<p>Your iMovies Pro email verification code is:</p><h2 style="letter-spacing:4px;">${otp}</h2><p>Valid for 15 minutes.</p>`,
    }).catch(() => ({ skipped: true }));

    if (mailRes?.skipped) {
      return res.status(503).json({
        message: "SMTP email service is not configured on the server (set SMTP_HOST/SMTP_USER/SMTP_PASS).",
      });
    }

    res.json({ message: `Verification code sent to ${targetEmail}.` });
  } catch (err) {
    res.status(500).json({ message: err.message || "Failed to send verification code." });
  }
};

exports.confirmVerifyEmail = async (req, res) => {
  try {
    const otp = String(req.body?.otp || "").trim();
    if (!otp) return res.status(400).json({ message: "Enter the 6-digit verification code." });

    const consumed = await RecoveryToken.findOneAndUpdate(
      {
        userId: req.user._id,
        otpHash: hashValue(otp),
        purpose: "verify_email",
        usedAt: null,
        expiresAt: { $gt: new Date() },
      },
      { $set: { usedAt: new Date() } },
      { new: true }
    );

    if (!consumed) {
      return res.status(400).json({ message: "Invalid or expired verification code." });
    }

    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $set: { emailVerified: true } },
      { new: true }
    ).select("-password");

    res.json({ message: "Email verified for account recovery!", user: formatUser(user) });
  } catch (err) {
    res.status(500).json({ message: err.message || "Email verification failed." });
  }
};
