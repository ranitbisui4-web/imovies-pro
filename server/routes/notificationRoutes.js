const express = require("express");
const router = express.Router();
const Notification = require("../models/Notification");
const { protect } = require("../middlewares/authMiddleware");

const getRoleFilter = (user) =>
  user.role === "manager"
    ? [{ recipientRole: "manager" }]
    : user.role === "canteen_admin"
    ? [
        { recipientRole: "canteen_admin", recipientUser: user._id },
        { recipientRole: "canteen_admin", recipientUser: null },
        { recipientRole: "user", recipientUser: user._id },
      ]
    : user.role === "admin"
    ? [
        { recipientRole: "admin", recipientUser: user._id },
        { recipientRole: "admin", recipientUser: null },
      ]
    : [
        { recipientRole: "user", recipientUser: null },
        { recipientRole: "user", recipientUser: user._id },
      ];

router.get("/", protect, async (req, res) => {
  try {
    const roleFilter = getRoleFilter(req.user);

    const items = await Notification.find({ $or: roleFilter })
      .sort({ createdAt: -1 })
      .limit(25)
      .lean();

    const formatted = items.map((n) => {
      const isPersonalRead = Boolean(n.recipientUser && n.isRead);
      const read =
        isPersonalRead ||
        (Array.isArray(n.readBy) && n.readBy.some((id) => String(id) === String(req.user._id)));
      return { ...n, read };
    });

    res.json(formatted);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.patch("/:id/read", protect, async (req, res) => {
  try {
    const roleFilter = getRoleFilter(req.user);
    await Notification.findOneAndUpdate(
      { _id: req.params.id, $or: roleFilter },
      { $addToSet: { readBy: req.user._id } }
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.patch("/read-all", protect, async (req, res) => {
  try {
    const roleFilter = getRoleFilter(req.user);

    await Notification.updateMany(
      { $or: roleFilter },
      { $addToSet: { readBy: req.user._id } }
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;