const Movie = require("../models/Movie");
const Show = require("../models/Show");
const Review = require("../models/Review");
const Favorite = require("../models/Favorite");
const Banner = require("../models/Banner");
const Notification = require("../models/Notification");
const normalizeTheatres = (val) => {
  if (!val) return [];
  if (Array.isArray(val)) return val.filter(Boolean);
  if (typeof val === "string") {
    return val.split(",").map((id) => id.trim()).filter(Boolean);
  }
  return [];
};
const escapeRegex = (val) => String(val || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const pickMovieFields = (raw = {}) => {
  const allowed = [
    "movieName",
    "description",
    "genres",
    "language",
    "releaseDate",
    "runtime",
    "certification",
    "rating",
    "posterUrl",
    "bannerUrl",
    "trailerUrl",
    "cast",
    "assignedTheatres",
    "isFeatured",
  ];
  const body = {};
  for (const key of allowed) {
    if (key in raw) body[key] = raw[key];
  }
  if (typeof body.genres === "string") {
    body.genres = body.genres.split(",").map((g) => g.trim()).filter(Boolean);
  }
  if (typeof body.cast === "string") {
    body.cast = body.cast.split(",").map((c) => c.trim()).filter(Boolean);
  }
  if ("assignedTheatres" in body) {
    body.assignedTheatres = normalizeTheatres(body.assignedTheatres);
  }
  return body;
};

exports.getMovies = async (req, res) => {
  try {
    const { search, genre, language, theatreId } = req.query;
    const andConditions = [];
    if (search) {
      const safeSearch = escapeRegex(search);
      andConditions.push({
        $or: [
          { movieName: { $regex: safeSearch, $options: "i" } },
          { description: { $regex: safeSearch, $options: "i" } },
          { genres: { $regex: safeSearch, $options: "i" } },
        ],
      });
    }
    if (genre && genre !== "All") {
      andConditions.push({ genres: { $regex: escapeRegex(genre), $options: "i" } });
    }
    if (language && language !== "All") {
      andConditions.push({ language: { $regex: escapeRegex(language), $options: "i" } });
    }
    if (theatreId) {
      andConditions.push({
        $or: [{ assignedTheatres: { $size: 0 } }, { assignedTheatres: theatreId }],
      });
    }
    const filter = andConditions.length > 0 ? { $and: andConditions } : {};
    const movies = await Movie.find(filter)
      .populate("assignedTheatres", "theatreName city location")
      .sort({ createdAt: -1 });
    res.json(movies);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
exports.getMovieById = async (req, res) => {
  try {
    const movie = await Movie.findById(req.params.id).populate(
      "assignedTheatres",
      "theatreName city location"
    );
    if (!movie) return res.status(404).json({ message: "Movie not found" });
    res.json(movie);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
exports.addMovie = async (req, res) => {
  try {
    const body = pickMovieFields(req.body);
    if (!("assignedTheatres" in body)) {
      body.assignedTheatres = [];
    }
    const movie = await Movie.create(body);
    const populated = await Movie.findById(movie._id).populate(
      "assignedTheatres",
      "theatreName city location"
    );
    await Notification.create({
      recipientRole: "user",
      recipientUser: null,
      type: "new_movie",
      title: "New Movie Arrived",
      message: `${movie.movieName} is now available to browse and book shows.`,
    });
    res.status(201).json(populated);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};
exports.updateMovie = async (req, res) => {
  try {
    const body = pickMovieFields(req.body);
    const movie = await Movie.findByIdAndUpdate(req.params.id, body, {
      new: true,
      runValidators: true,
    }).populate("assignedTheatres", "theatreName city location");
    if (!movie) return res.status(404).json({ message: "Movie not found" });
    res.json(movie);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};
exports.deleteMovie = async (req, res) => {
  try {
    const deleted = await Movie.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ message: "Movie not found" });
    await Promise.all([
      Show.deleteMany({ movie: req.params.id }),
      Review.deleteMany({ movie: req.params.id }),
      Favorite.deleteMany({ movie: req.params.id }),
      Banner.updateMany({ movie: req.params.id }, { $set: { movie: null } }),
    ]);
    res.json({ message: "Movie and related showtimes deleted" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
