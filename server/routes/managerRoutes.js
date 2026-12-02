const express = require("express");
const router = express.Router();
const User = require("../models/User");
const City = require("../models/City");
const Theatre = require("../models/Theatre");
const Notification = require("../models/Notification");
const { protect, managerOnly } = require("../middlewares/authMiddleware");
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
module.exports = router;
