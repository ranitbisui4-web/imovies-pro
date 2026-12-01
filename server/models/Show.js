const mongoose = require("mongoose");

const lockedSeatSchema = new mongoose.Schema(
  {
    seatId: { type: String, required: true },
    userId: { type: String, required: true },
    lockToken: { type: String, default: "" },
    expiresAt: { type: Date, required: true },
  },
  { _id: false }
);

const releasedSeatSchema = new mongoose.Schema(
  {
    seatId: { type: String, required: true },
    previousBookingId: { type: mongoose.Schema.Types.ObjectId, ref: "Booking" },
    releasedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const showSchema = new mongoose.Schema(
  {
    movie: { type: mongoose.Schema.Types.ObjectId, ref: "Movie", required: true },
    theatre: { type: mongoose.Schema.Types.ObjectId, ref: "Theatre", required: true },
    screenName: { type: String, required: true, trim: true },
    showdate: { type: String, required: true },
    showtime: { type: String, required: true }, // "HH:MM"
    delayMinutes: { type: Number, default: 0 },
    breakDurationMinutes: { type: Number, default: 20 },
    delayReason: { type: String, default: "" },
    bookedSeats: [{ type: String }],
    lockedSeats: [lockedSeatSchema],
    releasedSeats: [releasedSeatSchema],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

showSchema.index({ movie: 1, theatre: 1, showdate: 1 });
showSchema.index({ "lockedSeats.seatId": 1, "lockedSeats.expiresAt": 1 });

module.exports = mongoose.model("Show", showSchema);