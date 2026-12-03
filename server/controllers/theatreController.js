const Theatre = require("../models/Theatre");
const Show = require("../models/Show");
const { normalizeSeatOrientation } = require("../utils/seatLayout");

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
    "blackDiamondSeatPrice",
    "platinumSeatPrice",
    "goldenSeatPrice",
    "silverSeatPrice",
    "blackDiamondSeatCount",
    "platinumSeatCount",
    "goldenSeatCount",
    "silverSeatCount",
    "isActive",
  ];
  const out = {};
  for (const key of allowed) {
    if (key in raw) out[key] = raw[key];
  }
  if ("seatOrientation" in raw && raw.seatOrientation && typeof raw.seatOrientation === "object") {
    out.seatOrientation = normalizeSeatOrientation(raw.seatOrientation);
  }
  // Keep legacy tier prices/counts synced with Platinum/Golden/Silver
  if ("platinumSeatPrice" in out && !("balconySeatPrice" in out)) {
    out.balconySeatPrice = out.platinumSeatPrice;
  } else if ("balconySeatPrice" in out && !("platinumSeatPrice" in out)) {
    out.platinumSeatPrice = out.balconySeatPrice;
  }
  if ("goldenSeatPrice" in out && !("middleSeatPrice" in out)) {
    out.middleSeatPrice = out.goldenSeatPrice;
  } else if ("middleSeatPrice" in out && !("goldenSeatPrice" in out)) {
    out.goldenSeatPrice = out.middleSeatPrice;
  }
  if ("silverSeatPrice" in out && !("lowerSeatPrice" in out)) {
    out.lowerSeatPrice = out.silverSeatPrice;
  } else if ("lowerSeatPrice" in out && !("silverSeatPrice" in out)) {
    out.silverSeatPrice = out.lowerSeatPrice;
  }

  if ("platinumSeatCount" in out && !("balconySeatCount" in out)) {
    out.balconySeatCount = out.platinumSeatCount;
  } else if ("balconySeatCount" in out && !("platinumSeatCount" in out)) {
    out.platinumSeatCount = out.balconySeatCount;
  }
  if ("goldenSeatCount" in out && !("middleSeatCount" in out)) {
    out.middleSeatCount = out.goldenSeatCount;
  } else if ("middleSeatCount" in out && !("goldenSeatCount" in out)) {
    out.goldenSeatCount = out.middleSeatCount;
  }
  if ("silverSeatCount" in out && !("lowerSeatCount" in out)) {
    out.lowerSeatCount = out.silverSeatCount;
  } else if ("lowerSeatCount" in out && !("silverSeatCount" in out)) {
    out.silverSeatCount = out.lowerSeatCount;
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

const updateSeatOrientation = async (req, res) => {
  try {
    if (req.user?.role === "admin") {
      const allowedIds = await getAllowedTheatreIdsForAdmin(req.user);
      if (allowedIds.length > 0 && !allowedIds.includes(String(req.params.id))) {
        return res.status(403).json({
          message: "You can only update seat orientation for your assigned theatre(s).",
        });
      }
    }

    const updates = pickTheatreFields({
      seatOrientation: req.body.seatOrientation,
      blackDiamondSeatPrice: req.body.blackDiamondSeatPrice,
      platinumSeatPrice: req.body.platinumSeatPrice,
      goldenSeatPrice: req.body.goldenSeatPrice,
      silverSeatPrice: req.body.silverSeatPrice,
      blackDiamondSeatCount: req.body.blackDiamondSeatCount,
      platinumSeatCount: req.body.platinumSeatCount,
      goldenSeatCount: req.body.goldenSeatCount,
      silverSeatCount: req.body.silverSeatCount,
    });

    const filtered = {};
    for (const [k, v] of Object.entries(updates)) {
      if (v !== undefined) filtered[k] = v;
    }

    const theatre = await Theatre.findByIdAndUpdate(req.params.id, filtered, {
      new: true,
      runValidators: true,
    });
    if (!theatre) return res.status(404).json({ message: "Theatre not found" });
    res.json(theatre);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

module.exports = {
  getTheatres,
  addTheatre,
  updateTheatre,
  updateSeatOrientation,
  deleteTheatre,
};