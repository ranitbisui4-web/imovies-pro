const express = require("express");
const router = express.Router();
const Banner = require("../models/Banner");
const { protect, adminOnly } = require("../middlewares/authMiddleware");
router.get("/", async (req, res) => {
  try {
    const filter = req.query.all === "true" ? {} : { isActive: true };
    const banners = await Banner.find(filter)
      .populate("movie", "movieName posterUrl rating language certification")
      .sort({ order: 1, createdAt: -1 });
    res.json(banners);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
const pickBannerFields = (raw = {}) => {
  const allowed = ["title", "subtitle", "imageUrl", "movie", "slideIntervalSec", "order", "isActive"];
  const body = {};
  for (const key of allowed) {
    if (key in raw) body[key] = raw[key];
  }
  return body;
};

router.post("/", protect, adminOnly, async (req, res) => {
  try {
    const payload = pickBannerFields(req.body);
    const interval = Math.max(
      2,
      Math.min(1800, Number(payload.slideIntervalSec) || 5)
    );
    const banner = await Banner.create({
      ...payload,
      movie: payload.movie ? payload.movie : null,
      slideIntervalSec: interval,
    });
    const populated = await Banner.findById(banner._id).populate("movie");
    res.status(201).json(populated);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});
router.put("/:id", protect, adminOnly, async (req, res) => {
  try {
    const updates = pickBannerFields(req.body);
    if ("movie" in updates) {
      updates.movie = updates.movie ? updates.movie : null;
    }
    if ("slideIntervalSec" in updates) {
      updates.slideIntervalSec = Math.max(
        2,
        Math.min(1800, Number(updates.slideIntervalSec) || 5)
      );
    }
    const updated = await Banner.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    }).populate("movie", "movieName posterUrl rating language certification");
    if (!updated) {
      return res.status(404).json({ message: "Banner not found" });
    }
    res.json(updated);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});
router.delete("/:id", protect, adminOnly, async (req, res) => {
  try {
    await Banner.findByIdAndDelete(req.params.id);
    res.json({ message: "Banner deleted" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
module.exports = router;
