const mongoose = require("mongoose");
const userSchema = new mongoose.Schema(
  {
    username: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, default: "" },
    googleId: { type: String, default: "", index: true },
    authProvider: { type: String, enum: ["local", "google", "passkey"], default: "local" },
    emailVerified: { type: Boolean, default: false },
    recoveryEmail: { type: String, default: "", lowercase: true, trim: true },
    phone: { type: String, default: "", trim: true },
    photoUrl: { type: String, default: "", trim: true },
    govtId: { type: String, default: "", trim: true },
    role: { type: String, enum: ["user", "admin", "canteen_admin", "manager"], default: "user" },
    isApproved: { type: Boolean, default: true },
    theatreName: { type: String, default: "" },
    theatreRequestName: { type: String, default: "" },
    assignedTheatres: [{ type: mongoose.Schema.Types.ObjectId, ref: "Theatre" }],
    favorites: [{ type: mongoose.Schema.Types.ObjectId, ref: "Movie" }],
  },
  { timestamps: true }
);
module.exports = mongoose.model("User", userSchema);
