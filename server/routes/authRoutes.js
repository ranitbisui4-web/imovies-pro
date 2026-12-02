const express = require("express");
const bcrypt = require("bcryptjs");
const router = express.Router();
const User = require("../models/User");
const Favorite = require("../models/Favorite");
const Notification = require("../models/Notification");
const {
  register,
  login,
  googleLogin,
  assignRoleByEmail,
  getProfile,
  updateProfile,
  getAdminRequests,
  approveAdmin,
  rejectAdmin,
} = require("../controllers/authController");
const { protect, managerOnly } = require("../middlewares/authMiddleware");

router.post("/register", register);
router.post("/login", login);
router.post("/google", googleLogin);
router.get("/profile", protect, getProfile);
router.put("/profile", protect, updateProfile);

// Delete own customer account
router.delete("/profile", protect, async (req, res) => {
  try {
    if (req.user.role === "manager") {
      return res.status(400).json({
        message: "Head Manager accounts cannot be self-deleted.",
      });
    }
    await Promise.all([
      Favorite.deleteMany({ user: req.user._id }),
      Notification.deleteMany({ recipientUser: req.user._id }),
      User.findByIdAndDelete(req.user._id),
    ]);
    res.json({ message: "Account deleted successfully." });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Request Canteen Admin role for a specific theatre (requires Head Manager approval)
router.post("/request-canteen-admin", protect, async (req, res) => {
  try {
    if (req.user.role === "manager" || (req.user.role === "admin" && req.user.isApproved)) {
      return res.status(400).json({ message: "You already have elevated theatre management access." });
    }
    const { theatreId = "", theatreName = "" } = req.body;
    const Theatre = require("../models/Theatre");
    let resolvedTheatreId = null;
    let resolvedTheatreName = String(theatreName || "").trim();

    if (theatreId) {
      const theatreDoc = await Theatre.findById(theatreId).select("_id theatreName").lean();
      if (!theatreDoc) return res.status(404).json({ message: "Selected theatre not found." });
      resolvedTheatreId = theatreDoc._id;
      resolvedTheatreName = theatreDoc.theatreName;
    }
    if (!resolvedTheatreName) {
      return res.status(400).json({ message: "Please select the theatre you want to manage." });
    }

    const updated = await User.findByIdAndUpdate(
      req.user._id,
      {
        role: "canteen_admin",
        isApproved: false,
        theatreRequestName: resolvedTheatreName,
        theatreName: resolvedTheatreName,
        assignedTheatres: resolvedTheatreId ? [resolvedTheatreId] : [],
      },
      { new: true }
    ).select("-password");

    await Notification.create({
      recipientRole: "manager",
      recipientUser: null,
      type: "pending_admin",
      title: "New Canteen Admin Request",
      message: `${updated.username} (${updated.email}) requested Canteen Admin access for ${resolvedTheatreName}.`,
    });

    res.json({
      message: `Canteen Admin request submitted for ${resolvedTheatreName}. Awaiting Head Manager approval.`,
      user: {
        id: updated._id,
        username: updated.username,
        email: updated.email,
        phone: updated.phone || "",
        photoUrl: updated.photoUrl || "",
        govtId: updated.govtId || "",
        role: updated.role,
        isApproved: updated.isApproved,
        theatreName: updated.theatreName || "",
        theatreRequestName: updated.theatreRequestName || "",
        assignedTheatres: (updated.assignedTheatres || []).map(String),
      },
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Change password while logged in (User, Admin, or Manager)
router.put("/change-password", protect, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword || newPassword.length < 6) {
      return res.status(400).json({ message: "New password must be at least 6 characters." });
    }
    const user = await User.findById(req.user._id);
    const valid = await bcrypt.compare(currentPassword, user.password);
    if (!valid) {
      return res.status(400).json({ message: "Current password is incorrect." });
    }
    user.password = await bcrypt.hash(newPassword, 10);
    await user.save();
    res.json({ message: "Password updated successfully." });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Forgot Password (customer accounts: verify Email + Phone; privileged accounts must use Manager/logged-in change)
router.post("/forgot-password", async (req, res) => {
  try {
    const { email, verificationKey, newPassword } = req.body;
    if (!email || !verificationKey || !newPassword || newPassword.length < 6) {
      return res.status(400).json({
        message: "Provide your email, registered phone or username, and a 6+ char new password.",
      });
    }
    const user = await User.findOne({ email: String(email).trim().toLowerCase() });
    if (!user) {
      return res.status(404).json({ message: "No account found with that email." });
    }
    if (user.role === "admin" || user.role === "canteen_admin" || user.role === "manager") {
      return res.status(403).json({
        message: "Admin and Manager passwords cannot be reset here. Contact your Head Manager.",
      });
    }

    const key = String(verificationKey).trim().toLowerCase();
    const matchesPhone = Boolean(user.phone && String(user.phone).trim().toLowerCase() === key);
    const matchesUsername = Boolean(
      !user.phone && user.username && String(user.username).trim().toLowerCase() === key
    );

    if (!matchesPhone && !matchesUsername) {
      return res.status(400).json({
        message: user.phone
          ? "Verification failed. Enter the exact registered phone number on your account."
          : "Verification failed. Enter the exact username on your account.",
      });
    }

    user.password = await bcrypt.hash(newPassword, 10);
    await user.save();
    res.json({ message: "Password reset successful! You can now log in with your new password." });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Recover Forgotten Email ID using Phone or Username (customer accounts only)
router.post("/recover-email", async (req, res) => {
  try {
    const { query } = req.body;
    const val = String(query || "").trim();
    if (!val) {
      return res.status(400).json({ message: "Enter your registered phone number or username." });
    }
    const escaped = val.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const user = await User.findOne({
      role: "user",
      $or: [
        { phone: val },
        { username: { $regex: `^${escaped}$`, $options: "i" } },
      ],
    });
    if (!user) {
      return res.status(404).json({ message: "No matching account found." });
    }
    const [localPart = "", domainPart = ""] = String(user.email || "").split("@");
    const maskedLocal =
      localPart.length <= 2
        ? `${localPart[0] || "*"}***`
        : `${localPart.slice(0, 2)}***${localPart.slice(-1)}`;
    const maskedEmail = domainPart ? `${maskedLocal}@${domainPart}` : maskedLocal;
    res.json({
      email: maskedEmail,
      maskedEmail,
      username: user.username,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Super Manager routes
router.post("/assign-role", protect, managerOnly, assignRoleByEmail);
router.get("/admin-requests", protect, managerOnly, getAdminRequests);
router.patch("/admin-requests/:id/approve", protect, managerOnly, approveAdmin);
router.patch("/admin-requests/:id/reject", protect, managerOnly, rejectAdmin);

module.exports = router;