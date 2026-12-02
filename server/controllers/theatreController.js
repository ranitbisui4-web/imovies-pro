const Theatre = require("../models/Theatre");
const Show = require("../models/Show");

const escapeRegex = (val) => String(val || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const pickTheatreFields = (raw = {}) => {
  const allowed = [
    "theatreName",
    "city",
    "location",
    "screens",
    "balconySeatPrice",
    "middleSeatPrice",
    "lowerSeatPrice",
    "balconySeatCount",
    "middleSeatCount",
    "lowerSeatCount",
    "isActive",
  ];
  const out = {};
  for (const key of allowed) {
    if (key in raw) out[key] = raw[key];
  }
  return out;
};

const getAllowedTheatreIdsForAdmin = async (user) => {
  const ids = new Set((user.assignedTheatres || []).map((id) => String(id)));
  if (user.theatreName && String(user.theatreName).trim()) {
    const matched = await Theatre.find({
      theatreName: { $regex: `^${escapeRegex(String(user.theatreName).trim())}$`, $options: "i" },
    }).select("_id");
    matched.forEach((t) => ids.add(String(t._id)));
  }
  const created = await Theatre.find({ createdBy: user._id }).select("_id");
  created.forEach((t) => ids.add(String(t._id)));
  return Array.from(ids);
};

const getTheatres = async (req, res) => {
  try {
    const { city } = req.query;
    const filter =
      city && city !== "All"
        ? { city: { $regex: `^${escapeRegex(String(city).trim())}$`, $options: "i" } }
        : {};
    const theatres = await Theatre.find(filter).sort({ createdAt: -1 });
    res.json(theatres);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const addTheatre = async (req, res) => {
  try {
    const payload = {
      ...pickTheatreFields(req.body),
      createdBy: req.user?._id || null,
    };
    if (!String(payload.city || "").trim()) {
      return res.status(400).json({ message: "Please select a city from the Manager city list." });
    }
    const theatre = await Theatre.create(payload);
    res.status(201).json(theatre);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

const updateTheatre = async (req, res) => {
  try {
    if (req.user?.role === "admin") {
      const allowedIds = await getAllowedTheatreIdsForAdmin(req.user);
      if (allowedIds.length > 0 && !allowedIds.includes(String(req.params.id))) {
        return res.status(403).json({ message: "You can only update your assigned theatre(s)." });
      }
    }
    const theatre = await Theatre.findByIdAndUpdate(
      req.params.id,
      pickTheatreFields(req.body),
      { new: true, runValidators: true }
    );
    if (!theatre) return res.status(404).json({ message: "Theatre not found" });
    res.json(theatre);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

const deleteTheatre = async (req, res) => {
  try {
    if (req.user?.role === "admin") {
      const allowedIds = await getAllowedTheatreIdsForAdmin(req.user);
      if (allowedIds.length > 0 && !allowedIds.includes(String(req.params.id))) {
        return res.status(403).json({ message: "You can only delete your assigned theatre(s)." });
      }
    }
    const deleted = await Theatre.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ message: "Theatre not found" });
    await Show.deleteMany({ theatre: req.params.id });
    res.json({ message: "Theatre and its scheduled shows deleted" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

module.exports = {
  getTheatres,
  addTheatre,
  updateTheatre,
  deleteTheatre,
};