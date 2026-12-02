const crypto = require("crypto");
const express = require("express");
const router = express.Router();
const Booking = require("../models/Booking");
const Theatre = require("../models/Theatre");
const CanteenItem = require("../models/CanteenItem");
const CanteenOrder = require("../models/CanteenOrder");
const Notification = require("../models/Notification");
const { protect, canteenAdminOnly } = require("../middlewares/authMiddleware");

const CASH_HANDLING_FEE = 13;
const LOYALTY_WINDOW_DAYS = 57;
const LOYALTY_REQUIRED_MOVIES = 7;
const LOYALTY_DISCOUNT_PCT = 0.36;
const VALID_ORDER_STATUSES = ["RECEIVED", "PREPARING", "READY", "DELIVERED", "CANCELLED"];

const escapeRegex = (val) => String(val || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const getAllowedTheatreIdsForUser = async (user) => {
  if (!user) return [];
  if (user.role === "manager") return null; // null = unrestricted across all theatres

  const ids = new Set((user.assignedTheatres || []).map((id) => String(id)));
  if (user.theatreName && String(user.theatreName).trim()) {
    const names = String(user.theatreName)
      .split(",")
      .map((n) => n.trim())
      .filter(Boolean);
    if (names.length > 0) {
      const matched = await Theatre.find({
        $or: names.map((n) => ({
          theatreName: { $regex: `^${escapeRegex(n)}$`, $options: "i" },
        })),
      })
        .select("_id")
        .lean();
      matched.forEach((t) => ids.add(String(t._id)));
    }
  }
  return Array.from(ids);
};

const resolveBookingTheatre = async (booking, theatreByNameMap) => {
  if (booking?.show?.theatre) {
    return String(booking.show.theatre);
  }
  const key = String(booking?.theatreName || "").trim().toLowerCase();
  if (key && theatreByNameMap.has(key)) {
    return String(theatreByNameMap.get(key)._id);
  }
  return "";
};

const getLoyaltyStatus = async (userId, theatreId = null) => {
  const cutoff = new Date(Date.now() - LOYALTY_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const recentBookings = await Booking.find({
    user: userId,
    status: "CONFIRMED",
    createdAt: { $gte: cutoff },
  }).lean();

  const distinctMovies = new Set(
    recentBookings.map((b) => String(b.movieTitle || "").trim().toLowerCase()).filter(Boolean)
  );
  const movieCount = distinctMovies.size;
  const eligible = movieCount >= LOYALTY_REQUIRED_MOVIES;

  const rewardFilter = { isPopcornBucketReward: true, available: true };
  if (theatreId) rewardFilter.theatre = theatreId;
  const rewardBucket = await CanteenItem.findOne(rewardFilter).lean();

  return {
    moviesWatchedIn57Days: movieCount,
    requiredMovies: LOYALTY_REQUIRED_MOVIES,
    windowDays: LOYALTY_WINDOW_DAYS,
    eligible,
    discountPercent: eligible ? 36 : 0,
    popcornBucketReward: eligible
      ? rewardBucket?.name || "Signature Tub Popcorn Bucket"
      : null,
  };
};

router.get("/items", protect, async (req, res) => {
  try {
    const isStaff =
      req.user.role === "manager" ||
      ((req.user.role === "admin" || req.user.role === "canteen_admin") && req.user.isApproved);

    const [theatres, rawBookings, allowedIds] = await Promise.all([
      Theatre.find({ isActive: { $ne: false } })
        .select("theatreName city location")
        .sort({ theatreName: 1 })
        .lean(),
      Booking.find({ user: req.user._id, status: "CONFIRMED" })
        .populate("show", "theatre screenName showdate showtime")
        .sort({ createdAt: -1 })
        .lean(),
      isStaff ? getAllowedTheatreIdsForUser(req.user) : Promise.resolve([]),
    ]);

    const theatreByNameMap = new Map(
      theatres.map((t) => [String(t.theatreName || "").trim().toLowerCase(), t])
    );

    const bookings = await Promise.all(
      rawBookings.map(async (b) => ({
        ...b,
        theatreId: await resolveBookingTheatre(b, theatreByNameMap),
        screenName: b.show?.screenName || "",
      }))
    );

    const allowedTheatres =
      allowedIds === null
        ? theatres
        : theatres.filter((t) => allowedIds.includes(String(t._id)));

    const requestedTheatreId = String(req.query.theatreId || "").trim();
    const activeTheatreId =
      requestedTheatreId ||
      bookings.find((b) => b.theatreId)?.theatreId ||
      (allowedTheatres[0]?._id ? String(allowedTheatres[0]._id) : "") ||
      (theatres[0]?._id ? String(theatres[0]._id) : "");

    const includeUnavailable = isStaff && req.query.includeUnavailable === "true";
    const itemFilter = activeTheatreId ? { theatre: activeTheatreId } : { theatre: null };
    if (!includeUnavailable) {
      itemFilter.available = true;
    }

    const [items, loyalty] = await Promise.all([
      CanteenItem.find(itemFilter).sort({ createdAt: -1 }).lean(),
      getLoyaltyStatus(req.user._id, activeTheatreId || null),
    ]);

    res.json({
      items,
      theatres,
      allowedTheatres,
      activeTheatreId,
      loyalty,
      canOrderFood: bookings.length > 0,
      bookings,
      cashHandlingFee: CASH_HANDLING_FEE,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post("/items", protect, canteenAdminOnly, async (req, res) => {
  try {
    const {
      theatreId: bodyTheatreId,
      theatre: altTheatreId,
      name,
      category,
      price,
      description,
      imageUrl,
      isPopcornBucketReward,
      available,
    } = req.body;

    const allowedIds = await getAllowedTheatreIdsForUser(req.user);
    let targetTheatreId = String(bodyTheatreId || altTheatreId || "").trim();
    if (!targetTheatreId && Array.isArray(allowedIds) && allowedIds.length === 1) {
      targetTheatreId = allowedIds[0];
    }

    if (!targetTheatreId) {
      return res.status(400).json({ message: "Please select a theatre for this canteen item." });
    }
    if (allowedIds !== null && !allowedIds.includes(targetTheatreId)) {
      return res.status(403).json({
        message: "You can only publish canteen items for your assigned theatre(s).",
      });
    }

    const theatreDoc = await Theatre.findById(targetTheatreId).select("_id").lean();
    if (!theatreDoc) {
      return res.status(404).json({ message: "Selected theatre not found." });
    }

    if (isPopcornBucketReward) {
      await CanteenItem.updateMany(
        { theatre: targetTheatreId },
        { $set: { isPopcornBucketReward: false } }
      );
    }

    const item = await CanteenItem.create({
      theatre: targetTheatreId,
      name,
      ...(category !== undefined && { category }),
      price,
      ...(description !== undefined && { description }),
      ...(imageUrl !== undefined && { imageUrl }),
      ...(isPopcornBucketReward !== undefined && {
        isPopcornBucketReward: Boolean(isPopcornBucketReward),
      }),
      ...(available !== undefined && { available: Boolean(available) }),
    });
    res.status(201).json(item);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.patch("/items/:id", protect, canteenAdminOnly, async (req, res) => {
  try {
    const item = await CanteenItem.findById(req.params.id);
    if (!item) return res.status(404).json({ message: "Canteen item not found." });

    const allowedIds = await getAllowedTheatreIdsForUser(req.user);
    if (allowedIds !== null && (!item.theatre || !allowedIds.includes(String(item.theatre)))) {
      return res.status(403).json({
        message: "You can only modify canteen items for your assigned theatre(s).",
      });
    }

    const { name, category, price, description, imageUrl, isPopcornBucketReward, available } =
      req.body;
    if (isPopcornBucketReward && item.theatre) {
      await CanteenItem.updateMany(
        { theatre: item.theatre },
        { $set: { isPopcornBucketReward: false } }
      );
    }

    if (name !== undefined) item.name = String(name).trim();
    if (category !== undefined) item.category = String(category).trim();
    if (price !== undefined) item.price = Number(price);
    if (description !== undefined) item.description = String(description).trim();
    if (imageUrl !== undefined) item.imageUrl = String(imageUrl).trim();
    if (isPopcornBucketReward !== undefined) {
      item.isPopcornBucketReward = Boolean(isPopcornBucketReward);
    }
    if (available !== undefined) item.available = Boolean(available);

    await item.save();
    res.json(item);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.delete("/items/:id", protect, canteenAdminOnly, async (req, res) => {
  try {
    const item = await CanteenItem.findById(req.params.id);
    if (!item) return res.status(404).json({ message: "Canteen item not found." });

    const allowedIds = await getAllowedTheatreIdsForUser(req.user);
    if (allowedIds !== null && (!item.theatre || !allowedIds.includes(String(item.theatre)))) {
      return res.status(403).json({
        message: "You can only delete canteen items for your assigned theatre(s).",
      });
    }

    await CanteenItem.deleteOne({ _id: item._id });
    res.json({ message: "Canteen item removed" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get("/orders/my", protect, async (req, res) => {
  try {
    const orders = await CanteenOrder.find({ user: req.user._id })
      .sort({ createdAt: -1 })
      .lean();
    res.json(orders);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get("/orders/manage", protect, canteenAdminOnly, async (req, res) => {
  try {
    const allowedIds = await getAllowedTheatreIdsForUser(req.user);
    const theatres = await Theatre.find({ isActive: { $ne: false } })
      .select("theatreName city location")
      .sort({ theatreName: 1 })
      .lean();

    const allowedTheatres =
      allowedIds === null
        ? theatres
        : theatres.filter((t) => allowedIds.includes(String(t._id)));

    const filter = {};
    const requestedTheatreId = String(req.query.theatreId || "").trim();
    const requestedStatus = String(req.query.status || "").trim().toUpperCase();

    if (allowedIds !== null) {
      if (allowedIds.length === 0) {
        return res.json({ orders: [], allowedTheatres: [] });
      }
      if (requestedTheatreId && requestedTheatreId !== "ALL") {
        if (!allowedIds.includes(requestedTheatreId)) {
          return res.status(403).json({
            message: "You can only view canteen orders for your assigned theatre(s).",
          });
        }
        filter.theatre = requestedTheatreId;
      } else {
        filter.theatre = { $in: allowedIds };
      }
    } else if (requestedTheatreId && requestedTheatreId !== "ALL") {
      filter.theatre = requestedTheatreId;
    }

    if (requestedStatus && requestedStatus !== "ALL" && VALID_ORDER_STATUSES.includes(requestedStatus)) {
      filter.status = requestedStatus;
    }

    const orders = await CanteenOrder.find(filter)
      .populate("user", "username email phone")
      .populate("booking", "bookingId movieTitle theatreName showdate showtime seats")
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    res.json({ orders, allowedTheatres });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post("/orders", protect, async (req, res) => {
  try {
    const { bookingId, items, paymentMode } = req.body;
    const mode = String(paymentMode || "ONLINE").toUpperCase() === "CASH" ? "CASH" : "ONLINE";

    const validBooking = await Booking.findOne({
      _id: bookingId,
      user: req.user._id,
      status: "CONFIRMED",
    }).populate("show", "theatre screenName showdate showtime");

    if (!validBooking) {
      return res.status(403).json({
        message: "Only users with a confirmed ticket booking can order food from the canteen.",
      });
    }

    let theatreId = validBooking.show?.theatre ? String(validBooking.show.theatre) : "";
    if (!theatreId && validBooking.theatreName) {
      const matchedTheatre = await Theatre.findOne({
        theatreName: { $regex: `^${escapeRegex(validBooking.theatreName)}$`, $options: "i" },
      })
        .select("_id")
        .lean();
      if (matchedTheatre) theatreId = String(matchedTheatre._id);
    }

    if (!theatreId) {
      return res.status(400).json({
        message: "Could not determine the theatre for this ticket booking.",
      });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: "Select at least one canteen item." });
    }

    const dbItems = await CanteenItem.find({
      _id: { $in: items.map((i) => i.itemId) },
      theatre: theatreId,
      available: true,
    }).lean();
    const itemMap = new Map(dbItems.map((d) => [String(d._id), d]));

    let itemsSubtotal = 0;
    const normalizedItems = items
      .map((entry) => {
        const found = itemMap.get(String(entry.itemId));
        if (!found) return null;
        const qty = Math.max(1, Number(entry.qty) || 1);
        itemsSubtotal += found.price * qty;
        return {
          itemId: found._id,
          name: found.name,
          price: found.price,
          qty,
        };
      })
      .filter(Boolean);

    if (normalizedItems.length === 0) {
      return res.status(400).json({
        message: "No valid items selected for this ticket's theatre canteen.",
      });
    }

    const loyalty = await getLoyaltyStatus(req.user._id, theatreId);
    const loyaltyDiscount36 = loyalty.eligible
      ? Math.round(itemsSubtotal * LOYALTY_DISCOUNT_PCT)
      : 0;
    const handlingFee = mode === "CASH" ? CASH_HANDLING_FEE : 0;
    const finalAmount = Math.max(0, itemsSubtotal - loyaltyDiscount36 + handlingFee);

    const orderCode = `CNT-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const seats = Array.isArray(validBooking.seats) ? validBooking.seats : [];
    const screenName = validBooking.show?.screenName || "";

    const order = await CanteenOrder.create({
      orderCode,
      user: req.user._id,
      booking: validBooking._id,
      theatre: theatreId,
      theatreName: validBooking.theatreName || "",
      screenName,
      movieTitle: validBooking.movieTitle || "",
      showdate: validBooking.showdate || validBooking.show?.showdate || "",
      showtime: validBooking.showtime || validBooking.show?.showtime || "",
      seats,
      customerName: req.user.username || "",
      customerEmail: req.user.email || "",
      customerPhone: req.user.phone || "",
      items: normalizedItems,
      itemsSubtotal,
      loyaltyDiscount36,
      popcornBucketIncluded: loyalty.popcornBucketReward || "",
      paymentMode: mode,
      handlingFee,
      finalAmount,
      status: "RECEIVED",
    });

    const populatedOrder = await CanteenOrder.findById(order._id)
      .populate("user", "username email phone")
      .populate("booking", "bookingId movieTitle theatreName showdate showtime seats")
      .lean();

    const io = req.app.get("io");
    if (io) {
      io.to(`canteen:${theatreId}`).emit("canteen:new_order", populatedOrder);
      io.to("canteen:all").emit("canteen:new_order", populatedOrder);
    }

    const itemsSummary = normalizedItems.map((i) => `${i.qty}× ${i.name}`).join(", ");
    const seatSummary = seats.length > 0 ? seats.join(", ") : "Standard";
    await Notification.create({
      recipientRole: "canteen_admin",
      recipientUser: null,
      type: "canteen_order",
      title: `New Canteen Order ${orderCode} • ${validBooking.theatreName}`,
      message: `${req.user.username} (Seats ${seatSummary}${
        screenName ? `, ${screenName}` : ""
      }) ordered ${itemsSummary} — ₹${finalAmount} (${mode}).`,
    });

    res.status(201).json({ order: populatedOrder, loyalty });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.patch("/orders/:id/status", protect, canteenAdminOnly, async (req, res) => {
  try {
    const nextStatus = String(req.body.status || "").trim().toUpperCase();
    if (!VALID_ORDER_STATUSES.includes(nextStatus)) {
      return res.status(400).json({ message: "Invalid canteen order status." });
    }

    const order = await CanteenOrder.findById(req.params.id);
    if (!order) return res.status(404).json({ message: "Canteen order not found." });

    const allowedIds = await getAllowedTheatreIdsForUser(req.user);
    if (allowedIds !== null && (!order.theatre || !allowedIds.includes(String(order.theatre)))) {
      return res.status(403).json({
        message: "You can only update orders for your assigned theatre(s).",
      });
    }

    order.status = nextStatus;
    await order.save();

    const populatedOrder = await CanteenOrder.findById(order._id)
      .populate("user", "username email phone")
      .populate("booking", "bookingId movieTitle theatreName showdate showtime seats")
      .lean();

    const io = req.app.get("io");
    if (io) {
      if (order.theatre) {
        io.to(`canteen:${String(order.theatre)}`).emit("canteen:order_updated", populatedOrder);
      }
      io.to("canteen:all").emit("canteen:order_updated", populatedOrder);
      if (order.user) {
        io.to(`user:${String(order.user)}`).emit("canteen:order_updated", populatedOrder);
      }
    }

    res.json({ order: populatedOrder });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
