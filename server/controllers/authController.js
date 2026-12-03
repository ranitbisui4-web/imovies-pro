const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { OAuth2Client } = require("google-auth-library");
const Theatre = require("../models/Theatre");
const User = require("../models/User");
const Notification = require("../models/Notification");

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const signToken = (user) =>
  jwt.sign(
    { id: user._id, role: user.role, isApproved: user.isApproved, email: user.email },
    process.env.JWT_SECRET || "imovies_fallback_secret",
    { expiresIn: "7d" }
  );

const formatUser = (user) => ({
  id: user._id,
  username: user.username,
  email: user.email,
  emailVerified: Boolean(user.emailVerified),
  recoveryEmail: user.recoveryEmail || "",
  authProvider: user.authProvider || "local",
  hasPassword: Boolean(user.password && user.authProvider === "local"),
  phone: user.phone || "",
  photoUrl: user.photoUrl || "",
  govtId: user.govtId || "",
  role: user.role,
  isApproved: user.isApproved,
  theatreName: user.theatreName || user.theatreRequestName || "",
  theatreRequestName: user.theatreRequestName || "",
  assignedTheatres: Array.isArray(user.assignedTheatres)
    ? user.assignedTheatres.map((t) => (t?._id ? String(t._id) : String(t)))
    : [],
});

exports.signToken = signToken;
exports.formatUser = formatUser;

exports.register = async (req, res) => {
  try {
    const { username, email, password, phone } = req.body;
    if (!username || !email || !password) {
      return res.status(400).json({ message: "Username, email, and password are required" });
    }
    const existing = await User.findOne({ email: email.toLowerCase() });
    if (existing) {
      return res.status(400).json({ message: "Email is already registered" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = await User.create({
      username,
      email: email.toLowerCase(),
      password: hashedPassword,
      phone: phone || "",
      role: "user",
      isApproved: true,
    });

    const token = signToken(user);
    res.status(201).json({
      token,
      user: formatUser(user),
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email: (email || "").toLowerCase() });
    if (!user) {
      return res.status(400).json({ message: "Invalid email or password" });
    }
    const isMatch = await bcrypt.compare(password || "", user.password);
    if (!isMatch) {
      return res.status(400).json({ message: "Invalid email or password" });
    }
    const token = signToken(user);
    res.json({
      token,
      user: formatUser(user),
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.googleLogin = async (req, res) => {
  try {
    const { credential } = req.body;
    if (!credential) {
      return res.status(400).json({ message: "Google credential token is required" });
    }

    const audience = process.env.GOOGLE_CLIENT_ID;
    if (!audience) {
      return res.status(503).json({ message: "Google Sign-In is not configured on the server." });
    }
    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience,
    });
    const payload = ticket.getPayload();

    if (!payload?.email || payload.email_verified === false) {
      return res.status(401).json({ message: "Google email is not verified" });
    }

    const cleanEmail = String(payload.email).trim().toLowerCase();
    const googleId = String(payload.sub || "");
    const displayName = String(payload.name || cleanEmail.split("@")[0] || "Cinema User").trim();

    let user = await User.findOne({ $or: [{ googleId }, { email: cleanEmail }] });

    if (!user) {
      const randomHash = await bcrypt.hash(crypto.randomBytes(24).toString("hex"), 10);

      user = await User.create({
        username: displayName,
        email: cleanEmail,
        password: randomHash,
        googleId,
        authProvider: "google",
        emailVerified: true,
        photoUrl: payload.picture || "",
        phone: "",
        role: "user",
        isApproved: true,
      });
    } else {
      let updated = false;
      if (!user.emailVerified) {
        user.emailVerified = true;
        updated = true;
      }
      if (!user.googleId) {
        user.googleId = googleId;
        user.authProvider = "google";
        updated = true;
      }
      if (!user.photoUrl && payload.picture) {
        user.photoUrl = payload.picture;
        updated = true;
      }
      if (user.username === cleanEmail.split("@")[0] && displayName) {
        user.username = displayName;
        updated = true;
      }
      if (updated) await user.save();
    }

    const token = signToken(user);
    res.json({
      token,
      user: formatUser(user),
    });
  } catch (err) {
    res.status(401).json({ message: err.message || "Google sign-in failed" });
  }
};

exports.assignRoleByEmail = async (req, res) => {
  try {
    const {
      email,
      role,
      username = "",
      phone = "",
      photoUrl = "",
      govtId = "",
      theatreName = "",
      assignedTheatres = [],
    } = req.body;

    const cleanEmail = String(email || "").trim().toLowerCase();
    const validRoles = ["user", "admin", "canteen_admin", "manager"];

    if (!cleanEmail || !cleanEmail.includes("@")) {
      return res.status(400).json({ message: "Please enter a valid Gmail / email address." });
    }
    if (!validRoles.includes(role)) {
      return res.status(400).json({ message: "Role must be user, admin, canteen_admin, or manager." });
    }
    if (req.user.email === cleanEmail && role !== "manager") {
      return res.status(400).json({ message: "You cannot remove your own Head Manager role." });
    }

    const cleanName = String(username || "").trim();
    const cleanPhone = String(phone || "").trim();
    const cleanPhoto = String(photoUrl || "").trim();
    const cleanGovtId = String(govtId || "").trim();
    const theatreIds = Array.isArray(assignedTheatres)
      ? assignedTheatres.map((id) => String(id).trim()).filter(Boolean)
      : [];

    let cleanTheatre = String(theatreName || "").trim();
    if (!cleanTheatre && theatreIds.length > 0) {
      const matchedTheatres = await Theatre.find({ _id: { $in: theatreIds } })
        .select("theatreName")
        .lean();
      if (matchedTheatres.length > 0) {
        cleanTheatre = matchedTheatres.map((t) => t.theatreName).join(", ");
      }
    }

    const isTheatreScopedRole = role === "admin" || role === "canteen_admin";
    let user = await User.findOne({ email: cleanEmail });

    if (user) {
      user.role = role;
      user.isApproved = true;
      if (cleanName) user.username = cleanName;
      if (cleanPhone) user.phone = cleanPhone;
      if (cleanPhoto) user.photoUrl = cleanPhoto;
      if (cleanGovtId) user.govtId = cleanGovtId;

      if (isTheatreScopedRole) {
        user.assignedTheatres = theatreIds;
        user.theatreName = cleanTheatre || user.theatreName || "Partner Cinema";
        user.theatreRequestName = user.theatreName;
      } else {
        user.assignedTheatres = [];
        user.theatreName = "";
        user.theatreRequestName = "";
      }
      await user.save();
    } else {
      const randomHash = await bcrypt.hash(crypto.randomBytes(24).toString("hex"), 10);
      user = await User.create({
        username: cleanName || cleanEmail.split("@")[0],
        email: cleanEmail,
        password: randomHash,
        authProvider: "google",
        phone: cleanPhone,
        photoUrl: cleanPhoto,
        govtId: cleanGovtId,
        role,
        isApproved: true,
        assignedTheatres: isTheatreScopedRole ? theatreIds : [],
        theatreName: isTheatreScopedRole ? cleanTheatre || "Partner Cinema" : "",
        theatreRequestName: isTheatreScopedRole ? cleanTheatre || "Partner Cinema" : "",
      });
    }

    if (isTheatreScopedRole || role === "manager") {
      const roleTitle =
        role === "manager"
          ? "Head Manager"
          : role === "canteen_admin"
          ? "Canteen Admin"
          : "Theatre Admin";
      await Notification.create({
        recipientRole: role,
        recipientUser: user._id,
        type: "admin_approved",
        title: `Assigned as ${roleTitle}`,
        message: `You have been granted ${roleTitle} access${
          user.theatreName ? ` for ${user.theatreName}` : ""
        }.`,
      });
    }

    res.json({
      message: `${user.username} (${cleanEmail}) is now ${role.replace("_", " ").toUpperCase()}.`,
      user: formatUser(user),
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.getProfile = async (req, res) => {
  res.json({ user: formatUser(req.user) });
};

exports.updateProfile = async (req, res) => {
  try {
    const { username, phone, photoUrl, govtId, recoveryEmail } = req.body;
    const user = await User.findByIdAndUpdate(
      req.user._id,
      {
        ...(username && { username }),
        ...(phone !== undefined && { phone }),
        ...(photoUrl !== undefined && { photoUrl }),
        ...(govtId !== undefined && { govtId }),
        ...(recoveryEmail !== undefined && {
          recoveryEmail: String(recoveryEmail || "").trim().toLowerCase(),
        }),
      },
      { new: true }
    ).select("-password");
    res.json({ user: formatUser(user) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.getAdminRequests = async (req, res) => {
  try {
    const pendingAdmins = await User.find({ role: "admin", isApproved: false })
      .select("-password")
      .sort({ createdAt: -1 });
    res.json(pendingAdmins);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.approveAdmin = async (req, res) => {
  try {
    const user = await User.findByIdAndUpdate(
      req.params.id,
      { role: "admin", isApproved: true },
      { new: true }
    ).select("-password");
    if (!user) return res.status(404).json({ message: "Admin applicant not found" });

    await Notification.create({
      recipientRole: "admin",
      recipientUser: user._id,
      type: "admin_approved",
      title: "Admin Request Approved",
      message: `Your Admin account${
        user.theatreRequestName ? ` for ${user.theatreRequestName}` : ""
      } has been approved by the Manager.`,
    });

    res.json({ message: `${user.username} approved and moved to Active Admins.`, user: formatUser(user) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.rejectAdmin = async (req, res) => {
  try {
    const user = await User.findByIdAndUpdate(
      req.params.id,
      { role: "user", isApproved: true, theatreRequestName: "" },
      { new: true }
    ).select("-password");
    if (!user) return res.status(404).json({ message: "User not found" });

    await Notification.create({
      recipientRole: "admin",
      recipientUser: user._id,
      type: "admin_removed",
      title: "Admin Request Declined",
      message: "Your Admin request was declined by the Manager.",
    });

    res.json({ message: `Request rejected and cleared.`, user: formatUser(user) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};