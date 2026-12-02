const { v4: uuidv4 } = require("uuid");
const Booking = require("../models/Booking");
const Show = require("../models/Show");
const Theatre = require("../models/Theatre");
const Notification = require("../models/Notification");
const { sendBookingConfirmation } = require("../utils/sendBookingConfirmation");

const escapeRegex = (val) => String(val || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const getAllowedTheatreNamesForAdmin = async (user) => {
  const ids = (user.assignedTheatres || []).map((id) => id).filter(Boolean);
  const queryOr = [];
  if (ids.length > 0) queryOr.push({ _id: { $in: ids } });
  if (user.theatreName && String(user.theatreName).trim()) {
    queryOr.push({
      theatreName: { $regex: `^${escapeRegex(String(user.theatreName).trim())}$`, $options: "i" },
    });
  }
  if (queryOr.length === 0) return [];
  const theatres = await Theatre.find({ $or: queryOr }).select("theatreName").lean();
  return theatres.map((t) => t.theatreName).filter(Boolean);
};

const getSeatPrice = (seatId, theatre) => {
  if (!theatre) return 200;
  if (seatId.startsWith("B")) return theatre.balconySeatPrice;
  if (seatId.startsWith("M")) return theatre.middleSeatPrice;
  return theatre.lowerSeatPrice;
};

const validateSeatsForTheatre = (seats, theatre) => {
  const uniqueSeats = Array.from(new Set((seats || []).map((s) => String(s).trim()).filter(Boolean)));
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

const getShowStartDateTime = (show) => {
  const dateStr = show?.showdate || new Date().toISOString().split("T")[0];
  const timeStr = show?.showtime || "00:00";
  const delayMins = Number(show?.delayMinutes) || 0;
  const base = new Date(`${dateStr}T${timeStr}:00`);
  if (Number.isNaN(base.getTime())) return new Date(Date.now() + 2 * 3600 * 1000);
  return new Date(base.getTime() + delayMins * 60 * 1000);
};

// Automatically upgrades previous cancelled booking refund from 75% to 90% if someone books that seat
const upgradeRefundIfRebooked = async (show, claimedSeats, io) => {
  if (!show?.releasedSeats?.length) return;
  const matchedEntries = show.releasedSeats.filter((r) => claimedSeats.includes(r.seatId));
  if (matchedEntries.length === 0) return;

  await Show.updateOne(
    { _id: show._id },
    { $pull: { releasedSeats: { seatId: { $in: claimedSeats } } } }
  );

  const bookingIds = Array.from(
    new Set(matchedEntries.map((m) => String(m.previousBookingId || "")).filter(Boolean))
  );

  for (const bId of bookingIds) {
    const prevBooking = await Booking.findById(bId);
    if (prevBooking && prevBooking.status === "CANCELLED" && !prevBooking.refundUpgradedTo90) {
      const upgradedRefund = Math.round((prevBooking.totalPrice || 0) * 0.9);
      const extraCredit = Math.max(0, upgradedRefund - (prevBooking.refundAmount || 0));

      prevBooking.refundRate = 90;
      prevBooking.refundAmount = upgradedRefund;
      prevBooking.refundUpgradedTo90 = true;
      await prevBooking.save();

      await Notification.create({
        recipientRole: "user",
        recipientUser: prevBooking.user,
        type: "admin_approved",
        title: "Refund Upgraded to 90%!",
        message: `Another viewer booked your cancelled seat(s) for ${prevBooking.movieTitle}. Your refund increased from 75% to 90% (+₹${extraCredit} added).`,
      });

      if (io) {
        io.emit("refund_upgraded", {
          bookingId: prevBooking.bookingId,
          refundRate: 90,
          refundAmount: upgradedRefund,
        });
      }
    }
  }
};

exports.createBooking = async (req, res) => {
  try {
    const { showId, seats, promoCode = "", paymentMethod = "UPI" } = req.body;
    if (!showId || !Array.isArray(seats) || seats.length === 0) {
      return res.status(400).json({ message: "Show and at least one seat are required" });
    }

    const show = await Show.findById(showId).populate("movie").populate("theatre");
    if (!show) return res.status(404).json({ message: "Show not found" });
    if (!show.movie || !show.theatre) {
      return res.status(400).json({ message: "Show is missing movie or theatre details" });
    }
    if (Date.now() > getShowStartDateTime(show).getTime()) {
      return res.status(400).json({
        message: "This showtime has already passed and booking is closed.",
      });
    }

    const { valid, seats: normalizedSeats } = validateSeatsForTheatre(seats, show.theatre);
    if (!valid) {
      return res.status(400).json({ message: "One or more selected seats are invalid." });
    }

    // Atomic seat lock to prevent double booking
    const updatedShow = await Show.findOneAndUpdate(
      { _id: showId, bookedSeats: { $nin: normalizedSeats } },
      {
        $addToSet: { bookedSeats: { $each: normalizedSeats } },
        $pull: { lockedSeats: { seatId: { $in: normalizedSeats } } },
      },
      { new: true }
    );

    if (!updatedShow) {
      return res.status(409).json({
        message: "One or more selected seats were just booked by another user.",
      });
    }

    const subtotal = normalizedSeats.reduce((sum, s) => sum + getSeatPrice(s, show.theatre), 0);
    let discount = 0;
    const code = String(promoCode || "").trim().toUpperCase();
    if (code === "IMOVIES20") {
      discount = Math.round(subtotal * 0.2);
    } else if (code === "FIRST50") {
      discount = Math.min(50, subtotal);
    } else if (code === "IMOVIES10") {
      discount = Math.round(subtotal * 0.1);
    }
    const totalPrice = Math.max(0, subtotal - discount);

    const booking = await Booking.create({
      bookingId: `IMV-${uuidv4().slice(0, 8).toUpperCase()}`,
      user: req.user._id,
      show: show._id,
      movieTitle: show.movie.movieName,
      moviePoster: show.movie.posterUrl,
      theatreName: show.theatre.theatreName,
      theatreLocation: show.theatre.location,
      showdate: show.showdate,
      showtime: show.showtime,
      seats: normalizedSeats,
      subtotal,
      discount,
      totalPrice,
      promoCode: discount > 0 ? code : "",
      paymentMethod,
      paymentStatus: "PAID",
      status: "CONFIRMED",
    });

    const io = req.app.get("io");
    await upgradeRefundIfRebooked(updatedShow, normalizedSeats, io);

    if (io) {
      io.to(`show:${show._id}`).emit("seats_updated", {
        showId: show._id.toString(),
        bookedSeats: updatedShow.bookedSeats,
        lockedSeats: updatedShow.lockedSeats,
      });
    }

    await sendBookingConfirmation({ booking, user: req.user, io });
    res.status(201).json(booking);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.getMyBookings = async (req, res) => {
  try {
    const bookings = await Booking.find({ user: req.user._id }).sort({ createdAt: -1 });
    res.json(bookings);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.getAllBookings = async (req, res) => {
  try {
    let filter = {};
    if (req.user?.role === "admin") {
      const allowedNames = await getAllowedTheatreNamesForAdmin(req.user);
      if (allowedNames.length > 0) {
        filter = { theatreName: { $in: allowedNames } };
      }
    }
    const bookings = await Booking.find(filter)
      .populate("user", "username email")
      .sort({ createdAt: -1 });
    res.json(bookings);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.cancelBooking = async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: "Booking not found" });

    const isElevated = req.user.role === "admin" || req.user.role === "manager";
    if (booking.user.toString() !== req.user._id.toString() && !isElevated) {
      return res.status(403).json({ message: "Unauthorized" });
    }
    if (req.user.role === "admin" && booking.user.toString() !== req.user._id.toString()) {
      const allowedNames = await getAllowedTheatreNamesForAdmin(req.user);
      if (
        allowedNames.length > 0 &&
        !allowedNames.some(
          (name) => name.toLowerCase() === String(booking.theatreName || "").toLowerCase()
        )
      ) {
        return res.status(403).json({
          message: "You can only cancel bookings for your assigned theatre(s).",
        });
      }
    }
    if (booking.status === "CANCELLED") {
      return res.status(400).json({ message: "Booking already cancelled" });
    }

    const show = await Show.findById(booking.show);
    if (show && !isElevated) {
      const showStart = getShowStartDateTime(show);
      const minsUntilShow = (showStart.getTime() - Date.now()) / (1000 * 60);
      if (minsUntilShow < 60) {
        return res.status(400).json({
          message: "Seat cancellation is only allowed up to 1 hour before showtime.",
        });
      }
    }

    const initialRefund = Math.round((booking.totalPrice || 0) * 0.75);
    booking.status = "CANCELLED";
    booking.paymentStatus = "REFUNDED";
    booking.refundRate = 75;
    booking.refundAmount = initialRefund;
    booking.cancelledAt = new Date();
    await booking.save();

    if (show) {
      const releasedEntries = (booking.seats || []).map((seatId) => ({
        seatId,
        previousBookingId: booking._id,
        releasedAt: new Date(),
      }));

      const updatedShow = await Show.findOneAndUpdate(
        { _id: show._id },
        {
          $pull: { bookedSeats: { $in: booking.seats || [] } },
          $push: { releasedSeats: { $each: releasedEntries } },
        },
        { new: true }
      );

      const io = req.app.get("io");
      if (io && updatedShow) {
        io.to(`show:${show._id}`).emit("seats_updated", {
          showId: show._id.toString(),
          bookedSeats: updatedShow.bookedSeats,
          lockedSeats: updatedShow.lockedSeats,
        });
      }
    }

    res.json({
      ...booking.toObject(),
      message: `Cancelled! 75% (₹${initialRefund}) refunded now — automatically upgrades to 90% if another user books your seat(s).`,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.upgradeRefundIfRebooked = upgradeRefundIfRebooked;