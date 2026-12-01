const express = require("express");
const router = express.Router();
const Show = require("../models/Show");
const {
  lockSeats,
  releaseSeats,
  createPaymentOrder,
  verifyPayment,
} = require("../controllers/paymentController");
const { protect } = require("../middlewares/authMiddleware");

// Payment gateway order & verification
router.post("/create-order", protect, createPaymentOrder);
router.post("/verify", protect, verifyPayment);

// Seat state lookup (prunes expired TTL locks before returning)
router.get("/shows/:showId/seat-state", protect, async (req, res) => {
  try {
    const io = req.app.get("io");
    const now = new Date();
    const show = await Show.findById(req.params.showId);
    if (!show) {
      return res.status(404).json({ message: "Showtime not found." });
    }

    const prevCount = (show.lockedSeats || []).length;
    show.lockedSeats = (show.lockedSeats || []).filter(
      (lock) => new Date(lock.expiresAt) > now
    );

    if (show.lockedSeats.length !== prevCount) {
      await show.save();
      if (io) {
        io.to(`show:${show._id}`).emit("seats_updated", {
          showId: String(show._id),
          bookedSeats: show.bookedSeats || [],
          lockedSeats: show.lockedSeats || [],
          releasedSeats: show.releasedSeats || [],
        });
      }
    }

    return res.json({
      showId: String(show._id),
      bookedSeats: show.bookedSeats || [],
      lockedSeats: show.lockedSeats || [],
      releasedSeats: show.releasedSeats || [],
    });
  } catch (err) {
    return res.status(500).json({ message: err.message || "Failed to fetch seat state." });
  }
});

// Temporary seat locking with TTL (supports both body.showId and params.showId)
router.post("/lock-seats", protect, lockSeats);
router.post("/shows/:showId/lock-seats", protect, lockSeats);

// Release seat locks on cancel, failed payment, or user deselect
router.post("/release-seats", protect, releaseSeats);
router.post("/shows/:showId/release-seats", protect, releaseSeats);

// Confirm booking after payment (reuses verifyPayment so seats are atomically booked & locks cleared)
router.post("/confirm-booking", protect, verifyPayment);

module.exports = router;