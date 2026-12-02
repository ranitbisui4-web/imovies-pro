const mongoose = require("mongoose");

const canteenOrderSchema = new mongoose.Schema(
  {
    orderCode: { type: String, default: "", index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    booking: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", required: true },
    theatre: { type: mongoose.Schema.Types.ObjectId, ref: "Theatre", default: null, index: true },
    theatreName: { type: String, default: "" },
    screenName: { type: String, default: "" },
    movieTitle: { type: String, default: "" },
    showdate: { type: String, default: "" },
    showtime: { type: String, default: "" },
    seats: { type: [String], default: [] },
    customerName: { type: String, default: "" },
    customerEmail: { type: String, default: "" },
    customerPhone: { type: String, default: "" },
    items: [
      {
        itemId: { type: mongoose.Schema.Types.ObjectId, ref: "CanteenItem" },
        name: String,
        price: Number,
        qty: { type: Number, default: 1 },
      },
    ],
    itemsSubtotal: { type: Number, required: true },
    loyaltyDiscount36: { type: Number, default: 0 },
    popcornBucketIncluded: { type: String, default: "" },
    paymentMode: { type: String, enum: ["ONLINE", "CASH"], required: true },
    handlingFee: { type: Number, default: 0 }, // ₹13 for CASH, ₹0 for ONLINE
    finalAmount: { type: Number, required: true },
    status: {
      type: String,
      enum: ["RECEIVED", "PREPARING", "READY", "DELIVERED", "CANCELLED"],
      default: "RECEIVED",
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("CanteenOrder", canteenOrderSchema);
