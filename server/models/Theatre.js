const mongoose = require("mongoose");

const theatreSchema = new mongoose.Schema(
  {
    theatreName: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    location: { type: String, required: true, trim: true },
    screens: { type: Number, default: 3 },
    balconySeatPrice: { type: Number, default: 320 },
    middleSeatPrice: { type: Number, default: 220 },
    lowerSeatPrice: { type: Number, default: 140 },
    balconySeatCount: { type: Number, default: 20 },
    middleSeatCount: { type: Number, default: 30 },
    lowerSeatCount: { type: Number, default: 20 },
    blackDiamondSeatPrice: { type: Number, default: 450 },
    platinumSeatPrice: { type: Number, default: 320 },
    goldenSeatPrice: { type: Number, default: 220 },
    silverSeatPrice: { type: Number, default: 140 },
    blackDiamondSeatCount: { type: Number, default: 12 },
    platinumSeatCount: { type: Number, default: 20 },
    goldenSeatCount: { type: Number, default: 30 },
    silverSeatCount: { type: Number, default: 20 },
    seatOrientation: {
      screenPosition: {
        type: String,
        enum: ["TOP", "BOTTOM", "LEFT", "RIGHT"],
        default: "TOP",
      },
      tierOrder: {
        type: [String],
        default: ["BLACK_DIAMOND", "PLATINUM", "GOLDEN", "SILVER"],
      },
      seatsPerRow: { type: Number, default: 10, min: 4, max: 20 },
      aisleGapAfter: { type: Number, default: 5, min: 0, max: 19 },
      numberingDirection: { type: String, enum: ["LTR", "RTL"], default: "LTR" },
    },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Theatre", theatreSchema);