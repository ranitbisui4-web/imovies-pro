const express = require("express");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const router = express.Router();
const User = require("../models/User");
const City = require("../models/City");
const Theatre = require("../models/Theatre");
const Notification = require("../models/Notification");
const { protect, adminOnly, managerOnly } = require("../middlewares/authMiddleware");

const escapeRegex = (val) => String(val || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const getAllowedTheatreIdsForAdmin = async (user) => {
  const ids = new Set((user.assignedTheatres || []).map((id) => String(id)));
  if (user.theatreName && String(user.theatreName).trim()) {
    const names = String(user.theatreName)
      .split(",")
      .map((n) => n.trim())
      .filter(Boolean);
    if (names.length > 0) {
      const matched = await Theatre.find({
        $or: names.map((n) => ({
          theatreName: { $regex: `^${escapeRegex(n)}$`, $options: "i" },
        })),
      })
        .select("_id")
        .lean();
      matched.forEach((t) => ids.add(String(t._id)));
    }
  }
  const created = await Theatre.find({ createdBy: user._id }).select("_id").lean();
  created.forEach((t) => ids.add(String(t._id)));
  return Array.from(ids);
};
const normalizeTheatreIds = (val) => {
  if (!val) return [];
  if (Array.isArray(val)) return val.map((id) => String(id).trim()).filter(Boolean);
  if (typeof val === "string") {
    return val.split(",").map((id) => id.trim()).filter(Boolean);
  }
  return [];
};
const resolveTheatreName = async (theatreName, assignedTheatreIds) => {
  if (typeof theatreName === "string" && theatreName.trim()) {
    return theatreName.trim();
  }
  if (Array.isArray(assignedTheatreIds) && assignedTheatreIds.length > 0) {
    const theatres = await Theatre.find({ _id: { $in: assignedTheatreIds } })
      .select("theatreName")
      .lean();
    if (theatres.length > 0) {
      return theatres.map((t) => t.theatreName).join(", ");
    }
  }
  return "";
};
// Public or Admin: list official cities for dropdowns
router.get("/cities", async (req, res) => {
  try {
    const cities = await City.find().sort({ name: 1 });
    res.json(cities);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
// Manager-only: add a city
router.post("/cities", protect, managerOnly, async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    const state = String(req.body.state || "").trim();
    if (!name) return res.status(400).json({ message: "City name is required." });
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const exists = await City.findOne({ name: { $regex: `^${escaped}$`, $options: "i" } });
    if (exists) return res.status(400).json({ message: "City already exists." });
    const city = await City.create({ name, state });
    res.status(201).json(city);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
// Manager-only: delete a city
router.delete("/cities/:id", protect, managerOnly, async (req, res) => {
  try {
    await City.findByIdAndDelete(req.params.id);
    res.json({ message: "City deleted." });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
// Manager-only: list all users (Managers, Admins, and Customers)
router.get("/users", protect, managerOnly, async (req, res) => {
  try {
    const users = await User.find()
      .populate("assignedTheatres", "theatreName city location")
      .select("-password")
      .sort({ createdAt: -1 });
    res.json(users);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
// Manager-only: pending admin & canteen admin requests
router.get("/requests", protect, managerOnly, async (req, res) => {
  try {
    const pending = await User.find({
      role: { $in: ["admin", "canteen_admin"] },
      isApproved: false,
    })
      .populate("assignedTheatres", "theatreName city location")
      .select("-password")
      .sort({ createdAt: -1 });
    res.json(pending);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
// Manager-only: approve pending admin or canteen admin
router.patch("/requests/:id/approve", protect, managerOnly, async (req, res) => {
  try {
    const applicant = await User.findById(req.params.id);
    if (!applicant) return res.status(404).json({ message: "Applicant not found." });
    const targetRole = applicant.role === "canteen_admin" ? "canteen_admin" : "admin";
    const assignedTheatres =
      "assignedTheatres" in req.body
        ? normalizeTheatreIds(req.body.assignedTheatres)
        : normalizeTheatreIds(applicant.assignedTheatres);
    let theatreName = await resolveTheatreName(req.body.theatreName, assignedTheatres);
    if (!theatreName) {
      theatreName = String(applicant.theatreName || applicant.theatreRequestName || "").trim();
    }
    const user = await User.findByIdAndUpdate(
      req.params.id,
      {
        role: targetRole,
        isApproved: true,
        assignedTheatres,
        theatreName,
      },
      { new: true }
    )
      .populate("assignedTheatres", "theatreName city location")
      .select("-password");
    const roleLabel = targetRole === "canteen_admin" ? "Canteen Admin" : "Theatre Admin";
    await Notification.create({
      recipientRole: targetRole,
      recipientUser: user._id,
      type: "admin_approved",
      title: `${roleLabel} Request Approved`,
      message: theatreName
        ? `Your ${roleLabel} access for ${theatreName} has been approved by the Head Manager.`
        : `Your ${roleLabel} access has been approved by the Head Manager.`,
    });
    res.json({ message: `${user.username} approved as ${roleLabel}.`, user });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
// Manager-only: reject pending admin
router.patch("/requests/:id/reject", protect, managerOnly, async (req, res) => {
  try {
    const user = await User.findByIdAndUpdate(
      req.params.id,
      { role: "user", isApproved: true, theatreRequestName: "", assignedTheatres: [] },
      { new: true }
    ).select("-password");
    if (!user) return res.status(404).json({ message: "User not found." });
    res.json({ message: "Request declined.", user });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
// Manager-only: change or remove a Manager, Theatre Admin, or Canteen Admin role
router.patch("/users/:id/role", protect, managerOnly, async (req, res) => {
  try {
    const { role, theatreName } = req.body;
    if (!["user", "admin", "canteen_admin", "manager"].includes(role)) {
      return res.status(400).json({ message: "Invalid role." });
    }
    if (String(req.user._id) === String(req.params.id) && role !== "manager") {
      return res.status(400).json({ message: "You cannot remove your own Head Manager role." });
    }
    const assignedTheatres =
      "assignedTheatres" in req.body ? normalizeTheatreIds(req.body.assignedTheatres) : undefined;
    const update = {
      role,
      isApproved: true,
    };
    if (role === "user") {
      update.theatreName = "";
      update.theatreRequestName = "";
      update.assignedTheatres = [];
    } else if (role === "admin" || role === "canteen_admin") {
      if (assignedTheatres !== undefined) {
        update.assignedTheatres = assignedTheatres;
      }
      const resolvedName = await resolveTheatreName(theatreName, assignedTheatres);
      if (resolvedName) {
        update.theatreName = resolvedName;
      } else if (typeof theatreName === "string" && theatreName.trim()) {
        update.theatreName = theatreName.trim();
      }
    } else if (role === "manager") {
      update.assignedTheatres = [];
    }
    const updated = await User.findByIdAndUpdate(req.params.id, update, { new: true })
      .populate("assignedTheatres", "theatreName city location")
      .select("-password");
    if (!updated) return res.status(404).json({ message: "User not found." });
    res.json({
      message: `${updated.username}'s role is now ${role.replace("_", " ").toUpperCase()}.`,
      user: updated,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Approved Theatre Admin or Manager: list registered customers (with name, phone, email)
router.get("/customers", protect, adminOnly, async (req, res) => {
  try {
    const customers = await User.find({ role: "user" })
      .select("username email phone emailVerified authProvider createdAt")
      .sort({ createdAt: -1 })
      .lean();
    res.json(customers);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Approved Theatre Admin or Manager: list Canteen Admins (scoped for Theatre Admin)
router.get("/canteen-admins", protect, adminOnly, async (req, res) => {
  try {
    const filter = { role: "canteen_admin" };
    if (req.user.role === "admin") {
      const allowedIds = await getAllowedTheatreIdsForAdmin(req.user);
      if (allowedIds.length === 0) return res.json([]);
      filter.assignedTheatres = { $in: allowedIds };
    }
    const list = await User.find(filter)
      .populate("assignedTheatres", "theatreName city location")
      .select("-password")
      .sort({ createdAt: -1 })
      .lean();
    res.json(list);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Approved Theatre Admin (for their own theatre) or Manager: add a Canteen Admin
router.post("/canteen-admins", protect, adminOnly, async (req, res) => {
  try {
    const {
      email,
      username = "",
      phone = "",
      photoUrl = "",
      govtId = "",
      theatreId,
      assignedTheatres,
    } = req.body;

    const cleanEmail = String(email || "").trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      return res.status(400).json({ message: "Please enter a valid email address." });
    }

    let theatreIds = normalizeTheatreIds(assignedTheatres || (theatreId ? [theatreId] : []));
    if (req.user.role === "admin") {
      const allowedIds = await getAllowedTheatreIdsForAdmin(req.user);
      if (theatreIds.length === 0 && allowedIds.length > 0) {
        theatreIds = [allowedIds[0]];
      }
      if (theatreIds.length === 0 || theatreIds.some((id) => !allowedIds.includes(id))) {
        return res.status(403).json({
          message: "You can only add a Canteen Admin for your own assigned theatre(s).",
        });
      }
    }

    if (theatreIds.length === 0) {
      return res.status(400).json({ message: "Please select a theatre for this Canteen Admin." });
    }

    const matchedTheatres = await Theatre.find({ _id: { $in: theatreIds } })
      .select("_id theatreName")
      .lean();
    if (matchedTheatres.length === 0) {
      return res.status(404).json({ message: "Selected theatre not found." });
    }
    const resolvedName = matchedTheatres.map((t) => t.theatreName).join(", ");
    const resolvedIds = matchedTheatres.map((t) => t._id);

    let user = await User.findOne({ email: cleanEmail });
    if (user) {
      if (
        req.user.role === "admin" &&
        (user.role === "manager" || user.role === "admin") &&
        String(user._id) !== String(req.user._id)
      ) {
        return res.status(403).json({
          message: "Theatre Admins cannot reassign another Admin or Head Manager account.",
        });
      }
      user.role = "canteen_admin";
      user.isApproved = true;
      user.assignedTheatres = resolvedIds;
      user.theatreName = resolvedName;
      user.theatreRequestName = resolvedName;
      if (String(username).trim()) user.username = String(username).trim();
      if (String(phone).trim()) user.phone = String(phone).trim();
      if (String(photoUrl).trim()) user.photoUrl = String(photoUrl).trim();
      if (String(govtId).trim()) user.govtId = String(govtId).trim();
      await user.save();
    } else {
      const randomHash = await bcrypt.hash(crypto.randomBytes(24).toString("hex"), 10);
      user = await User.create({
        username: String(username).trim() || cleanEmail.split("@")[0],
        email: cleanEmail,
        password: randomHash,
        authProvider: "passkey",
        phone: String(phone).trim(),
        photoUrl: String(photoUrl).trim(),
        govtId: String(govtId).trim(),
        role: "canteen_admin",
        isApproved: true,
        assignedTheatres: resolvedIds,
        theatreName: resolvedName,
        theatreRequestName: resolvedName,
      });
    }

    await Notification.create({
      recipientRole: "canteen_admin",
      recipientUser: user._id,
      type: "admin_approved",
      title: "Assigned as Canteen Admin",
      message: `You have been added as Canteen Admin for ${resolvedName}.`,
    });

    const populated = await User.findById(user._id)
      .populate("assignedTheatres", "theatreName city location")
      .select("-password");

    res.status(201).json({
      message: `${populated.username} (${cleanEmail}) added as Canteen Admin for ${resolvedName}.`,
      user: populated,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Approved Theatre Admin (for their own theatre) or Manager: remove a Canteen Admin
router.delete("/canteen-admins/:id", protect, adminOnly, async (req, res) => {
  try {
    const target = await User.findById(req.params.id);
    if (!target || target.role !== "canteen_admin") {
      return res.status(404).json({ message: "Canteen Admin not found." });
    }
    if (req.user.role === "admin") {
      const allowedIds = await getAllowedTheatreIdsForAdmin(req.user);
      const targetIds = (target.assignedTheatres || []).map(String);
      const hasOverlap = targetIds.some((id) => allowedIds.includes(id));
      if (!hasOverlap) {
        return res.status(403).json({
          message: "You can only remove Canteen Admins from your own assigned theatre(s).",
        });
      }
    }

    target.role = "user";
    target.isApproved = true;
    target.assignedTheatres = [];
    target.theatreName = "";
    target.theatreRequestName = "";
    await target.save();

    res.json({ message: `${target.username} removed from Canteen Admin.` });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
