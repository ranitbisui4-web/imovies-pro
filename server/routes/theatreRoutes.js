const express = require("express");
const router = express.Router();
const {
  getTheatres,
  addTheatre,
  updateTheatre,
  updateSeatOrientation,
  deleteTheatre,
} = require("../controllers/theatreController");
const { protect, adminOnly } = require("../middlewares/authMiddleware");

router.get("/", getTheatres);
router.post("/", protect, adminOnly, addTheatre);
router.put("/:id", protect, adminOnly, updateTheatre);
router.patch("/:id/seat-orientation", protect, adminOnly, updateSeatOrientation);
router.delete("/:id", protect, adminOnly, deleteTheatre);

module.exports = router;