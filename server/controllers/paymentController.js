const { sendBookingConfirmation } = require("../utils/sendBookingConfirmation");
const crypto = require("crypto");
const https = require("https");
const Show = require("../models/Show");
const Booking = require("../models/Booking");
const { upgradeRefundIfRebooked } = require("./bookingController");

const CONVENIENCE_FEE_PER_SEAT = 25;
const GST_RATE = 0.18;
const LOCK_TTL_MS = 5 * 60 * 1000; // 5-minute temporary seat hold

const isShowExpired = (show) => {
  const dateStr = show?.showdate || "";
  const timeStr = show?.showtime || "";
  if (!dateStr || !timeStr) return false;
  const delayMins = Number(show?.delayMinutes) || 0;
  const base = new Date(`${dateStr}T${timeStr}:00`);
  if (Number.isNaN(base.getTime())) return false;
  const effectiveStart = new Date(base.getTime() + delayMins * 60 * 1000);
  return Date.now() > effectiveStart.getTime();
};

const emitSeatsUpdated = (io, show) => {
  if (!io || !show) return;
  io.to(`show:${show._id}`).emit("seats_updated", {
    showId: String(show._id),
    bookedSeats: show.bookedSeats || [],
    lockedSeats: show.lockedSeats || [],
    releasedSeats: show.releasedSeats || [],
  });
};

const pruneExpiredLocks = async (showId, io, { populate = true } = {}) => {
  const now = new Date();
  let updateQuery = Show.findOneAndUpdate(
    { _id: showId, "lockedSeats.expiresAt": { $lte: now } },
    { $pull: { lockedSeats: { expiresAt: { $lte: now } } } },
    { new: true }
  );
  if (populate) {
    updateQuery = updateQuery.populate("movie").populate("theatre");
  }
  const updated = await updateQuery;
  if (updated) {
    emitSeatsUpdated(io, updated);
    return updated;
  }

  let findQuery = Show.findById(showId);
  if (populate) {
    findQuery = findQuery.populate("movie").populate("theatre");
  }
  return findQuery;
};

const getSeatPrice = (seatId, theatre) => {
  if (!theatre) return 200;
  const code = String(seatId || "").toUpperCase();
  if (code.startsWith("B")) return Number(theatre.balconySeatPrice ?? theatre.price ?? 250);
  if (code.startsWith("M")) return Number(theatre.middleSeatPrice ?? theatre.price ?? 180);
  return Number(theatre.lowerSeatPrice ?? theatre.price ?? 120);
};

const validateSeatsForTheatre = (seats, theatre) => {
  const uniqueSeats = Array.from(
    new Set((seats || []).map((s) => String(s).trim()).filter(Boolean))
  );
  if (uniqueSeats.length === 0) return { valid: false, seats: [] };

  const counts = {
    B: Number(theatre?.balconySeatCount) || 20,
    M: Number(theatre?.middleSeatCount) || 30,
    L: Number(theatre?.lowerSeatCount) || 20,
  };

  for (const seatId of uniqueSeats) {
    const match = seatId.match(/^([BML])(\d+)$/);
    if (!match) return { valid: false, seats: [] };
    const tier = match[1];
    const num = Number(match[2]);
    if (num < 1 || num > counts[tier]) return { valid: false, seats: [] };
  }
  return { valid: true, seats: uniqueSeats };
};

const normalizePaymentMethod = (method) => {
  const upper = String(method || "RAZORPAY").toUpperCase();
  if (upper === "RAZORPAY" || upper === "CARD" || upper === "WALLET" || upper === "UPI") {
    return upper;
  }
  if (upper === "NETBANKING") return "WALLET";
  return "RAZORPAY";
};

const calculateBreakdown = (seats, theatre, promoCode) => {
  const subtotal = seats.reduce((sum, seat) => sum + getSeatPrice(seat, theatre), 0);
  const convenienceFee = seats.length * CONVENIENCE_FEE_PER_SEAT;
  const gst = Math.round(convenienceFee * GST_RATE);

  const normalizedCode = String(promoCode || "").trim().toUpperCase();
  let discount = 0;
  if (normalizedCode === "IMOVIES20") {
    discount = Math.round(subtotal * 0.2);
  } else if (normalizedCode === "FIRST50") {
    discount = Math.min(50, subtotal);
  } else if (normalizedCode === "IMOVIES10") {
    discount = Math.round(subtotal * 0.1);
  }

  const totalAmount = Math.max(1, subtotal + convenienceFee + gst - discount);
  return {
    subtotal,
    convenienceFee,
    gst,
    discount,
    promoCode: discount > 0 ? normalizedCode : "",
    totalAmount,
  };
};

const createRazorpayOrderApi = ({ amountPaise, receipt, notes, keyId, keySecret }) =>
  new Promise((resolve, reject) => {
    const payload = JSON.stringify({
      amount: amountPaise,
      currency: "INR",
      receipt,
      notes,
    });

    const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const req = https.request(
      {
        hostname: "api.razorpay.com",
        path: "/v1/orders",
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(payload),
          Authorization: `Basic ${auth}`,
        },
      },
      (res) => {
        let raw = "";
        res.on("data", (chunk) => {
          raw += chunk;
        });
        res.on("end", () => {
          try {
            const parsed = JSON.parse(raw);
            if (res.statusCode >= 200 && res.statusCode < 300) {
              resolve(parsed);
            } else {
              reject(new Error(parsed?.error?.description || "Razorpay order creation failed"));
            }
          } catch (err) {
            reject(err);
          }
        });
      }
    );

    req.on("error", reject);
    req.write(payload);
    req.end();
  });

const isValidRazorpaySignature = ({
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
  keySecret,
}) => {
  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature || !keySecret) {
    return false;
  }
  const expected = crypto
    .createHmac("sha256", keySecret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest("hex");

  const expectedBuf = Buffer.from(expected, "utf8");
  const actualBuf = Buffer.from(String(razorpaySignature), "utf8");
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
};

const atomicLockSeats = async ({ showId, seats, requesterId, lockToken = "", io }) => {
  const show = await pruneExpiredLocks(showId, io);
  if (!show) {
    return { status: 404, message: "Showtime not found." };
  }
  if (isShowExpired(show)) {
    return {
      status: 400,
      message: "This showtime has already passed and booking is closed.",
    };
  }

  const { valid, seats: normalizedSeats } = validateSeatsForTheatre(seats, show.theatre);
  if (!valid) {
    return { status: 400, message: "One or more selected seats are invalid." };
  }

  const ownerOr = [{ userId: requesterId }];
  if (lockToken) ownerOr.push({ lockToken });

  const tryAcquire = async () => {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + LOCK_TTL_MS);

    // Atomically clear expired locks and any prior locks on these seats owned by the same user/token
    await Show.updateOne(
      { _id: showId },
      {
        $pull: {
          lockedSeats: {
            $or: [
              { expiresAt: { $lte: now } },
              { seatId: { $in: normalizedSeats }, $or: ownerOr },
            ],
          },
        },
      }
    );

    const newLocks = normalizedSeats.map((seatId) => ({
      seatId,
      userId: requesterId,
      lockToken,
      expiresAt,
    }));

    const updated = await Show.findOneAndUpdate(
      {
        _id: showId,
        bookedSeats: { $nin: normalizedSeats },
        lockedSeats: {
          $not: {
            $elemMatch: {
              seatId: { $in: normalizedSeats },
              expiresAt: { $gt: now },
            },
          },
        },
      },
      {
        $push: { lockedSeats: { $each: newLocks } },
      },
      { new: true }
    );

    return { updated, expiresAt, now };
  };

  let { updated, expiresAt, now } = await tryAcquire();

  if (!updated) {
    const latest = await Show.findById(showId).lean();
    if (!latest) return { status: 404, message: "Showtime not found." };

    const bookedSet = new Set((latest.bookedSeats || []).map(String));
    for (const seatId of normalizedSeats) {
      if (bookedSet.has(seatId)) {
        return { status: 409, message: `Seat ${seatId} is already booked.` };
      }
    }

    const activeLocks = (latest.lockedSeats || []).filter(
      (l) => new Date(l.expiresAt) > now && normalizedSeats.includes(String(l.seatId))
    );
    const conflictByOther = activeLocks.find(
      (l) => String(l.userId) !== requesterId && (!lockToken || l.lockToken !== lockToken)
    );
    if (conflictByOther) {
      return {
        status: 409,
        message: `Seat ${conflictByOther.seatId} is temporarily locked by another user.`,
      };
    }

    // Conflict came from a rapid overlapping request by the same owner — retry once
    ({ updated, expiresAt } = await tryAcquire());
    if (!updated) {
      return {
        status: 409,
        message: "One or more selected seats are temporarily locked by another user.",
      };
    }
  }

  emitSeatsUpdated(io, updated);

  setTimeout(() => {
    pruneExpiredLocks(updated._id, io).catch(() => {});
  }, LOCK_TTL_MS + 500);

  return {
    status: 200,
    show: updated,
    expiresAt,
  };
};

// POST /api/payments/lock-seats (or /api/payments/shows/:showId/lock-seats)
const lockSeats = async (req, res) => {
  try {
    const io = req.app.get("io");
    const showId = req.params.showId || req.body.showId;
    const { seats = [], lockToken = "" } = req.body;

    if (!showId || !Array.isArray(seats) || seats.length === 0) {
      return res.status(400).json({ message: "showId and at least one seat are required." });
    }

    const result = await atomicLockSeats({
      showId,
      seats,
      requesterId: String(req.user._id),
      lockToken,
      io,
    });

    if (result.status !== 200) {
      return res.status(result.status).json({ message: result.message });
    }

    return res.json({
      lockedSeats: result.show.lockedSeats,
      expiresAt: result.expiresAt,
      ttlSeconds: LOCK_TTL_MS / 1000,
    });
  } catch (err) {
    console.error("lockSeats error:", err);
    return res.status(500).json({ message: err.message || "Failed to lock seats." });
  }
};

// POST /api/payments/release-seats (auto-release on payment failure / cancel / deselect)
const releaseSeats = async (req, res) => {
  try {
    const io = req.app.get("io");
    const showId = req.params.showId || req.body.showId;
    const { seats, lockToken = "" } = req.body;

    if (!showId) return res.status(400).json({ message: "showId is required." });

    const requesterId = String(req.user._id);
    const ownerOr = [{ userId: requesterId }];
    if (lockToken) ownerOr.push({ lockToken });

    const pullCondition =
      Array.isArray(seats) && seats.length > 0
        ? { seatId: { $in: seats.map(String) }, $or: ownerOr }
        : { $or: ownerOr };

    const show = await Show.findOneAndUpdate(
      { _id: showId },
      { $pull: { lockedSeats: pullCondition } },
      { new: true }
    );
    if (!show) return res.status(404).json({ message: "Showtime not found." });

    emitSeatsUpdated(io, show);

    return res.json({
      message: "Held seats released.",
      lockedSeats: show.lockedSeats,
    });
  } catch (err) {
    console.error("releaseSeats error:", err);
    return res.status(500).json({ message: err.message || "Failed to release seats." });
  }
};

const createPaymentOrder = async (req, res) => {
  try {
    const io = req.app.get("io");
    const { showId, seats, promoCode, lockToken = "" } = req.body;

    if (!showId || !Array.isArray(seats) || seats.length === 0) {
      return res.status(400).json({ message: "Show ID and at least one seat are required." });
    }

    const show = await pruneExpiredLocks(showId, io);
    if (!show) {
      return res.status(404).json({ message: "Showtime not found." });
    }
    if (isShowExpired(show)) {
      return res.status(400).json({
        message: "This showtime has already passed and booking is closed.",
      });
    }

    const { valid, seats: normalizedSeats } = validateSeatsForTheatre(seats, show.theatre);
    if (!valid) {
      return res.status(400).json({ message: "One or more selected seats are invalid." });
    }

    const requesterId = String(req.user._id);
    const bookedSet = new Set((show.bookedSeats || []).map(String));
    const activeLockMap = new Map((show.lockedSeats || []).map((l) => [String(l.seatId), l]));

    for (const seat of normalizedSeats) {
      if (bookedSet.has(seat)) {
        return res.status(409).json({ message: `Seat ${seat} is already booked.` });
      }
      const existingLock = activeLockMap.get(seat);
      if (
        existingLock &&
        String(existingLock.userId) !== requesterId &&
        (!lockToken || existingLock.lockToken !== lockToken)
      ) {
        return res.status(409).json({ message: `Seat ${seat} is locked by another user.` });
      }
    }

    const pricing = calculateBreakdown(normalizedSeats, show.theatre, promoCode);
    const localOrderId = `ORD-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
    const movieTitle = show.movie?.movieName || show.movie?.title || "Movie";
    const theatreName = show.theatre?.theatreName || show.theatre?.name || "Cinema Hall";

    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;

    let razorpayOrder = null;
    if (keyId && keySecret) {
      razorpayOrder = await createRazorpayOrderApi({
        amountPaise: pricing.totalAmount * 100,
        receipt: localOrderId.slice(0, 40),
        notes: {
          showId: String(show._id),
          seats: normalizedSeats.join(","),
          userId: requesterId,
        },
        keyId,
        keySecret,
      });
    }

    const merchantVpa = process.env.MERCHANT_UPI_ID || "imoviespro@okaxis";
    const upiUri = `upi://pay?pa=${encodeURIComponent(merchantVpa)}&pn=${encodeURIComponent(
      "iMovies Pro"
    )}&am=${pricing.totalAmount}&cu=INR&tn=${encodeURIComponent(`${localOrderId} - ${movieTitle}`)}`;

    const order = {
      orderId: razorpayOrder?.id || localOrderId,
      localOrderId,
      razorpayOrderId: razorpayOrder?.id || null,
      razorpayKeyId: razorpayOrder ? keyId : null,
      currency: "INR",
      amountPaise: pricing.totalAmount * 100,
      showId: show._id,
      movieTitle,
      theatreName,
      showDate: show.showdate || "",
      showTime: show.showtime || show.time || "",
      seats: normalizedSeats,
      ...pricing,
      merchantVpa,
      upiUri,
    };

    return res.status(201).json({ order, ...order });
  } catch (err) {
    console.error("createPaymentOrder error:", err);
    return res.status(500).json({ message: err.message || "Failed to initialize payment order." });
  }
};

const verifyPayment = async (req, res) => {
  try {
    const io = req.app.get("io");
    const {
      orderId,
      showId,
      seats,
      promoCode,
      paymentMethod,
      lockToken = "",
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    } = req.body;

    if (!showId || !Array.isArray(seats) || seats.length === 0) {
      return res.status(400).json({ message: "Missing show or seat details for payment verification." });
    }

    const normalizedMethod = normalizePaymentMethod(paymentMethod);
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (keySecret && (razorpay_payment_id || normalizedMethod === "RAZORPAY")) {
      const valid = isValidRazorpaySignature({
        razorpayOrderId: razorpay_order_id || orderId,
        razorpayPaymentId: razorpay_payment_id,
        razorpaySignature: razorpay_signature,
        keySecret,
      });
      if (!valid) {
        return res.status(400).json({ message: "Razorpay payment signature verification failed." });
      }
    }

    const show = await pruneExpiredLocks(showId, io);
    if (!show) {
      return res.status(404).json({ message: "Showtime not found." });
    }
    if (isShowExpired(show)) {
      return res.status(400).json({
        message: "This showtime has already passed and booking is closed.",
      });
    }

    const { valid: validSeats, seats: normalizedSeats } = validateSeatsForTheatre(seats, show.theatre);
    if (!validSeats) {
      return res.status(400).json({ message: "One or more selected seats are invalid." });
    }

    const requesterId = String(req.user._id);
    const existingBooked = new Set((show.bookedSeats || []).map(String));
    const activeLockMap = new Map((show.lockedSeats || []).map((l) => [String(l.seatId), l]));

    for (const seat of normalizedSeats) {
      if (existingBooked.has(seat)) {
        return res.status(409).json({ message: `Seat ${seat} was just booked by another user.` });
      }
      const lock = activeLockMap.get(seat);
      if (
        lock &&
        String(lock.userId) !== requesterId &&
        (!lockToken || lock.lockToken !== lockToken)
      ) {
        return res.status(409).json({ message: `Seat ${seat} is currently held by another user.` });
      }
    }

    // Atomic seat claim: prevents double-booking under simultaneous payments
    const updatedShow = await Show.findOneAndUpdate(
      {
        _id: showId,
        bookedSeats: { $nin: normalizedSeats },
      },
      {
        $addToSet: { bookedSeats: { $each: normalizedSeats } },
        $pull: { lockedSeats: { seatId: { $in: normalizedSeats } } },
      },
      { new: true }
    );

    if (!updatedShow) {
      return res.status(409).json({
        message: "One or more selected seats were just booked by another user. Please pick different seats.",
      });
    }

    const pricing = calculateBreakdown(normalizedSeats, show.theatre, promoCode);

    const bookingId =
      orderId && String(orderId).startsWith("IMV-")
        ? String(orderId)
        : `IMV-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

    const booking = await Booking.create({
      bookingId,
      user: req.user._id,
      show: show._id,
      movieTitle: show.movie?.movieName || show.movie?.title || "Movie",
      moviePoster: show.movie?.posterUrl || "",
      theatreName: show.theatre?.theatreName || show.theatre?.name || "Cinema Hall",
      theatreLocation: show.theatre?.location || "",
      showdate: show.showdate || "",
      showtime: show.showtime || "",
      seats: normalizedSeats,
      subtotal: pricing.subtotal,
      discount: pricing.discount,
      totalPrice: pricing.totalAmount,
      promoCode: pricing.promoCode,
      paymentMethod: normalizedMethod,
      paymentStatus: "PAID",
      status: "CONFIRMED",
    });

    await upgradeRefundIfRebooked(updatedShow, normalizedSeats, io);
    await sendBookingConfirmation({
      booking,
      user: req.user,
      io,
    });
    emitSeatsUpdated(io, updatedShow);

    return res.status(201).json({
      message: "Payment verified and booking confirmed.",
      bookingId: booking.bookingId,
      razorpayPaymentId: razorpay_payment_id || null,
      booking,
    });
  } catch (err) {
    console.error("verifyPayment error:", err);
    return res.status(500).json({ message: "Payment verification failed." });
  }
};

module.exports = {
  pruneExpiredLocks,
  atomicLockSeats,
  lockSeats,
  releaseSeats,
  createPaymentOrder,
  verifyPayment,
};
