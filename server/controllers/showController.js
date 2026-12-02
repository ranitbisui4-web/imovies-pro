const Show = require("../models/Show");
const Booking = require("../models/Booking");
const Notification = require("../models/Notification");
const Theatre = require("../models/Theatre");
const Movie = require("../models/Movie");
const parseMinutes = (hhmm) => {
  const [h, m] = String(hhmm || "00:00").split(":").map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
};
const formatMinutes = (totalMins) => {
  const wrapped = ((Math.round(totalMins) % 1440) + 1440) % 1440;
  const h = String(Math.floor(wrapped / 60)).padStart(2, "0");
  const m = String(wrapped % 60).padStart(2, "0");
  return `${h}:${m}`;
};
const escapeRegex = (val) => String(val || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const enrichShowTimeline = (showDoc) => {
  const obj = typeof showDoc.toObject === "function" ? showDoc.toObject() : { ...showDoc };
  const runtime = Number(obj.movie?.runtime) || 150;
  const delay = Number(obj.delayMinutes) || 0;
  const parsedBreak = Number(obj.breakDurationMinutes);
  const breakMins = Number.isFinite(parsedBreak) ? parsedBreak : 20;
  const baseStart = parseMinutes(obj.showtime);
  const actualStart = baseStart + delay;
  const firstHalfEnd = actualStart + Math.floor(runtime / 2);
  const breakEnd = firstHalfEnd + breakMins;
  const estimatedEnd = actualStart + runtime + breakMins;
  return {
    ...obj,
    effectiveStartTime: formatMinutes(actualStart),
    breakStartTime: formatMinutes(firstHalfEnd),
    breakEndTime: formatMinutes(breakEnd),
    estimatedEndTime: formatMinutes(estimatedEnd),
  };
};
const getAllowedTheatreIdsForAdmin = async (user) => {
  const ids = new Set((user.assignedTheatres || []).map((id) => String(id)));
  if (user.theatreName && String(user.theatreName).trim()) {
    const matched = await Theatre.find({
      theatreName: { $regex: `^${escapeRegex(String(user.theatreName).trim())}$`, $options: "i" },
    }).select("_id");
    matched.forEach((t) => ids.add(String(t._id)));
  }
  return Array.from(ids);
};
exports.getAllShows = async (req, res) => {
  try {
    const shows = await Show.find()
      .populate("movie")
      .populate("theatre")
      .sort({ showdate: 1, showtime: 1 });
    res.json(shows.map(enrichShowTimeline));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
exports.getShowsByMovie = async (req, res) => {
  try {
    const shows = await Show.find({ movie: req.params.movieId })
      .populate("movie")
      .populate("theatre")
      .sort({ showdate: 1, showtime: 1 });
    res.json(shows.map(enrichShowTimeline));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
exports.getShowById = async (req, res) => {
  try {
    const show = await Show.findById(req.params.id).populate("movie").populate("theatre");
    if (!show) return res.status(404).json({ message: "Show not found" });
    res.json(enrichShowTimeline(show));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
exports.addShow = async (req, res) => {
  try {
    const {
      theatre: theatreId,
      movie: movieId,
      screenName,
      showdate,
      showtime,
      breakDurationMinutes,
    } = req.body;
    if (req.user?.role === "admin") {
      const allowedTheatres = await getAllowedTheatreIdsForAdmin(req.user);
      if (!allowedTheatres.includes(String(theatreId))) {
        return res.status(403).json({
          message: "You can only schedule shows for your assigned theatre(s).",
        });
      }
    }
    const movieDoc = await Movie.findById(movieId).select("assignedTheatres movieName");
    if (!movieDoc) {
      return res.status(404).json({ message: "Movie not found" });
    }
    if (
      req.user?.role !== "manager" &&
      Array.isArray(movieDoc.assignedTheatres) &&
      movieDoc.assignedTheatres.length > 0 &&
      !movieDoc.assignedTheatres.map((id) => String(id)).includes(String(theatreId))
    ) {
      return res.status(403).json({
        message: `${movieDoc.movieName} is not assigned to this theatre by the Manager.`,
      });
    }
    const duplicate = await Show.findOne({
      theatre: theatreId,
      screenName: String(screenName || "").trim(),
      showdate,
      showtime,
    });
    if (duplicate) {
      return res.status(409).json({
        message: `A show is already scheduled on ${screenName} at ${showdate} ${showtime}.`,
      });
    }
    const show = await Show.create({
      movie: movieId,
      theatre: theatreId,
      screenName: String(screenName || "").trim(),
      showdate,
      showtime,
      ...(breakDurationMinutes !== undefined && {
        breakDurationMinutes: Math.max(5, Number(breakDurationMinutes) || 20),
      }),
      createdBy: req.user?._id || null,
    });
    const populated = await Show.findById(show._id).populate("movie").populate("theatre");
    res.status(201).json(enrichShowTimeline(populated));
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};
exports.deleteShow = async (req, res) => {
  try {
    const existing = await Show.findById(req.params.id);
    if (!existing) return res.status(404).json({ message: "Show not found" });
    if (req.user?.role === "admin") {
      const allowedTheatres = await getAllowedTheatreIdsForAdmin(req.user);
      if (!allowedTheatres.includes(String(existing.theatre))) {
        return res.status(403).json({
          message: "You can only delete shows for your assigned theatre(s).",
        });
      }
    }
    await Show.findByIdAndDelete(req.params.id);
    res.json({ message: "Show deleted" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
// Smart Delay & Break-Time Auto-Recovery for a screen/date
exports.applyShowDelay = async (req, res) => {
  try {
    const delayMins = Math.max(0, Number(req.body.delayMinutes) || 0);
    const reason = String(req.body.reason || "Operational/technical adjustment").trim();
    const targetShow = await Show.findById(req.params.id).populate("movie").populate("theatre");
    if (!targetShow) return res.status(404).json({ message: "Show not found" });
    if (req.user?.role === "admin") {
      const allowedTheatres = await getAllowedTheatreIdsForAdmin(req.user);
      if (!allowedTheatres.includes(String(targetShow.theatre?._id || targetShow.theatre))) {
        return res.status(403).json({
          message: "You can only adjust showtimes for your assigned theatre(s).",
        });
      }
    }
    const originalBreak = targetShow.breakDurationMinutes ?? 20;
    const recoveredBreak = Math.max(5, originalBreak - Math.ceil(delayMins / 2));
    await Show.findByIdAndUpdate(targetShow._id, {
      $set: {
        delayMinutes: delayMins,
        delayReason: reason,
        breakDurationMinutes: recoveredBreak,
      },
    });
    const affectedShowIds = [targetShow._id];
    let remainingSlip = Math.max(0, delayMins - (originalBreak - recoveredBreak));
    const allSameScreenShows = await Show.find({
      theatre: targetShow.theatre._id,
      screenName: targetShow.screenName,
      showdate: targetShow.showdate,
    }).populate("movie");
    const targetStartMins = parseMinutes(targetShow.showtime);
    const laterShows = allSameScreenShows
      .filter((s) => String(s._id) !== String(targetShow._id) && parseMinutes(s.showtime) > targetStartMins)
      .sort((a, b) => parseMinutes(a.showtime) - parseMinutes(b.showtime));
    for (const nextShow of laterShows) {
      if (remainingSlip <= 0) break;
      const nextBreak = nextShow.breakDurationMinutes ?? 20;
      const breakTrim = Math.min(remainingSlip, Math.max(0, nextBreak - 5));
      const adjustedBreak = nextBreak - breakTrim;
      const netShift = Math.max(0, remainingSlip - breakTrim);
      await Show.findByIdAndUpdate(nextShow._id, {
        $set: {
          breakDurationMinutes: adjustedBreak,
          delayMinutes: netShift,
          delayReason: `Adjusted after ${targetShow.movie?.movieName || "earlier show"} delay (${reason})`,
        },
      });
      affectedShowIds.push(nextShow._id);
      remainingSlip = netShift;
    }
    const affectedBookings = await Booking.find({
      show: { $in: affectedShowIds },
      status: "CONFIRMED",
    }).lean();
    const uniqueUserIds = Array.from(
      new Set(affectedBookings.map((b) => String(b.user)).filter(Boolean))
    );
    if (uniqueUserIds.length > 0) {
      const notifDocs = uniqueUserIds.map((userId) => ({
        recipientRole: "user",
        recipientUser: userId,
        type: "new_movie",
        title: `Show Time Adjusted: ${targetShow.movie?.movieName || "Movie"}`,
        message: `${targetShow.theatre?.theatreName || "Theatre"} (${targetShow.screenName}) adjusted by +${delayMins}m (${reason}). Break buffers were tightened to minimize delay.`,
      }));
      await Notification.insertMany(notifDocs);
    }
    const updatedShows = await Show.find({ _id: { $in: affectedShowIds } })
      .populate("movie")
      .populate("theatre");
    res.json({
      message: `Delay applied (+${delayMins}m). Break buffers auto-adjusted; ${uniqueUserIds.length} affected ticket holder(s) notified.`,
      affectedShows: updatedShows.map(enrichShowTimeline),
      notifiedUsersCount: uniqueUserIds.length,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
